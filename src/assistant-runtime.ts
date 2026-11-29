import { randomUUID } from 'node:crypto'
import type { Context } from '@deepseek-ai/cordis'
import type { Seedream } from './service.js'
import type { Preferences } from './preferences.js'
import { planCanvasTurn } from './assistant.js'
import { assistantBusy, type AssistantContext, type AssistantMessage, type AssistantSubmission } from './shared/assistant.js'
import { isRecord, ITEM_ID, parseGenerate, type Canvas } from './shared/types.js'
import { parseDecompose, parseCompositionEdit } from './shared/layers.js'
import { parseImageEdit, IMAGE_EDIT_LABELS } from './shared/image-edit.js'
import { EditConflict } from './store.js'

const busy = () => Object.assign(new Error('请先完成当前任务，或取消待确认的分层。'), { status: 409 })
const validRequest = (value: unknown): value is string => typeof value === 'string' && /^[A-Za-z0-9_-]{8,80}$/.test(value)
const text = (value: unknown, fallback = '') => typeof value === 'string' ? value : fallback
const item = (canvas: Canvas, value: unknown) => {
  const found = typeof value === 'string' && ITEM_ID.test(value) ? canvas.items.find(i => i.id === value) : undefined
  if (!found) throw new Error('图片不在当前画布中。')
  return found
}
const composition = (canvas: Canvas, value: unknown) => {
  const found = canvas.compositions?.find(c => c.id === value)
  if (!found) throw new Error('图层画板不存在。')
  return found
}
export function selectedContext(canvas: Canvas, raw: unknown): AssistantContext {
  const selection = isRecord(raw) ? raw : {}
  const itemIds = Array.isArray(selection.itemIds) ? [...new Set(selection.itemIds.map(id => item(canvas, id).id))].slice(0, 4) : []
  let board = selection.compositionId ? composition(canvas, selection.compositionId) : undefined
  if (!board && !itemIds.length) {
    // Reopening a canvas clears the UI selection, not the subject of the conversation.
    const lastResult = canvas.assistant?.messages.findLast(m => m.role === 'assistant' && m.status === 'done' && (m.compositionId || m.itemIds?.length))
    if (lastResult?.compositionId) board = canvas.compositions?.find(c => c.id === lastResult.compositionId)
    else if (!lastResult && canvas.compositions?.length === 1 && !canvas.items.some(i => i.role !== 'layer' && !i.superseded)) board = canvas.compositions[0]
  }
  const layerIds = board && Array.isArray(selection.layerIds) ? selection.layerIds.filter((id): id is string => typeof id === 'string' && board.layers.some(l => l.id === id)) : []
  return { itemIds, ...(board ? { compositionId: board.id, layerIds } : {}) }
}
export type Planner = typeof planCanvasTurn
/** One host-owned turn per canvas. Closing a view never cancels a paid request. */
export class CanvasAssistantRuntime {
  private owner = randomUUID()
  private jobs = new Map<string, { controller: AbortController; executing: boolean }>()
  constructor(private service: Seedream, private prefs: Preferences, private ctx: Context | undefined, private planner: Planner = planCanvasTurn) {}
  async recover(sessionId: string): Promise<Canvas> {
    const canvas = await this.service.store.get(sessionId)
    if (this.jobs.has(sessionId) || !canvas.assistant?.messages.some(m => m.status === 'thinking' || m.status === 'running')) return canvas
    return this.service.store.updateAssistant(sessionId, state => {
      if (this.jobs.has(sessionId)) return
      for (const m of state.messages) if (m.status === 'thinking' || m.status === 'running') {
        m.status = 'error'; m.text = '上次任务已中断。请先核对画布中的结果；为避免重复扣费，没有自动重试。'
      }
    })
  }
  private update(sessionId: string, id: string, patch: Partial<AssistantMessage>) {
    return this.service.store.updateAssistant(sessionId, state => {
      const m = state.messages.find(m => m.id === id)
      if (!m) throw new Error('助手消息不存在。')
      Object.assign(m, patch)
    })
  }
  private background(sessionId: string, id: string, run: () => Promise<void>) {
    // The job is registered synchronously, before the admission lock is released.
    void this.service.runCanvasJob(sessionId, run).catch(async error => {
      await this.update(sessionId, id, { status: error?.name === 'AbortError' ? 'cancelled' : 'error', text: error instanceof Error ? error.message : '执行失败。请核对画布后再试。' }).catch(() => {})
    }).finally(() => { this.jobs.delete(sessionId) })
  }
  async submit(sessionId: string, raw: unknown): Promise<Canvas> {
    if (!this.ctx) throw new Error('DSH 当前没有可用的对话模型。')
    if (!isRecord(raw) || !validRequest(raw.requestId) || typeof raw.message !== 'string' || !raw.message.trim() || raw.message.length > 4000) throw new Error('请输入 1–4000 字的消息，并提供有效的请求编号。')
    const existing = await this.recover(sessionId)
    if (existing.assistant?.messages.some(m => m.id === raw.requestId)) return existing
    if (this.jobs.has(sessionId)) throw busy()
    const job = { controller: new AbortController(), executing: false }; this.jobs.set(sessionId, job)
    const id = `${raw.requestId}-reply`
    try {
      return await this.service.runCanvasJob(sessionId, async () => {
        const current = await this.service.store.get(sessionId)
        const selection = selectedContext(current, raw.selection)
        const requestedOptions = isRecord(raw.options) ? raw.options : {}
        // Validate user-selected drawing settings before adding a conversation turn.
        const settings = await this.prefs.get()
        const parsed = parseGenerate({ ...requestedOptions, prompt: raw.message, images: [] }, await this.service.generationDefaults(sessionId, settings))
        const options: NonNullable<AssistantSubmission['options']> = { size: parsed.size, ...(parsed.model ? { model: parsed.model } : {}), ...(parsed.aspectRatio ? { aspectRatio: parsed.aspectRatio } : {}), ...(parsed.style ? { style: parsed.style } : {}), ...(parsed.transparent ? { transparent: true } : {}) }
        const canvas = await this.service.store.updateAssistant(sessionId, (state, canvas) => {
          if (assistantBusy(state.messages)) throw busy()
          if (options.model) canvas.generationModel = options.model
          if (options.style) canvas.generationStyle = options.style
          const createdAt = new Date().toISOString()
          state.messages.push({ id: raw.requestId as string, role: 'user', text: (raw.message as string).trim(), selection, createdAt }, { id, role: 'assistant', text: '', status: 'thinking', owner: this.owner, createdAt })
        })
        this.background(sessionId, id, () => this.turn(sessionId, id, { requestId: raw.requestId as string, message: raw.message as string, selection, ...(options ? { options } : {}) }, canvas, job))
        return canvas
      })
    } catch (e) { this.jobs.delete(sessionId); throw e }
  }
  private async turn(sessionId: string, id: string, request: AssistantSubmission, canvas: Canvas, job: { controller: AbortController; executing: boolean }) {
    const selection = request.selection ?? { itemIds: [] }, board = canvas.compositions?.find(c => c.id === selection.compositionId)
    const chosen = selection.itemIds.length ? selection.itemIds : board ? [...new Set(board.layers.filter(l => !l.hidden).flatMap(l => l.assetId ? [l.assetId] : []))].slice(0, 4) : canvas.items.filter(i => i.role !== 'layer' && !i.superseded).slice(-1).map(i => i.id)
    const context = JSON.stringify({ title: canvas.title, selection, drawing: request.options, items: canvas.items.filter(i => chosen.includes(i.id) || (i.role !== 'layer' && !i.superseded)).slice(-40).map(i => ({ id: i.id, title: i.title, width: i.width, height: i.height })), boards: canvas.compositions?.map(c => ({ id: c.id, title: c.title, version: c.version })), selectedBoard: board ? { ...board, layers: board.layers.filter(l => !selection.layerIds?.length || selection.layerIds.includes(l.id)).slice(0, 100) } : undefined })
    const settings = await this.prefs.get()
    const plan = await this.planner(this.ctx!, settings.assistant ?? { provider: '', model: '' }, sessionId, { message: request.message, context, history: (canvas.assistant?.messages ?? []).filter(m => m.id !== id && m.id !== request.requestId).slice(-24).map(m => ({ role: m.role, text: `${m.text}${m.status === 'error' ? '（执行失败）' : ''}` })), images: await Promise.all(chosen.map(async imageId => ({ id: imageId, bytes: await this.service.store.readImage(sessionId, item(canvas, imageId).id) }))) }, AbortSignal.any([job.controller.signal, AbortSignal.timeout(180000)]))
    job.controller.signal.throwIfAborted()
    if (!plan.action) { await this.update(sessionId, id, { status: 'done', text: plan.reply, model: plan.model.label }); return }
    job.executing = true
    await this.update(sessionId, id, { status: 'running', text: plan.reply, model: plan.model.label, action: actionLabel(plan.action.type) })
    const result = await this.execute(sessionId, request, plan.action)
    await this.update(sessionId, id, { status: 'done', ...result, text: result.text ?? `${plan.reply}\n${result.action ?? '操作已完成。'}` })
  }
  private async execute(sessionId: string, request: AssistantSubmission, action: Record<string, unknown>): Promise<Partial<AssistantMessage>> {
    const canvas = await this.service.store.get(sessionId), settings = await this.prefs.get(), signal = new AbortController().signal
    switch (action.type) {
      case 'generate': {
        if (action.refs !== undefined && !Array.isArray(action.refs)) throw new Error('参考图格式无效。')
        const refs = (action.refs ?? []) as unknown[]
        if (refs.length > 4) throw new Error('最多使用 4 张参考图。')
        const input = parseGenerate({ ...request.options, prompt: action.prompt, images: refs.map(r => `item:${item(canvas, r).id}`), ...(typeof action.title === 'string' ? { title: action.title } : {}) }, await this.service.generationDefaults(sessionId, settings))
        const result = await this.service.generate(sessionId, input, signal)
        return { itemIds: result.items.map(i => i.id), text: `已生成 ${result.items.length} 张图片。`, action: '生成完成' }
      }
      case 'edit_image': {
        const source = item(canvas, action.imageId)
        const input = parseImageEdit({ ...action, image: `item:${source.id}`, requestId: request.requestId }, settings.watermark)
        const result = await this.service.editImage(sessionId, input, signal)
        return { itemIds: result.items.map(i => i.id), text: `${IMAGE_EDIT_LABELS[input.operation]}结果已保存，原图已保留。${result.items.flatMap(i => i.warnings ?? []).join(' ')}`, action: '图片已保存' }
      }
      case 'decompose': {
        const source = item(canvas, action.imageId)
        const input = parseDecompose({ ...action, image: `item:${source.id}`, maxImages: action.maxImages ?? 10 }, settings.watermark)
        const quote = await this.service.layerQuote(input.maxImages)
        if (!quote.enabled || !quote.creditCost) throw new Error('分层报价暂不可用，请稍后再试。')
        return { status: 'confirmation', text: `拆分「${source.title}」，最多 ${input.maxImages} 张（含底图）。${quote.pricing ? `最高预留 ${quote.creditCost} 积分，按实际返回结果结算。` : `本次 ${quote.creditCost} 积分。`}`, confirmation: { imageId: source.id, prompt: input.prompt, maxImages: input.maxImages, size: input.size, credits: quote.creditCost, requestId: randomUUID() } }
      }
      case 'create_template': {
        const result = await this.service.store.createTemplate(sessionId, text(action.templateId), text(action.palette, 'ocean'))
        return { compositionId: result.composition.id, text: `已创建「${result.composition.title}」，可以继续修改文字、配色和布局。` }
      }
      case 'create_board': {
        const sourceId = action.sourceId ? item(canvas, action.sourceId).id : ''
        const result = await this.service.store.createComposition(sessionId, sourceId, sourceId ? undefined : action)
        return { compositionId: result.composition.id, text: `已创建「${result.composition.title}」。` }
      }
      case 'edit_board': {
        const before = composition(canvas, action.id)
        if (before.version !== action.version) throw new EditConflict()
        const patches = action.patches ?? [], add = action.add ?? [], remove = action.remove ?? []
        if (!Array.isArray(patches) || !Array.isArray(add) || !Array.isArray(remove)) throw new Error('图层操作格式无效。')
        const changes = new Map<string, Record<string, unknown>>()
        for (const p of patches) {
          if (!isRecord(p) || typeof p.id !== 'string' || !isRecord(p.changes) || changes.has(p.id)) throw new Error('图层修改无效。')
          const target = before.layers.find(l => l.id === p.id)
          if (!target || target.locked) throw new Error('目标图层不存在或已锁定。')
          if (p.changes.id !== undefined || p.changes.kind !== undefined || p.changes.assetId !== undefined) throw new Error('不能更换图层身份或原始素材。')
          changes.set(p.id, p.changes)
        }
        for (const id of remove) if (!before.layers.some(l => l.id === id && !l.locked)) throw new Error('待移除图层不存在或已锁定。')
        const patch = parseCompositionEdit({ ...before, ...Object.fromEntries(['title', 'width', 'height', 'background'].filter(k => action[k] !== undefined).map(k => [k, action[k]])), layers: [...before.layers.filter(l => !remove.includes(l.id)).map(l => ({ ...l, ...changes.get(l.id) })), ...add] }, new Set(canvas.items.map(i => i.id)))
        const result = await this.service.store.editComposition(sessionId, before.id, before.version, patch)
        return { compositionId: before.id, undo: { before, version: result.composition.version }, text: '画板已更新。', action: '修改完成' }
      }
      case 'export': {
        const board = canvas.compositions?.find(c => c.id === action.id)
        const id = board?.id ?? item(canvas, action.id).id
        if (!['png', 'svg', 'pdf', 'psd'].includes(text(action.format)) || (!board && action.format !== 'png') || (action.format === 'svg' && board?.layers.some(l => l.kind === 'image' || l.ocr))) throw new Error('当前内容不支持这个导出格式。图片可导出 PNG，含图片的画板可导出 PNG、PDF 或 PSD。')
        return { text: `已准备 ${String(action.format).toUpperCase()} 导出，点击下载。`, export: { id, format: action.format as 'png' | 'svg' | 'pdf' | 'psd', ...(board ? { version: board.version } : {}) } }
      }
      default: throw new Error('助手请求了不支持的操作，未执行。')
    }
  }
  async decide(sessionId: string, raw: unknown): Promise<Canvas> {
    if (!isRecord(raw) || typeof raw.id !== 'string' || !['confirm', 'cancel', 'undo', 'stop'].includes(text(raw.decision))) throw new Error('无效的助手操作。')
    if (raw.decision === 'stop') {
      const job = this.jobs.get(sessionId)
      if (job?.executing) throw new Error('任务已经提交，结果将继续保存到画布。')
      job?.controller.abort(new DOMException('已停止思考。', 'AbortError'))
      return this.service.store.get(sessionId)
    }
    if (this.jobs.has(sessionId)) throw busy()
    const current = await this.recover(sessionId), message = current.assistant?.messages.find(m => m.id === raw.id)
    if (!message) throw new Error('助手消息不存在。')
    if (this.jobs.has(sessionId)) throw busy()
    if (raw.decision === 'undo') {
      if (!message.undo) return current
      const job = { controller: new AbortController(), executing: true }; this.jobs.set(sessionId, job)
      try { return await this.service.runCanvasJob(sessionId, async () => {
        const { before, version } = message.undo!
        await this.service.store.editComposition(sessionId, before.id, version, before)
        return this.service.store.updateAssistant(sessionId, state => { const m = state.messages.find(m => m.id === message.id)!; delete m.undo; m.text = '已撤销这次画板修改。' })
      }) } finally { this.jobs.delete(sessionId) }
    }
    // Repeated confirmation/cancel is a read, never another paid submission.
    if (message.status !== 'confirmation' || !message.confirmation) return current
    if (raw.decision === 'cancel') return this.service.store.updateAssistant(sessionId, state => {
      const current = state.messages.find(m => m.id === message.id)
      if (current?.status !== 'confirmation') throw new Error('这次分层已经处理。')
      current.status = 'cancelled'; current.text = '已取消分层，未提交绘图任务。'
    })
    const job = { controller: new AbortController(), executing: true }; this.jobs.set(sessionId, job)
    try { return await this.service.runCanvasJob(sessionId, async () => {
      const q = message.confirmation!, settings = await this.prefs.get()
      const quote = await this.service.layerQuote(q.maxImages)
      if (!quote.enabled || quote.creditCost !== q.credits) throw new Error('分层报价已变化，请取消本次请求后重新获取报价。')
      const canvas = await this.service.store.updateAssistant(sessionId, state => {
        const current = state.messages.find(m => m.id === message.id)
        if (current?.status !== 'confirmation' || current.confirmation?.requestId !== q.requestId) throw new Error('这次分层已经取消或处理。')
        current.status = 'running'; current.text = '正在拆分图层…'; current.owner = this.owner
      })
      this.background(sessionId, message.id, async () => {
        const result = await this.service.decompose(sessionId, parseDecompose({ image: `item:${q.imageId}`, maxImages: q.maxImages, prompt: q.prompt, size: q.size, quotedCredits: q.credits, requestId: q.requestId }, settings.watermark), new AbortController().signal)
        await this.update(sessionId, message.id, { status: 'done', text: '分层结果已保存到画布。', compositionId: result.composition.id })
      })
      return canvas
    }) } catch (e) { this.jobs.delete(sessionId); throw e }
  }
}
function actionLabel(type: unknown) {
  return ({ generate: '正在生成图片', edit_image: '正在编辑图片', decompose: '正在获取分层报价', create_template: '正在创建流程图', create_board: '正在创建画板', edit_board: '正在修改图层', export: '正在准备导出' } as Record<string, string>)[text(type)] ?? '正在执行'
}
