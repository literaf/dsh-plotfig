import { assistantBusy, type AssistantContext, type AssistantSubmission } from '../shared/assistant.js'
import type { AccountController, AccountUI } from '../account/client.js'
import { refreshWallet } from '../account/wallet-links.js'
import { isAI4ScholarKey, KEY_REF, ROUTE } from '../shared/types.js'
import type { Canvas, CanvasEntry, CanvasItem, Composition, LayerQuote, PendingGeneration, PluginUpdate, Status } from '../shared/types.js'
import type { CredentialsPort } from './credentials-port.js'
import { EditorModel } from './editor-model.js'
import { IMAGE_EDIT_LABELS } from '../shared/image-edit.js'
import type { ImageEditInput } from '../shared/image-edit.js'
import type { GenerationStyle } from '../shared/research.js'
import type { DrawingModel, DrawingRatio } from '../shared/models.js'
import { checkInstallAction, installPlotFig } from './plugin-update.js'
import type { CheckedRelease, Installation, PluginUpdateManager } from './plugin-update.js'
export interface Catalog extends Status { canvases: CanvasEntry[]; active?: Record<string, PendingGeneration[]> }
type CanvasReply = Canvas & { pending?: PendingGeneration[] }
export interface State {
  auth?: AccountUI
  catalog?: Catalog | undefined
  loading: boolean
  keyBusy: boolean
  settingsBusy: boolean
  checkBusy?: boolean
  installation?: Installation | undefined
  error?: string | undefined
  message?: string | undefined
}
export interface CanvasState {
  canvas?: Canvas | undefined
  loading: boolean
  /** Prompts currently being generated, newest last: this view's requests plus the host's (e.g. the conversation's tool calls). */
  pending: PendingView[]
  /** Layer task ids whose saved recovery records are being removed. */
  dismissingLayerTasks?: string[]
  error?: string | undefined
  message?: string | undefined
  /** Item ids created by the most recent generation, for selection and reveal. */
  created: string[]
  revealId?: string
  generationSettingsBusy?: boolean
}
export interface PendingView { key: string; prompt: string; size?: string | undefined; parentId?: string | undefined; startedAt: number; replaces?: string | undefined }
export const MESSAGE_MS = 4000
export const POLL_MS = 3000
type Reply<T> = { ok: true; value: T } | { ok: false; error: string }
export type Method = 'GET' | 'POST' | 'PATCH' | 'DELETE'
export type Fetcher = <T>(path: string, signal: AbortSignal, body?: unknown, method?: Method) => Promise<Reply<T>>
export const request: Fetcher = async <T>(path: string, signal: AbortSignal, body?: unknown, method?: Method): Promise<Reply<T>> => {
  const response = await fetch(new URL(path.replace(/^\//, ''), document.baseURI), {
    method: method ?? (body === undefined ? 'GET' : 'POST'), credentials: 'same-origin', cache: 'no-store', signal,
    ...(body === undefined ? {} : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
  })
  if (!response.headers.get('content-type')?.includes('application/json')) {
    if (response.status === 404) throw new Error('PlotFig 本地服务未连接（HTTP 404）。请在「插件」中确认 PlotFig 已启用；若刚更新，请完整退出并重新打开 DSH。')
    throw new Error(`PlotFig 暂不可用（HTTP ${response.status}）。`)
  }
  return response.json() as Promise<Reply<T>>
}
export const imageUrl = (sessionId: string, id: string, download = false): string => {
  const url = new URL((ROUTE + '/image').slice(1), document.baseURI)
  url.searchParams.set('session', sessionId); url.searchParams.set('id', id)
  if (download) url.searchParams.set('download', '1')
  return url.href
}
export interface AssistantModelSelection { provider: string; model: string }
export interface AssistantModelInfo extends AssistantModelSelection { label: string; followsDefault: boolean }
export interface AssistantProviderInfo { provider: string; name: string; models: Array<{ id: string; name: string }> }
export interface AssistantModelsReply { providers: AssistantProviderInfo[]; default: AssistantModelSelection | null; current: AssistantModelSelection | null; effective: AssistantModelInfo | null }
export interface AssistantSettingsReply { selection: AssistantModelSelection | null; default: AssistantModelSelection | null; effective: AssistantModelInfo | null }
export interface AssistantChatMessage { role: 'user' | 'assistant'; text: string }
export interface AssistantChatReply { reply: string; model: AssistantModelInfo }
const errorText = (error: unknown, fallback: string) => error instanceof Error ? error.message : fallback
class Emitter<S extends { message?: string | undefined }> {
  protected listeners = new Set<() => void>()
  protected disposed = false
  private notice: ReturnType<typeof setTimeout> | undefined
  constructor(protected state: S) {}
  getSnapshot = (): S => this.state
  subscribe = (listener: () => void): (() => void) => { this.listeners.add(listener); return () => this.listeners.delete(listener) }
  /** Status messages are transient; errors stay until the next action. */
  protected set(patch: Partial<S>) {
    if (this.disposed) return
    this.state = { ...this.state, ...patch }
    if ('message' in patch) {
      clearTimeout(this.notice); this.notice = undefined
      const message = patch.message
      if (message) this.notice = setTimeout(() => { if (this.state.message === message) this.set({ message: undefined } as Partial<S>) }, MESSAGE_MS)
    }
    this.listeners.forEach(l => l())
  }
  notify(message: string) { this.set({ message } as Partial<S>) }
  dispose() { this.disposed = true; clearTimeout(this.notice); this.listeners.clear() }
}
/** One Session's canvas: polled while visible, written through the host routes. */
export class CanvasModel extends Emitter<CanvasState> {
  private holders = 0
  private timer: ReturnType<typeof setInterval> | undefined
  private reading: AbortController | undefined
  private queuedResume = new Set<string>()
  private recovering = new Set<string>()
  private dismissingLayerTasks = new Set<string>()
  private generating = new Map<string, AbortController>()
  private writes = 0
  private serial = 0
  private readonly path: string
  private editors = new Map<string, EditorModel>()
  constructor(readonly sessionId: string, private readonly fetcher: Fetcher, private readonly onChange: () => void) {
    super({ loading: true, pending: [], created: [] })
    this.path = `${ROUTE}/canvas?session=${encodeURIComponent(sessionId)}`
  }
  /** Keep polling while at least one view holds the model. */
  hold(): () => void {
    if (this.holders++ === 0) { void this.refresh(); this.timer = setInterval(() => { if (document.visibilityState !== 'hidden') void this.refresh() }, POLL_MS) }
    let released = false
    return () => {
      if (released) return
      released = true
      if (--this.holders === 0) {
        clearInterval(this.timer); this.timer = undefined
        this.stopReading()
      }
    }
  }
  /** Local requests are shown at once; the host's list arrives with each poll and never duplicates them. */
  private local: PendingView[] = []
  private remote: PendingGeneration[] = []
  private syncPending() {
    // Recoveries share a prompt, so match their host jobs by id, not by text.
    const mine = [...this.local], remote = this.remote.filter(p => {
      let i = mine.findIndex(local => local.key === p.key)
      if (i < 0) i = mine.findIndex(local => !this.recovering.has(local.key) && local.prompt === p.prompt)
      if (i < 0) return true
      mine.splice(i, 1); return false
    })
    this.set({ pending: [...this.local, ...remote.map(p => ({ key: p.key, prompt: p.prompt, size: p.size, parentId: p.parentId, replaces: p.replaces, startedAt: Date.parse(p.startedAt) || Date.now() }))] })
  }
  private layerTaskBusy(id: string) {
    return this.recovering.has(id) || this.dismissingLayerTasks.has(id) || this.remote.some(job => job.key === id)
  }
  private beginLayerRecovery(id: string): boolean {
    if (this.layerTaskBusy(id)) return false
    const task = this.state.canvas?.layerTasks?.find(job => job.id === id)
    if (!task) return false
    this.recovering.add(id)
    this.local = [...this.local, { key: id, prompt: '取回分层结果', size: 'auto', parentId: task.sourceId, startedAt: Date.now() }]
    this.set({ error: undefined, message: '正在取回分层结果，请稍候。' })
    this.syncPending()
    return true
  }
  private clearLayerRecoveries(ids: Iterable<string>): boolean {
    const done = new Set([...ids].filter(id => this.recovering.delete(id)))
    if (!done.size) return false
    this.local = this.local.filter(p => !done.has(p.key))
    this.syncPending()
    if (!this.recovering.size && this.state.message === '正在取回分层结果，请稍候。') this.set({ message: undefined })
    return true
  }
  private stopReading(notify = true) {
    const control = this.reading
    // Detach first: a newly opened view must not wait for an aborted fetch, and
    // that fetch's finally must not clear the new view's requests or queue.
    this.reading = undefined
    this.queuedResume.clear()
    control?.abort()
    const changed = this.clearLayerRecoveries(this.recovering)
    if (this.state.loading) this.set({ loading: false })
    if (changed && notify && !this.disposed) this.onChange()
  }
  private finishLayerRecoveries(canvas: Canvas, pending?: PendingGeneration[]): boolean {
    const active = new Set((pending ?? this.remote).map(job => job.key)), finished: string[] = []
    for (const id of this.recovering) {
      // Queued clicks have not reached the host yet. For dispatched attempts,
      // the latest host pending list wins over old errors and task timestamps.
      if (this.queuedResume.has(id) || active.has(id)) continue
      if (pending !== undefined || !canvas.layerTasks?.some(job => job.id === id)) finished.push(id)
    }
    if (!this.clearLayerRecoveries(finished)) return false
    if (finished.some(id => !canvas.layerTasks?.some(task => task.id === id))) this.set({ message: '分层结果已取回。' })
    return true
  }
  private accept(reply: CanvasReply, updateCanvas = true): boolean {
    const { pending, ...canvas } = reply, current = this.state.canvas
    // Reject the whole stale snapshot, including pending. Equal revisions may
    // still carry newer host activity, which is not persisted in the canvas.
    if (current && canvas.revision < current.revision) return false
    const activityChanged = pending !== undefined && JSON.stringify(pending) !== JSON.stringify(this.remote)
    if (pending !== undefined) this.remote = pending
    const finished = this.finishLayerRecoveries(canvas, pending)
    if (pending !== undefined) this.syncPending()
    const canvasChanged = updateCanvas && (!current || canvas.revision > current.revision)
    if (canvasChanged) {
      if (current) {
        const previous = new Set(current.items.map(item => item.id))
        if (canvas.items.some(item => !item.imported && !previous.has(item.id))) refreshWallet('plotfig')
      }
      for (const composition of canvas.compositions ?? []) {
        const editor = this.editors.get(composition.id), state = editor?.getSnapshot()
        if (editor && state && !state.dirty && !state.saving && composition.version > state.composition.version) editor.reload(composition)
      }
      this.set({ canvas, loading: false, error: undefined })
    }
    return canvasChanged || activityChanged || finished
  }
  acceptAssistantCanvas(canvas: Canvas) { this.accept(canvas); this.onChange() }
  reveal(id: string) { this.set({ revealId: id }) }
  async flushEditors() {
    for (const editor of this.editors.values()) if (!await editor.flush()) throw new Error('请先解决画板中尚未保存的修改。')
  }
  acceptDeletion(empty: Canvas) {
    this.accept(empty)
    if (this.state.canvas?.revision !== empty.revision) return
    for (const editor of this.editors.values()) editor.dispose()
    this.editors.clear()
    this.set({ created: [], error: undefined, message: undefined })
  }
  async refresh(resumeLayer?: string): Promise<void> {
    if (this.disposed || (resumeLayer && !this.beginLayerRecovery(resumeLayer))) return
    if (this.reading) {
      if (resumeLayer) this.queuedResume.add(resumeLayer)
      return
    }
    await this.readCanvas(resumeLayer)
  }
  private async readCanvas(resumeLayer?: string): Promise<void> {
    const control = new AbortController(); this.reading = control
    try {
      const reply = await this.fetcher<CanvasReply>(resumeLayer ? this.path + '&resumeLayer=' + encodeURIComponent(resumeLayer) : this.path, control.signal)
      if (control.signal.aborted || this.disposed) return
      if (!reply.ok) throw new Error(reply.error)
      // Layout edits still win over poll data, but cannot hide host task status.
      if (this.accept(reply.value, this.writes === 0)) this.onChange()
    } catch (error) {
      if (!control.signal.aborted && !this.disposed) {
        const changed = this.clearLayerRecoveries([...this.recovering].filter(id => !this.queuedResume.has(id)))
        this.set({ loading: false, error: errorText(error, '读取画布失败。') })
        if (changed || resumeLayer) this.onChange()
      }
    } finally {
      if (this.reading === control) {
        this.reading = undefined
        if (control.signal.aborted) {
          const changed = this.clearLayerRecoveries([...this.recovering].filter(id => !this.queuedResume.has(id)))
          if (changed && !this.disposed) this.onChange()
        }
        if (this.state.loading) this.set({ loading: false })
        this.resumeQueuedLayers()
      }
    }
  }
  private resumeQueuedLayers() {
    if (this.disposed || this.reading) return
    for (const id of this.queuedResume) {
      this.queuedResume.delete(id)
      // The preceding poll may have observed another view starting this task,
      // or its completed result. Neither needs another explicit resume request.
      if (this.dismissingLayerTasks.has(id) || this.remote.some(job => job.key === id) || !this.state.canvas?.layerTasks?.some(job => job.id === id)) {
        this.clearLayerRecoveries([id])
        continue
      }
      void this.readCanvas(id)
      return
    }
  }
  async generate(input: { prompt: string; model?: DrawingModel; aspectRatio?: DrawingRatio; images?: string[]; size?: string; title?: string; style?: GenerationStyle; transparent?: boolean; opaque?: boolean; replaces?: string }, parentId?: string): Promise<boolean> {
    const prompt = input.prompt.trim()
    if (!prompt) return false
    const key = `local-${++this.serial}`, control = new AbortController()
    this.generating.set(key, control)
    this.local = [...this.local, { key, prompt, size: input.aspectRatio && input.aspectRatio !== 'auto' ? input.aspectRatio : input.size, parentId, startedAt: Date.now(), replaces: input.replaces }]
    this.set({ error: undefined, message: undefined }); this.syncPending()
    try {
      const reply = await this.fetcher<{ canvas: Canvas; created: string[] }>(`${ROUTE}/generate?session=${encodeURIComponent(this.sessionId)}`, control.signal, { ...input, prompt })
      if (control.signal.aborted || this.disposed) return false
      if (!reply.ok) throw new Error(reply.error)
      this.accept(reply.value.canvas); this.set({ created: reply.value.created }); this.onChange()
      return true
    } catch (error) {
      if (!control.signal.aborted) this.set({ error: errorText(error, '生成失败。') })
      return false
    } finally {
      this.generating.delete(key)
      this.local = this.local.filter(p => p.key !== key); this.syncPending()
    }
  }
  dismiss() { this.set({ error: undefined, message: undefined }) }
  /** Stop waiting; the host still saves a billed result, which the next poll shows. */
  cancel() {
    const cancelled = new Set(this.generating.keys())
    for (const control of this.generating.values()) control.abort()
    // Layer recovery and decomposition continue on the host; cancelling image
    // request waits must not make those tasks appear stopped or removable.
    this.generating.clear(); this.local = this.local.filter(p => !cancelled.has(p.key)); this.syncPending()
    this.set({ message: '已停止等待；已发出的请求仍可能计费，完成后会出现在画布上。' })
  }
  async move(positions: Array<{ id: string; x: number; y: number }>): Promise<void> {
    const canvas = this.state.canvas
    if (!canvas || !positions.length) return
    const byId = new Map(positions.map(p => [p.id, p]))
    const moved = <T extends { id: string; x: number; y: number }>(i: T): T => { const p = byId.get(i.id); return p ? { ...i, x: Math.round(p.x), y: Math.round(p.y) } : i }
    this.set({ canvas: { ...canvas, items: canvas.items.map(moved), ...(canvas.compositions ? { compositions: canvas.compositions.map(moved) } : {}) } })
    this.writes++
    try {
      const reply = await this.fetcher<Canvas>(this.path, new AbortController().signal, { positions }, 'PATCH')
      if (!reply.ok) throw new Error(reply.error)
      if (this.writes === 1) this.accept(reply.value)
    } catch (error) { this.set({ error: errorText(error, '保存布局失败。') }) }
    finally { this.writes-- }
  }
  /** Show another saved version of a regenerated image; no model call. */
  async showVersion(id: string): Promise<void> {
    try {
      const reply = await this.fetcher<Canvas>(this.path, new AbortController().signal, { showVersion: id }, 'PATCH')
      if (!reply.ok) throw new Error(reply.error)
      this.accept(reply.value); this.onChange()
    } catch (error) { this.set({ error: errorText(error, '切换版本失败。') }) }
  }
  async remove(id: string): Promise<boolean> {
    try {
      const reply = await this.fetcher<{ canvas: Canvas }>(`${ROUTE}/item?session=${encodeURIComponent(this.sessionId)}&id=${encodeURIComponent(id)}`, new AbortController().signal, undefined, 'DELETE')
      if (!reply.ok) throw new Error(reply.error)
      this.accept(reply.value.canvas); this.onChange(); return true
    } catch (error) { this.set({ error: errorText(error, '删除失败。') }); return false }
  }
  async createComposition(sourceId: string, composition?: Composition): Promise<Composition> {
    const reply = await this.fetcher<{ canvas: Canvas; composition: Composition }>(`${ROUTE}/composition?session=${encodeURIComponent(this.sessionId)}`, new AbortController().signal, { sourceId, ...(composition ? { composition } : {}) })
    if (!reply.ok) throw new Error(reply.error)
    this.accept(reply.value.canvas); this.onChange(); return reply.value.composition
  }
  async createTemplate(templateId: string, palette: string): Promise<Composition> {
    const reply = await this.fetcher<{ canvas: Canvas; composition: Composition }>(`${ROUTE}/composition?session=${encodeURIComponent(this.sessionId)}`, new AbortController().signal, { templateId, palette })
    if (!reply.ok) throw new Error(reply.error)
    this.accept(reply.value.canvas); this.onChange(); return reply.value.composition
  }
  editor(composition: Composition): EditorModel {
    let editor = this.editors.get(composition.id)
    if (!editor) { editor = new EditorModel(composition, (c, v) => this.saveComposition(c, v)); this.editors.set(composition.id, editor) }
    return editor
  }
  async saveComposition(composition: Composition, version: number): Promise<Composition> {
    const reply = await this.fetcher<{ canvas: Canvas; composition: Composition }>(`${ROUTE}/composition?session=${encodeURIComponent(this.sessionId)}`, new AbortController().signal,
      { id: composition.id, version, composition }, 'PATCH')
    if (!reply.ok) throw new Error(reply.error)
    this.accept(reply.value.canvas); return reply.value.composition
  }
  async deleteComposition(id: string): Promise<boolean> {
    try {
      const reply = await this.fetcher<{ canvas: Canvas }>(`${ROUTE}/composition?session=${encodeURIComponent(this.sessionId)}&id=${encodeURIComponent(id)}`, new AbortController().signal, undefined, 'DELETE')
      if (!reply.ok) throw new Error(reply.error)
      this.accept(reply.value.canvas); this.onChange(); return true
    } catch (error) { this.set({ error: errorText(error, '删除画板失败。') }); return false }
  }
  async layerQuote(maxImages: number, signal: AbortSignal): Promise<LayerQuote> {
    const reply = await this.fetcher<LayerQuote>(`${ROUTE}/layer-quote?maxImages=${maxImages}`, signal)
    if (!reply.ok) throw new Error(reply.error)
    return reply.value
  }
  async dismissLayerTask(id: string) {
    if (this.disposed || this.layerTaskBusy(id) || !this.state.canvas?.layerTasks?.some(job => job.id === id)) return
    this.dismissingLayerTasks.add(id)
    this.set({ dismissingLayerTasks: [...this.dismissingLayerTasks], error: undefined, message: undefined })
    try {
      const reply = await this.fetcher<Canvas>(this.path, new AbortController().signal, { dismissLayerTask: id }, 'PATCH')
      if (this.disposed) return
      if (!reply.ok) throw new Error(reply.error)
      this.accept(reply.value); this.onChange()
    } catch (error) { this.set({ error: errorText(error, '无法移除分层取回记录。') }) }
    finally { this.dismissingLayerTasks.delete(id); this.set({ dismissingLayerTasks: [...this.dismissingLayerTasks] }) }
  }
  async decompose(input: { image: string; maxImages: number; prompt: string; quotedCredits: number }): Promise<Composition> {
    const key = `split-${++this.serial}`, parentId = input.image.slice(5)
    this.local = [...this.local, { key, prompt: `分图层 · ${this.state.canvas?.items.find(i => i.id === parentId)?.title ?? ''}`, parentId, startedAt: Date.now() }]; this.syncPending()
    try {
      const reply = await this.fetcher<{ canvas: Canvas; composition: Composition }>(`${ROUTE}/decompose?session=${encodeURIComponent(this.sessionId)}`, new AbortController().signal, { ...input, requestId: crypto.randomUUID() })
      if (!reply.ok) throw new Error(reply.error)
      this.accept(reply.value.canvas); this.onChange(); return reply.value.composition
    } finally { this.local = this.local.filter(p => p.key !== key); this.syncPending() }
  }
  async editImage(input: Omit<ImageEditInput, 'watermark'>): Promise<CanvasItem[]> {
    const key = input.requestId, parentId = input.image.slice(5), control = new AbortController()
    if (this.generating.has(key)) throw new Error('此编辑请求正在执行。')
    this.generating.set(key, control)
    this.local = [...this.local, { key, prompt: `${IMAGE_EDIT_LABELS[input.operation]} · ${this.state.canvas?.items.find(i => i.id === parentId)?.title ?? ''}`, parentId, startedAt: Date.now() }]
    this.set({ error: undefined, message: undefined }); this.syncPending()
    try {
      const reply = await this.fetcher<{ canvas: Canvas; items: CanvasItem[]; warnings: string[] }>(`${ROUTE}/edit-image?session=${encodeURIComponent(this.sessionId)}`, control.signal, input)
      if (!reply.ok) throw new Error(reply.error)
      if (!this.disposed) {
        this.accept(reply.value.canvas); this.set({ created: reply.value.items.map(i => i.id), ...(reply.value.warnings.length ? { message: reply.value.warnings.join('\n') } : {}) }); this.onChange()
      }
      return reply.value.items
    } catch (error) {
      if (control.signal.aborted) throw new Error('已停止等待；请求可能计费，完成后仍会保存到画布。')
      throw error
    } finally { this.generating.delete(key); this.local = this.local.filter(p => p.key !== key); this.syncPending() }
  }
  async importComposite(png: string, title: string, asLayer = true): Promise<CanvasItem> {
    const reply = await this.fetcher<{ canvas: Canvas; item: CanvasItem }>(`${ROUTE}/composite?session=${encodeURIComponent(this.sessionId)}`, new AbortController().signal, { png, title, asLayer })
    if (!reply.ok) throw new Error(reply.error)
    this.accept(reply.value.canvas); this.onChange(); return reply.value.item
  }
  async importImage(image: string, title: string): Promise<CanvasItem> {
    const reply = await this.fetcher<{ canvas: Canvas; item: CanvasItem }>(`${ROUTE}/import-image?session=${encodeURIComponent(this.sessionId)}`, new AbortController().signal, { image, title })
    if (!reply.ok) throw new Error(reply.error)
    this.accept(reply.value.canvas); this.onChange(); return reply.value.item
  }
  async setGenerationOptions(options: { generationStyle?: GenerationStyle; generationModel?: DrawingModel }): Promise<boolean> {
    if (this.state.generationSettingsBusy) return false
    this.set({ generationSettingsBusy: true, error: undefined }); this.writes++
    try {
      const reply = await this.fetcher<Canvas>(this.path, new AbortController().signal, options, 'PATCH')
      if (!reply.ok) throw new Error(reply.error)
      this.accept(reply.value); return true
    } catch (error) { this.set({ error: errorText(error, '保存绘图设置失败。') }); return false }
    finally { this.writes--; this.set({ generationSettingsBusy: false }) }
  }
  override dispose() { clearInterval(this.timer); this.stopReading(false); this.dismissingLayerTasks.clear(); for (const e of this.editors.values()) e.dispose(); for (const c of this.generating.values()) c.abort(); super.dispose() }
}
export const ACTIVE_MS = 2000
/** Root state: status, settings and the canvas list; per-Session models are cached here. */
export interface AssistantClientState {
  draft: string
  selection: AssistantContext
  references: string[]
  options: NonNullable<AssistantSubmission['options']>
  sending: boolean
  focus: number
  error?: string | undefined
  message?: string | undefined
}
/** UI drafts live per canvas, while messages and execution live on the host. */
export class AssistantClient extends Emitter<AssistantClientState> {
  private retry: { signature: string; id: string } | undefined
  private storageKey: string
  constructor(readonly canvas: CanvasModel, private fetcher: Fetcher) {
    super({ draft: '', selection: { itemIds: [] }, references: [], options: { size: '2K' }, sending: false, focus: 0 })
    this.storageKey = `plotfig-assistant-draft:${canvas.sessionId}`
    try {
      const saved = JSON.parse(localStorage.getItem(this.storageKey) ?? 'null')
      if (saved && typeof saved.draft === 'string') this.state = { ...this.state, draft: saved.draft.slice(0, 4000), references: Array.isArray(saved.references) ? saved.references.filter((id: unknown) => typeof id === 'string').slice(0, 4) : [], options: saved.options ?? {}, selection: saved.selection ?? { itemIds: [] } }
      if (saved?.retry && typeof saved.retry.id === 'string') this.retry = saved.retry
    } catch { /* Storage can be unavailable in the host WebView. */ }
  }
  private persist() { try { localStorage.setItem(this.storageKey, JSON.stringify({ draft: this.state.draft, references: this.state.references, options: this.state.options, selection: this.state.selection, retry: this.retry })) } catch {} }
  setDraft(draft: string) { this.set({ draft }); this.persist() }
  setOptions(options: AssistantClientState['options']) { this.set({ options }); this.persist() }
  setSelection(selection: AssistantContext) { if (JSON.stringify(selection) !== JSON.stringify(this.state.selection)) { this.set({ selection }); this.persist() } }
  reference(id: string) {
    if (!this.state.references.includes(id) && this.state.references.length >= 4) { this.set({ error: '最多使用 4 张参考图，请先移除一张。' }); return }
    this.set({ error: undefined, references: [...new Set([...this.state.references, id])].slice(0, 4), focus: this.state.focus + 1 }); this.persist() }
  removeReference(id: string) { this.set({ references: this.state.references.filter(r => r !== id) }); this.persist() }
  compose(text: string, references: string[] = []) { this.set({ draft: text, references: [...new Set([...this.state.references, ...references])].slice(0, 4), focus: this.state.focus + 1 }); this.persist() }
  focus() { this.set({ focus: this.state.focus + 1 }) }
  async submit(): Promise<boolean> {
    if (this.state.sending || !this.state.draft.trim() || assistantBusy(this.canvas.getSnapshot().canvas?.assistant?.messages ?? [])) return false
    this.set({ sending: true, error: undefined })
    const draft = this.state.draft, { selection, options, references } = this.state
    try {
      await this.canvas.flushEditors()
      const current = this.canvas.getSnapshot().canvas
      const available = new Set(current?.items?.map(i => i.id) ?? [])
      const board = current?.compositions?.find(c => c.id === selection.compositionId)
      const input = { message: draft.trim(), options, selection: {
        itemIds: [...new Set([...references, ...selection.itemIds])].filter(id => available.has(id)).slice(0, 4),
        ...(board ? { compositionId: board.id, layerIds: selection.layerIds?.filter(id => board.layers.some(l => l.id === id)) ?? [] } : {}),
      } }
      const signature = JSON.stringify(input)
      if (this.retry?.signature !== signature) this.retry = { signature, id: crypto.randomUUID() }
      this.persist()
      const reply = await this.fetcher<Canvas>(`${ROUTE}/assistant/chat?session=${encodeURIComponent(this.canvas.sessionId)}`, new AbortController().signal, { ...input, requestId: this.retry.id })
      if (!reply.ok) throw new Error(reply.error)
      this.canvas.acceptAssistantCanvas(reply.value)
      this.retry = undefined
      this.set({ draft: this.state.draft === draft ? '' : this.state.draft, references: [] }); this.persist()
      return true
    } catch (error) { this.set({ error: errorText(error, '提交状态未知，请刷新画布确认。再次发送相同内容不会重复执行。') }); return false }
    finally { this.set({ sending: false }) }
  }
  async decide(id: string, decision: 'confirm' | 'cancel' | 'undo' | 'stop') {
    if (this.state.sending) return
    this.set({ sending: true, error: undefined })
    try {
      await this.canvas.flushEditors()
      const reply = await this.fetcher<Canvas>(`${ROUTE}/assistant/action?session=${encodeURIComponent(this.canvas.sessionId)}`, new AbortController().signal, { id, decision })
      if (!reply.ok) throw new Error(reply.error)
      this.canvas.acceptAssistantCanvas(reply.value)
    } catch (error) { this.set({ error: errorText(error, '操作失败，请刷新画布确认。') }) }
    finally { this.set({ sending: false }) }
  }
}

export class Controller extends Emitter<State> {
  account?: AccountController
  setAccount(auth: AccountUI): void { this.set({ auth }) }
  updateManager?: PluginUpdateManager
  private refreshRequest: AbortController | undefined
  private models = new Map<string, CanvasModel>()
  private assistants = new Map<string, AssistantClient>()
  private active: Record<string, PendingGeneration[]> = {}
  private activeListeners = new Set<() => void>()
  private watchers = 0
  private watchTimer: ReturnType<typeof setInterval> | undefined
  private watching = false
  /** Generation keys already announced, so a canvas opens once per generation. */
  readonly announced = new Set<string>()
  getActive = (): Record<string, PendingGeneration[]> => this.active
  subscribeActive = (listener: () => void): (() => void) => { this.activeListeners.add(listener); return () => this.activeListeners.delete(listener) }
  /** Watch which Sessions have a generation running on the host, while any conversation view needs it. */
  watchActive(): () => void {
    const poll = async () => {
      if (this.watching || this.disposed || document.visibilityState === 'hidden') return
      this.watching = true
      try {
        const reply = await this.fetcher<{ active: Record<string, PendingGeneration[]> }>(ROUTE + '/active', new AbortController().signal)
        if (reply.ok && !this.disposed && JSON.stringify(reply.value.active) !== JSON.stringify(this.active)) { this.active = reply.value.active; this.activeListeners.forEach(l => l()) }
      } catch { /* the next poll retries */ } finally { this.watching = false }
    }
    if (this.watchers++ === 0) { void poll(); this.watchTimer = setInterval(() => { void poll() }, ACTIVE_MS) }
    let released = false
    return () => { if (released) return; released = true; if (--this.watchers === 0) { clearInterval(this.watchTimer); this.watchTimer = undefined } }
  }
  constructor(private readonly credentials: () => CredentialsPort, private readonly fetcher: Fetcher = request) {
    super({ loading: true, keyBusy: false, settingsBusy: false })
  }
  async assistantModels(signal: AbortSignal): Promise<AssistantModelsReply> {
    const reply = await this.fetcher<AssistantModelsReply>(`${ROUTE}/assistant/models`, signal)
    if (!reply.ok) throw new Error(reply.error)
    return reply.value
  }
  async assistantSettings(signal: AbortSignal): Promise<AssistantSettingsReply> {
    const reply = await this.fetcher<AssistantSettingsReply>(`${ROUTE}/assistant/settings`, signal)
    if (!reply.ok) throw new Error(reply.error)
    return reply.value
  }
  async saveAssistantModel(selection: AssistantModelSelection, signal: AbortSignal): Promise<AssistantSettingsReply> {
    const reply = await this.fetcher<AssistantSettingsReply>(`${ROUTE}/assistant/settings`, signal, selection)
    if (!reply.ok) throw new Error(reply.error)
    return reply.value
  }
  assistant(sessionId: string): AssistantClient {
    let assistant = this.assistants.get(sessionId)
    if (!assistant) { assistant = new AssistantClient(this.canvas(sessionId), this.fetcher); this.assistants.set(sessionId, assistant) }
    return assistant
  }
  canvas(sessionId: string): CanvasModel {
    let model = this.models.get(sessionId)
    if (!model) { model = new CanvasModel(sessionId, this.fetcher, () => { void this.attach(true) }); this.models.set(sessionId, model) }
    return model
  }
  async removeCanvases(entries: readonly CanvasEntry[]): Promise<Array<{ entry: CanvasEntry; error: string }>> {
    const removed = new Set<string>()
    const failed: Array<{ entry: CanvasEntry; error: string }> = []
    for (const entry of entries) {
      try {
        const query = new URLSearchParams({ session: entry.sessionId, revision: String(entry.revision) })
        const reply = await this.fetcher<Canvas>(`${ROUTE}/canvas?${query}`, new AbortController().signal, undefined, 'DELETE')
        if (!reply.ok) throw new Error(reply.error)
        this.models.get(entry.sessionId)?.acceptDeletion(reply.value)
        removed.add(entry.sessionId)
      } catch (error) { failed.push({ entry, error: errorText(error, '删除失败，请重试。') }) }
    }
    const catalog = this.state.catalog
    if (catalog && removed.size) {
      this.set({ catalog: { ...catalog, canvases: catalog.canvases.filter(entry => !removed.has(entry.sessionId)) } })
      this.notify(`已删除 ${removed.size} 个画布。`)
    }
    await this.attach()
    return failed
  }
  async attach(background = false): Promise<void> {
    this.refreshRequest?.abort()
    const control = new AbortController(); this.refreshRequest = control
    if (!background || !this.state.catalog) this.set({ loading: true })
    try {
      const reply = await this.fetcher<Catalog>(ROUTE, control.signal)
      if (control.signal.aborted || this.disposed) return
      if (!reply.ok) throw new Error(reply.error)
      if (reply.value.active && JSON.stringify(reply.value.active) !== JSON.stringify(this.active)) {
        this.active = reply.value.active; this.activeListeners.forEach(l => l())
      }
      this.set({ catalog: reply.value, error: undefined })
    } catch (error) { if (!control.signal.aborted) this.set({ error: errorText(error, '读取配置失败。') }) }
    finally { if (this.refreshRequest === control) { this.refreshRequest = undefined; this.set({ loading: false }) } }
  }
  async saveSettings(patch: { size?: string; watermark?: boolean }): Promise<void> {
    if (this.state.settingsBusy || !this.state.catalog) return
    this.set({ settingsBusy: true, error: undefined })
    try {
      const reply = await this.fetcher<Status>(ROUTE + '/settings', new AbortController().signal, patch)
      if (!reply.ok) throw new Error(reply.error)
      this.set({ catalog: { ...this.state.catalog, ...reply.value }, message: '设置已保存。' })
    } catch (error) { this.set({ error: errorText(error, '保存设置失败。') }) }
    finally { this.set({ settingsBusy: false }) }
  }
  async checkForUpdate(signal: AbortSignal): Promise<CheckedRelease> {
    if (this.state.installation?.phase === 'installing') return this.state.installation.release
    const reply = await this.fetcher<PluginUpdate>(ROUTE + '/update', signal)
    if (!reply.ok) throw new Error(reply.error)
    const result = reply.value
    if (!result || typeof result.currentVersion !== 'string' || typeof result.latestVersion !== 'string' ||
        !['available', 'current', 'ahead'].includes(result.status)) throw new Error('无效的版本检查结果。')
    const checked = await checkInstallAction(result, this.updateManager, signal)
    // Another open view may have started updating while we were checking.
    const active = this.getSnapshot().installation
    if (active?.phase === 'installing') return active.release
    if (!signal.aborted && active) this.set({ installation: undefined })
    return checked
  }
  async installUpdate(release: CheckedRelease): Promise<void> {
    if (release.status !== 'available' || release.action !== 'update' || this.state.installation) return
    this.set({ installation: { phase: 'installing', release } })
    try {
      if (!this.updateManager) throw new Error('当前窗口没有插件更新权限。')
      const phase = await installPlotFig(this.updateManager, release.latestVersion)
      this.set({ installation: { phase, release } })
    } catch (error) {
      this.set({ installation: { phase: 'error', release, message: errorText(error, '未能确认更新结果，请重新检查版本。') } })
    }
  }
  /** Checks the AI4Scholar balance and drawing capability for free. */
  async checkConnection(): Promise<void> {
    if (this.state.checkBusy || !this.state.catalog?.configured) return
    this.set({ checkBusy: true, error: undefined, message: undefined })
    try {
      const reply = await this.fetcher<{ ok: boolean; modelAvailable: boolean; message: string }>(ROUTE + '/check', new AbortController().signal, {})
      if (!reply.ok) throw new Error(reply.error)
      if (reply.value.ok && reply.value.modelAvailable) this.set({ message: reply.value.message }); else this.set({ error: reply.value.message })
    } catch (error) { this.set({ error: errorText(error, '连接测试失败。') }) }
    finally { this.set({ checkBusy: false }) }
  }
  async saveKey(text: string): Promise<boolean> {
    // Credentials belong to the host and remain writable while PlotFig's routes
    // are restarting or unavailable. A failed catalog read must not lock out API Keys.
    if (!text.trim() || this.state.keyBusy) return false
    this.set({ keyBusy: true, error: undefined, message: undefined })
    try {
      const key = text.trim()
      if (!isAI4ScholarKey(key)) throw new Error('请输入以 sk-user- 开头的 AI4Scholar API Key。')
      const port = this.credentials()
      if ((await port.describe(KEY_REF))?.writable === false) throw new Error('Key 由环境变量或只读来源管理，请在启动环境中修改。')
      await port.set(KEY_REF, key); await this.attach(); this.set({ message: 'AI4Scholar API Key 已保存。' }); return true
    } catch (error) { this.set({ error: errorText(error, '保存失败。') }); return false }
    finally { this.set({ keyBusy: false }) }
  }
  async removeKey(): Promise<void> {
    if (!this.state.catalog || this.state.keyBusy) return
    this.set({ keyBusy: true, error: undefined })
    try {
      const port = this.credentials()
      if ((await port.describe(KEY_REF))?.writable === false) throw new Error('Key 由环境变量或只读来源管理，请在启动环境中移除。')
      await port.unset(KEY_REF); await this.attach(); this.set({ message: '已移除 AI4Scholar API Key。' })
    } catch (error) { this.set({ error: errorText(error, '移除失败。') }) }
    finally { this.set({ keyBusy: false }) }
  }
  override dispose() { clearInterval(this.watchTimer); this.activeListeners.clear(); this.refreshRequest?.abort(); for (const a of this.assistants.values()) a.dispose(); this.assistants.clear(); for (const m of this.models.values()) m.dispose(); this.models.clear(); super.dispose() }
}
