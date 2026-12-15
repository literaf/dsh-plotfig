import { CreditHelp } from '../account/Wallet.js'
import { creditShortage } from '../account/wallet-links.js'
import type { ReactNode } from 'react'
import { downloadFile, downloadPng, renderLayers } from './layer-render.js'
import { exportSvg } from './diagram-export.js'
import { exportPdf } from './pdf-export.js'
import { exportPsd } from './psd-export.js'
import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import type { AssistantModelSelection, AssistantModelsReply, AssistantSettingsReply, CanvasModel, Controller } from './controller.js'
import { imageUrl } from './controller.js'
import type { AssistantOutcome } from './assistant-handoff.js'
import { assistantBusy, type AssistantMessage } from '../shared/assistant.js'
import { MODEL } from '../shared/models.js'
import { labelOf } from '../shared/types.js'
import { Composer, ModelPicker as DrawingModelPicker, SizePicker, TransparentToggle, useDrawingOptions } from './Composer.js'
import { ResearchStyleButton, ResearchStylePicker } from './ResearchStyles.js'
import { readImportFile } from './ResearchTools.js'
import { CloseIcon, SparkIcon } from './icons.js'

const copy = { chooseModel: '助手模型', followDefault: '跟随 DSH 默认', noModels: '请先在 DSH 中配置对话模型。', loading: '正在读取模型…' }
export interface AssistantDockProps {
  controller: Controller
  sessionId: string
  canvas: CanvasModel
  contextValue?: string
  variant?: 'home' | 'dock'
  composerTools?: ReactNode
  onSubmitted?(): void
  onHandoff?(text: string): Promise<AssistantOutcome>
  onClose?(): void
}
function ModelPicker({ models, current, busy, onChoose, onClose }: { models: AssistantModelsReply | undefined; current: AssistantModelSelection | null; busy: boolean; onChoose(selection: AssistantModelSelection | null): void; onClose(): void }) {
  return <div className="sd-assistant-model-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !busy) onClose() }}>
    <section className="sd-assistant-model-dialog" role="dialog" aria-modal="true" aria-labelledby="sd-assistant-model-title">
      <header><h2 id="sd-assistant-model-title">{copy.chooseModel}</h2><button type="button" className="sd-icon-button" aria-label="关闭" onClick={onClose} disabled={busy}><CloseIcon /></button></header>
      <div className="sd-assistant-model-scroll">
        <button type="button" className="sd-assistant-model-option" aria-pressed={!current} disabled={busy} onClick={() => onChoose(null)}><strong>{copy.followDefault}</strong><small>{models?.default?.model ? models.default.model : '使用 DSH 当前默认模型'}</small></button>
        {!models?.providers.length ? <p className="sd-assistant-model-empty">{models ? copy.noModels : copy.loading}</p> : models.providers.map(provider => <div className="sd-assistant-provider" key={provider.provider}><h3>{provider.name || provider.provider}</h3><div className="sd-assistant-model-grid">{provider.models.map(model => { const selected = current?.provider === provider.provider && current.model === model.id; return <button type="button" key={`${provider.provider}/${model.id}`} aria-pressed={selected} disabled={busy} onClick={() => onChoose({ provider: provider.provider, model: model.id })}>{model.name || model.id}</button> })}</div></div>)}
      </div>
    </section>
  </div>
}

export function AssistantDock({ controller, sessionId, canvas, contextValue, variant = 'dock', composerTools, onSubmitted, onHandoff, onClose }: AssistantDockProps) {
  const client = controller.assistant(sessionId)
  const ui = useSyncExternalStore(client.subscribe, client.getSnapshot)
  const canvasState = useSyncExternalStore(canvas.subscribe, canvas.getSnapshot)
  const messages = canvasState.canvas?.assistant?.messages ?? []
  const busy = ui.sending || assistantBusy(messages), home = variant === 'home'
  const [error, setError] = useState(''), [receipt, setReceipt] = useState(''), [uploading, setUploading] = useState(false)
  const [settings, setSettings] = useState<AssistantSettingsReply>(), [models, setModels] = useState<AssistantModelsReply>()
  const [modelDialog, setModelDialog] = useState(false), [modelBusy, setModelBusy] = useState(false), [stylePicker, setStylePicker] = useState(false)
  const scroller = useRef<HTMLDivElement>(null), root = useRef<HTMLElement>(null)
  const model = ui.options.model ?? canvasState.canvas?.generationModel ?? MODEL
  const style = ui.options.style ?? canvasState.canvas?.generationStyle ?? 'auto'
  const drawing = useDrawingOptions(model, controller.getSnapshot().catalog?.defaultSize, ui.options)
  const selection = settings?.selection ?? models?.current ?? null, effective = settings?.effective ?? models?.effective
  const selectedBoard = canvasState.canvas?.compositions?.find(c => c.id === ui.selection.compositionId)
  const selectedItem = canvasState.canvas?.items?.find(i => ui.selection.itemIds.includes(i.id))
  const contextTitle = selectedBoard?.title ?? selectedItem?.title ?? contextValue ?? canvasState.canvas?.title ?? '当前画布'
  useEffect(() => canvas.hold(), [canvas])
  useEffect(() => { if (canvasState.canvas) client.setOptions({ ...drawing.request, style }) }, [client, !!canvasState.canvas, JSON.stringify(drawing.request), style])
  useEffect(() => {
    const control = new AbortController()
    void Promise.allSettled([controller.assistantSettings(control.signal), controller.assistantModels(control.signal)]).then(([a, b]) => {
      if (control.signal.aborted) return
      if (a.status === 'fulfilled') setSettings(a.value)
      if (b.status === 'fulfilled') setModels(b.value)
    })
    return () => control.abort()
  }, [controller])
  const last = messages.at(-1), previous = messages.at(-2)
  // The host accepts the turn before the drawing API can reject it. Only
  // restore a paired prompt on request, never replace a newer draft or send it.
  const blocked = last?.role === 'assistant' && last.status === 'error' && creditShortage(last.text)
  const original = blocked && previous?.role === 'user' && last.id === previous.id + '-reply' ? previous : undefined
  const restore = () => {
    const current = client.getSnapshot()
    if (!original || busy || current.draft || current.references.length) return
    const available = new Set(canvas.getSnapshot().canvas?.items.map(item => item.id))
    client.compose(original.text, original.selection?.itemIds.filter(id => available.has(id)))
  }
  useEffect(() => { if (scroller.current) scroller.current.scrollTop = scroller.current.scrollHeight }, [messages.length, last?.status, last?.text])
  useEffect(() => { if (ui.focus) root.current?.querySelector('textarea')?.focus() }, [ui.focus])
  const submit = async () => { if (busy) return; if (await client.submit()) onSubmitted?.() }
  const chooseModel = async (next: AssistantModelSelection | null) => {
    setModelBusy(true); setError('')
    try { setSettings(await controller.saveAssistantModel(next ?? { provider: '', model: '' }, new AbortController().signal)); setModelDialog(false) }
    catch (e) { setError(e instanceof Error ? e.message : '保存模型失败。') } finally { setModelBusy(false) }
  }
  const upload = async (file: File) => {
    setUploading(true); setError('')
    try { const imported = await canvas.importImage(await readImportFile(file), file.name.replace(/\.[^.]+$/, '')); client.reference(imported.id) }
    catch (e) { setError(e instanceof Error ? e.message : '上传图片失败。') } finally { setUploading(false) }
  }
  const download = async (message: AssistantMessage) => {
    setError(''); setReceipt('')
    try {
      await canvas.flushEditors()
      const target = message.export!, current = canvas.getSnapshot().canvas
      const board = current?.compositions?.find(c => c.id === target.id)
      if (!board) {
        const image = current?.items.find(i => i.id === target.id)
        if (!image || target.format !== 'png') throw new Error('导出目标已不存在。')
        const link = document.createElement('a'); link.href = imageUrl(sessionId, image.id, true); link.download = `${labelOf(image)}.png`; link.click()
      } else {
        if (board.version !== target.version) throw new Error('画板已更新，请重新请求导出当前版本。')
        if (target.format === 'png') downloadPng(await renderLayers(sessionId, board.layers, { x: 0, y: 0, width: board.width, height: board.height }, board.background), board.title)
        else if (target.format === 'svg') downloadFile(await exportSvg(board), board.title, 'svg', 'image/svg+xml')
        else if (target.format === 'pdf') downloadFile(await exportPdf(sessionId, board), board.title, 'pdf', 'application/pdf')
        else downloadFile(await exportPsd(sessionId, board), board.title, 'psd', 'image/vnd.adobe.photoshop')
      }
      setReceipt('已发起下载。')
    } catch (e) { setError(e instanceof Error ? e.message : '导出失败。') }
  }
  const references = ui.references.map(id => canvasState.canvas?.items?.find(i => i.id === id)).filter(i => !!i)
  return <section ref={root} className={`sd-assistant${home ? ' sd-assistant-home' : ''}`} aria-label="PlotFig 助手">
    {!home ? <>
      <header className="sd-assistant-head"><div className="sd-assistant-title"><SparkIcon size={18}/><h1>PlotFig 助手</h1></div><div className="sd-assistant-head-actions"><button type="button" className="sd-assistant-model" title="选择助手模型" onClick={() => setModelDialog(true)}>{effective?.label ?? 'DSH 默认模型'}</button>{onClose ? <button className="sd-icon-button" aria-label="关闭助手" onClick={onClose}><CloseIcon/></button> : null}</div></header>
      <div className="sd-assistant-context"><span>{selectedItem || selectedBoard ? '已选择' : '画布'}</span><strong title={contextTitle}>{contextTitle}</strong>{ui.selection.layerIds?.length ? <span>{ui.selection.layerIds.length} 个图层</span> : null}</div>
      <div className="sd-assistant-messages" ref={scroller} aria-live="polite">
        {!messages.length ? <div className="sd-assistant-empty"><h2>一起把图做好。</h2><p>描述要画的内容，或选中图片继续修改。</p></div> : null}
        {messages.map(message => <article className={`sd-assistant-message sd-assistant-message-${message.role}`} key={message.id} data-status={message.status}>
          {message.text ? <p>{message.text}</p> : null}
          {message === last && blocked ? <div className="sd-assistant-actions">
            <CreditHelp source="plotfig" error={message.text}/>
            {original && !ui.draft && !ui.references.length ? <button type="button" className="sd-button" disabled={busy} onClick={restore}>填回上一条描述</button> : null}
          </div> : null}
          {message.status === 'thinking' || message.status === 'running' ? <div className="sd-assistant-thinking"><span className="sd-spinner-small"/>{message.status === 'thinking' ? '正在思考…' : message.action ?? '正在执行…'}{message.status === 'thinking' ? <button onClick={() => void client.decide(message.id, 'stop')}>停止</button> : null}</div> : null}
          {message.itemIds?.length ? <div className="sd-assistant-results">{message.itemIds.map(id => <button key={id} onClick={() => canvas.reveal(id)} title="在画布中查看"><img src={imageUrl(sessionId, id)} alt="绘图结果"/></button>)}</div> : null}
          {message.compositionId ? <button className="sd-assistant-handoff" onClick={() => canvas.reveal(message.compositionId!)}>在画布中查看</button> : null}
          {message.status === 'confirmation' ? <div className="sd-assistant-actions"><button className="sd-button sd-button-primary" disabled={ui.sending} onClick={() => void client.decide(message.id, 'confirm')}>确认分层 · {message.confirmation?.credits} 积分</button><button className="sd-button" disabled={ui.sending} onClick={() => void client.decide(message.id, 'cancel')}>取消</button></div> : null}
          {message.undo ? <button className="sd-assistant-handoff" disabled={busy} onClick={() => void client.decide(message.id, 'undo')}>撤销这次修改</button> : null}
          {message.export ? <button className="sd-button" onClick={() => void download(message)}>下载 {message.export.format.toUpperCase()}</button> : null}
          {onHandoff && message.role === 'assistant' && message.status === 'done' ? <button className="sd-assistant-handoff" onClick={() => void onHandoff(message.text)}>带回主对话</button> : null}
        </article>)}
      </div>
      {!messages.length ? <div className="sd-assistant-suggestions">{['画一张细胞有丝分裂示意图', '创建一个可编辑的实验流程图'].map(s => <button key={s} onClick={() => client.compose(s)}>{s}</button>)}</div> : null}
    </> : null}
    {ui.error || error ? <p className="sd-assistant-error" role="alert">{ui.error || error} <CreditHelp source="plotfig" error={ui.error || error}/></p> : null}
    <div className="sd-assistant-composer-wrap"><Composer value={ui.draft} onChange={value => client.setDraft(value)} onSubmit={() => void submit()} disabled={busy || uploading || canvasState.loading} actionLabel="发送" inputLabel="给 PlotFig 助手的消息" placeholder={home ? '描述想画的图，或先聊聊思路…' : '想怎么画、怎么改，直接说…'}
      footer={home ? <button type="button" className="sd-home-assistant-model" onClick={() => setModelDialog(true)}>助手 · {effective?.followsDefault ? 'DSH 默认模型' : effective?.label ?? '选择模型'}</button> : undefined}
      onUpload={upload} uploading={uploading} hint={busy ? '任务进行中，可以先写下一条消息' : undefined}
      context={references.length ? <span className="sd-context-refs">{references.map(r => <span className="sd-context-chip" key={r.id}><img src={imageUrl(sessionId, r.id)} alt=""/>{labelOf(r)}<button className="sd-icon-button sd-icon-small" aria-label={`移除参考图 ${labelOf(r)}`} onClick={() => client.removeReference(r.id)}><CloseIcon size={10}/></button></span>)}</span> : undefined}
      modelPicker={<DrawingModelPicker value={model} onChange={model => client.setOptions({ ...ui.options, model })} disabled={busy}/>}>
      <ResearchStyleButton value={style} busy={busy} open={stylePicker} onClick={() => setStylePicker(true)}/>
      {composerTools}<SizePicker options={drawing}/>{drawing.native ? <TransparentToggle value={drawing.transparent} onChange={drawing.setTransparent}/> : null}
    </Composer></div>
    {receipt ? <p className="sd-assistant-receipt" role="status" data-visible="true">{receipt}</p> : null}
    {modelDialog ? <ModelPicker models={models} current={selection} busy={modelBusy} onChoose={next => void chooseModel(next)} onClose={() => setModelDialog(false)}/> : null}
    {stylePicker ? <ResearchStylePicker newCanvas value={style} busy={false} onPick={style => { client.setOptions({ ...ui.options, style }); setStylePicker(false) }} onClose={() => setStylePicker(false)}/> : null}
  </section>
}
