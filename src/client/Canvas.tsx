import { CreditHelp } from '../account/Wallet.js'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import type { KonvaEventObject } from 'konva/lib/Node'
import type Konva from 'konva'
import { Group, Image as KImage, Layer, Rect, Stage } from 'react-konva'
import type { CanvasItem, Composition } from '../shared/types.js'
import { isBoard, labelOf } from '../shared/types.js'
import type { AssistantClient, CanvasModel, PendingView } from './controller.js'
import { imageUrl } from './controller.js'
import type { LayerQuote } from '../shared/types.js'
import type { ConversationActions, Outcome } from './handoff.js'
import { Composer, ModelPicker, SizePicker, TransparentToggle, useDrawingOptions } from './Composer.js'
import { MODEL } from '../shared/models.js'
import { CloseIcon, DownloadIcon, EditIcon, FitIcon, HandIcon, ImageIcon, MinusIcon, PlusIcon, QuoteIcon, RedoIcon, SelectIcon, TrashIcon, UndoIcon } from './icons.js'
import { useImage } from './images.js'
import { LayerEditor, LayersIcon } from './LayerEditor.js'
import { renderLayers, downloadPng, downloadFile } from './layer-render.js'
import { alignLayers, layerBounds, layersBounds } from '../shared/layers.js'
import { CanvasArtboard } from './CanvasArtboard.js'
import { mergeSelectedLayers, selectionBounds } from './layer-actions.js'
import type { EditorModel } from './editor-model.js'
import { ImageEditDialog } from './ImageEditDialog.js'
import { exportPsd } from './psd-export.js'
import { exportPdf } from './pdf-export.js'
import { ILLUSTRATION_PROMPT_HINT, referencePrompt } from '../shared/research.js'
import type { ResearchToolId } from '../shared/research.js'
import { ResearchStyleButton, ResearchStylePicker } from './ResearchStyles.js'
import { readImportFile, ResearchSourcePicker, ResearchTools } from './ResearchTools.js'
import { ResearchDialog } from './ResearchDialog.js'
import { referenceText } from './handoff.js'
import { DiagramTemplates, TemplateButton } from './DiagramTemplates.js'
import { RegionPicker } from './RegionPicker.js'
import { composerReferences, MAX_COMPOSER_REFS } from './references.js'
import { decomposePrompt } from '../shared/regions.js'
import type { PixelBox } from '../shared/regions.js'
import { readOCR } from '../shared/ocr.js'

export interface View { x: number; y: number; scale: number }
interface Move { id: string; from: { x: number; y: number }; to: { x: number; y: number } }
type CanvasChange = { kind: 'move'; move: Move } | { kind: 'layers'; editor: EditorModel }
interface Box { x: number; y: number; width: number; height: number }
const MIN_SCALE = 0.02, MAX_SCALE = 4, PAD = 48, GAP = 80, ACCENT = '#3b6cf6'
/** Space kept clear for the label and toolbar above, and the composer below, when fitting. */
const TOP = 76, BOTTOM = 132
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))
/** Bounding box of items plus placeholder slots, in canvas units. */
export function bounds(items: Box[]): Box | undefined {
  if (!items.length) return undefined
  const x0 = Math.min(...items.map(i => i.x)), y0 = Math.min(...items.map(i => i.y))
  const x1 = Math.max(...items.map(i => i.x + i.width)), y1 = Math.max(...items.map(i => i.y + i.height))
  return { x: x0, y: y0, width: x1 - x0, height: y1 - y0 }
}
/** Fit a box inside a viewport, never enlarging past 100 %; `top` and `bottom` are reserved for floating controls. */
export function fit(box: Box, width: number, height: number, bottom = 0, top = 0): View {
  const w = Math.max(1, width - PAD * 2), h = Math.max(1, height - PAD * 2 - bottom - top)
  const scale = clamp(Math.min(w / box.width, h / box.height, 1), MIN_SCALE, MAX_SCALE)
  return { scale, x: (width - box.width * scale) / 2 - box.x * scale, y: top + PAD + (h - box.height * scale) / 2 - box.y * scale }
}
/** Expected output shape for a pending request, so the placeholder matches what will arrive. */
export function pendingShape(size: string | undefined, fallbackHeight: number): { width: number; height: number } {
  const m = size ? /^(\d+)[x:](\d+)$/.exec(size) : null
  if (!m) return { width: fallbackHeight, height: fallbackHeight }
  const w = Number(m[1]), h = Number(m[2]), k = fallbackHeight / Math.max(w, h)
  return { width: Math.round(w * k), height: Math.round(h * k) }
}
function Picture({ item, sessionId, selected, hovered, scale, panning, onSelect, onHover, onMove }: {
  item: CanvasItem; sessionId: string; selected: boolean; hovered: boolean; scale: number; panning: boolean
  onSelect(id: string): void; onHover(id: string | undefined): void; onMove(move: Move): void
}) {
  const image = useImage(imageUrl(sessionId, item.id))
  const select = (e: KonvaEventObject<MouseEvent | TouchEvent>) => { if (panning) return; e.cancelBubble = true; onSelect(item.id) }
  const handle = 8 / scale, line = 1 / scale
  return <Group x={item.x} y={item.y} draggable={!panning}
    onMouseDown={select} onTouchStart={select}
    onMouseEnter={e => { onHover(item.id); const c = e.target.getStage()?.container(); if (c) c.style.cursor = 'move' }}
    onMouseLeave={e => { onHover(undefined); const c = e.target.getStage()?.container(); if (c) c.style.cursor = '' }}
    onDragEnd={e => { e.cancelBubble = true; const to = { x: e.target.x(), y: e.target.y() }; if (to.x !== item.x || to.y !== item.y) onMove({ id: item.id, from: { x: item.x, y: item.y }, to }) }}>
    <Rect width={item.width} height={item.height} fill="#fff" shadowColor="#101828" shadowOpacity={selected ? 0.16 : 0.1} shadowBlur={(selected ? 28 : 18) / scale} shadowOffsetY={(selected ? 8 : 4) / scale} listening={false}/>
    {image ? <KImage image={image} width={item.width} height={item.height}/> : <Rect width={item.width} height={item.height} fill="#ececef"/>}
    {selected || hovered ? <Rect width={item.width} height={item.height} stroke={ACCENT} strokeWidth={(selected ? 2 : 1.5) * line} opacity={selected ? 1 : 0.55} listening={false}/> : null}
    {selected ? [[0, 0], [item.width, 0], [0, item.height], [item.width, item.height]].map(([x, y]) =>
      <Rect key={`${x},${y}`} x={x! - handle / 2} y={y! - handle / 2} width={handle} height={handle} fill="#fff" stroke={ACCENT} strokeWidth={1.5 * line} cornerRadius={1.5 * line} listening={false}/>) : null}
  </Group>
}
const noSubscribe = () => () => {}, noSnapshot = () => undefined
const NO_LAYERS: string[] = []
const compositionBox = (c: Composition): Box => {
  const b = layersBounds(c.layers), x = Math.min(0, b?.x ?? 0), y = Math.min(0, b?.y ?? 0)
  return { x: c.x + x, y: c.y + y, width: Math.max(c.width, b ? b.x + b.width : 0) - x, height: Math.max(c.height, b ? b.y + b.height : 0) - y }
}
/** Seconds since a start time, ticking once per second while mounted. */
function useElapsed(since: number): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t) }, [])
  return Math.max(0, Math.floor((now - since) / 1000))
}
/** HTML overlay for a pending result, placed over its canvas slot so text stays crisp at any zoom. */
function PendingCard({ pending, rect }: { pending: PendingView; rect: { left: number; top: number; width: number; height: number } }) {
  const seconds = useElapsed(pending.startedAt)
  const compact = rect.width < 150 || rect.height < 120
  return <div className="sd-pending" style={rect}>
    <div className="sd-pending-shine"/>
    <div className="sd-pending-body">
      <span className="sd-spinner"/>
      {compact ? null : <><strong>正在生成</strong><span className="sd-pending-time">{seconds} 秒</span><p>{pending.prompt}</p></>}
    </div>
  </div>
}
const EXAMPLES = ['热带雨林垂直分层剖面图，教材插画风格，标注每层高度和代表物种', '一只坐在苔藓石头上的红眼树蛙，自然博物水彩风格，浅色背景', '细胞有丝分裂各时期的示意图，扁平矢量风格，白色背景']
export function CanvasView({ model, active = true, conversation, defaultSize, initialTool, initialCompositionId, assistant, onAssistantRequested }: {
  model: CanvasModel; active?: boolean
  assistant?: AssistantClient | undefined
  onAssistantRequested?: (() => void) | undefined
  /** Absent for a standalone canvas: no conversation can read its items. */
  conversation?: ConversationActions | undefined
  defaultSize?: string | undefined
  initialCompositionId?: string | undefined
  initialTool?: ResearchToolId | undefined
}) {
  const state = useSyncExternalStore(model.subscribe, model.getSnapshot)
  const inConversation = !isBoard(model.sessionId)
  const bottomControls = useRef<HTMLDivElement>(null), [bottomSpace, setBottomSpace] = useState(0)
  const bottom = Math.max(assistant ? 30 : inConversation ? 72 : BOTTOM, bottomSpace)
  const items = useMemo(() => state.canvas?.items.filter(i => i.role !== 'layer' && !i.superseded) ?? [], [state.canvas])
  const compositions = useMemo(() => state.canvas?.compositions ?? [], [state.canvas])
  const allBoxes = useMemo(() => [...items, ...compositions.map(compositionBox)], [items, compositions])
  const host = useRef<HTMLDivElement>(null), stage = useRef<Konva.Stage>(null)
  const [size, setSize] = useState({ width: 0, height: 0 })
  const [view, updateView] = useState<View>({ x: 0, y: 0, scale: 0.3 })
  const fitTarget = useRef<Box>(undefined)
  const setView = (update: (view: View) => View) => { fitTarget.current = undefined; updateView(update) }
  const fitTo = useCallback((box: Box) => {
    fitTarget.current = box
    if (size.width && size.height) updateView(fit(box, size.width, size.height, bottom, TOP))
  }, [size, bottom])
  // Keep automatic framing valid throughout a sidebar transition. Manual pan or
  // zoom cancels this behavior so resizing never resets the user's chosen view.
  useLayoutEffect(() => {
    if (fitTarget.current && size.width && size.height) updateView(fit(fitTarget.current, size.width, size.height, bottom, TOP))
  }, [size, bottom])
  const [selected, setSelected] = useState<string | undefined>(initialCompositionId), [hovered, setHovered] = useState<string | undefined>()
  const [editing, setEditing] = useState(false), [confirming, setConfirming] = useState(false)
  const [prompt, setPrompt] = useState('')
  const drawingModel = state.canvas?.generationModel ?? MODEL
  const drawing = useDrawingOptions(drawingModel, defaultSize)
  const modelPicker = <ModelPicker value={drawingModel} disabled={state.generationSettingsBusy || !state.canvas}
    onChange={generationModel => { void model.setGenerationOptions({ generationModel }) }}/>
  const [templatePicker, setTemplatePicker] = useState(false)
  const [stylePicker, setStylePicker] = useState(false), [toolMenu, setToolMenu] = useState(false)
  const [sourceTool, setSourceTool] = useState<Exclude<ResearchToolId, 'generate'> | 'import' | undefined>(initialTool && initialTool !== 'generate' ? initialTool : undefined)
  const [referenceSource, setReferenceSource] = useState<{ item: CanvasItem; kind: 'reference' | 'sketch' }>()
  // Further canvas images sent alongside the reference or the edited image, up to the model's 10.
  const [extraRefs, setExtraRefs] = useState<CanvasItem[]>([])
  const [splitForText, setSplitForText] = useState(false), [editorFocus, setEditorFocus] = useState<string>()
  const [editorId, setEditorId] = useState<string | undefined>(initialCompositionId), [splitSource, setSplitSource] = useState<CanvasItem>()
  const [selectedLayers, setSelectedLayers] = useState<string[]>([]), [layerPanel, setLayerPanel] = useState(false)
  const [hand, setHand] = useState(false), [space, setSpace] = useState(false)
  const [marquee, setMarquee] = useState<Box>(), marqueeStart = useRef<{ x: number; y: number; compositionId?: string | undefined; keep: string[] }>(undefined)
  const panning = hand || space
  const [editSource, setEditSource] = useState<CanvasItem>()
  const [uploading, setUploading] = useState(false)
  const [splitPrompt, setSplitPrompt] = useState('将主要元素、说明文字与背景拆成独立图层，保持原有位置、颜色和细节。'), [splitRegions, setSplitRegions] = useState<PixelBox[]>([])
  // Regions are in the opened image's pixels; never carry them to another image.
  useEffect(() => setSplitRegions([]), [splitSource?.id])
  const [maxImages, setMaxImages] = useState(30), [operationBusy, setOperationBusy] = useState(false), [operationError, setOperationError] = useState('')
  const [quote, setQuote] = useState<LayerQuote>(), [quoteError, setQuoteError] = useState('')
  const splitCredits = quote?.enabled && quote.maxImages === maxImages ? quote.creditCost : null
  useEffect(() => {
    setQuote(undefined); setQuoteError('')
    if (!splitSource || !Number.isInteger(maxImages) || maxImages < 2 || maxImages > 100) return
    const control = new AbortController()
    void model.layerQuote(maxImages, control.signal).then(value => {
      if (!control.signal.aborted) setQuote(value)
    }).catch(error => {
      if (!control.signal.aborted) setQuoteError(error instanceof Error ? error.message : '报价获取失败')
    })
    return () => control.abort()
  }, [model, splitSource, maxImages])
  const operation = useRef(false)
  const [history, setHistory] = useState<{ done: CanvasChange[]; undone: CanvasChange[] }>({ done: [], undone: [] })
  const fitted = useRef(false), seen = useRef<string | undefined>(undefined)
  useEffect(() => active ? model.hold() : undefined, [model, active])
  useLayoutEffect(() => {
    const el = host.current
    if (!el) return
    const observer = new ResizeObserver(() => setSize({ width: el.clientWidth, height: el.clientHeight }))
    observer.observe(el); setSize({ width: el.clientWidth, height: el.clientHeight })
    return () => observer.disconnect()
  }, [editorId])
  // The prompt grows with text, references and notices; keep floating image
  // actions clear of its measured height rather than relying on a fixed gap.
  useLayoutEffect(() => {
    const el = bottomControls.current
    if (!el) return
    const measure = () => setBottomSpace(Math.ceil(el.offsetHeight + (Number.parseFloat(getComputedStyle(el).bottom) || 0) + 12))
    measure(); const observer = new ResizeObserver(measure); observer.observe(el)
    if (host.current) observer.observe(host.current)
    return () => observer.disconnect()
  }, [editorId])
  const slot = allBoxes.length ? Math.max(...allBoxes.map(i => i.height)) : 1024
  const placeholders = useMemo(() => {
    let x = allBoxes.reduce((m, i) => Math.max(m, i.x + i.width + GAP), 0)
    return state.pending.map(p => {
      // A regeneration covers the image it will replace instead of taking a new slot.
      const old = p.replaces ? items.find(i => i.id === p.replaces) : undefined
      if (old) return { ...p, x: old.x, y: old.y, width: old.width, height: old.height }
      const shape = pendingShape(p.size, slot), parent = p.parentId ? items.find(i => i.id === p.parentId) : undefined
      const slotBox = { ...p, ...shape, x, y: parent?.y ?? 0 }
      x += shape.width + GAP
      return slotBox
    })
  }, [items, allBoxes, state.pending, slot])
  const fitAll = useCallback((extra: Box[] = []) => {
    const box = bounds([...allBoxes, ...extra])
    if (box) fitTo(box)
  }, [allBoxes, fitTo])
  useEffect(() => { if (!fitted.current && allBoxes.length && size.width) { fitted.current = true; fitAll() } }, [allBoxes, size, fitAll])
  // Newly arrived results (from this view or the conversation) are revealed and selected.
  useEffect(() => {
    if (!state.canvas) return
    const entries = [...items, ...compositions], key = entries.map(i => i.id).join(',')
    // The first loaded state is the baseline; anything after it is new, including a first image.
    if (seen.current !== undefined && key !== seen.current && entries.length) {
      const known = new Set(seen.current.split(',')), fresh = entries.filter(i => !known.has(i.id))
      // Reveal what just arrived at a readable size; the fit button still shows everything.
      if (fresh.length) { const box = bounds(fresh); if (box) fitTo(box); setSelected(fresh.at(-1)!.id); setSelectedLayers([]); setEditing(false) }
    }
    seen.current = key
  }, [items, compositions, fitAll, state.canvas, size])
  const pendingKeys = state.pending.map(p => p.key).join(',')
  useEffect(() => { if (pendingKeys) fitAll(placeholders) }, [pendingKeys]) // eslint-disable-line react-hooks/exhaustive-deps
  const item = items.find(i => i.id === selected)
  // Saved versions of the selected image, oldest first; switching makes no model call.
  const versions = useMemo(() => {
    if (!item) return []
    const group = item.versionOf ?? item.id
    return (state.canvas?.items ?? []).filter(i => i.role !== 'layer' && (i.id === group || i.versionOf === group))
  }, [item, state.canvas])
  // Only plain generations can be redone: edits, imports and splits have their own dialogs.
  // Local imports and composites carry fixed placeholder prompts; older generations have no sourcePrompt but a real prompt.
  const canRegenerate = !!item && !item.imported && !item.edit && item.role !== 'layer' && !['本地导入图片', '本地合成图层'].includes(item.prompt) && !!item.prompt.trim()
  const regenerate = (target: CanvasItem) => {
    const refs = target.refs.filter(r => (state.canvas?.items ?? []).some(i => i.id === r)).map(r => `item:${r}`)
    void model.generate({ prompt: target.sourcePrompt ?? target.prompt, ...(refs.length ? { images: refs } : {}), model: target.model ?? MODEL, size: target.size, ...(target.aspectRatio && { aspectRatio: target.aspectRatio }), title: target.title,
      style: target.generationStyle ?? 'auto', ...(target.transparent ? { transparent: true } : {}), replaces: target.id }, target.refs[0])
  }
  const mainRef = referenceSource ? referenceSource.item : editing && item ? item : undefined
  // A reference deleted from the canvas drops out of the composer instead of failing the request.
  const composerRefs = composerReferences(mainRef, extraRefs.filter(r => items.some(i => i.id === r.id)))
  const savedComposition = compositions.find(c => c.id === selected), opened = compositions.find(c => c.id === editorId)
  const layerEditor = savedComposition ? model.editor(savedComposition) : undefined
  const layerState = useSyncExternalStore(layerEditor?.subscribe ?? noSubscribe, layerEditor?.getSnapshot ?? noSnapshot)
  // Scene history owns the layers; layout history owns the artboard's position.
  const composition = layerState && savedComposition ? { ...layerState.composition, x: savedComposition.x, y: savedComposition.y } : savedComposition
  useEffect(() => {
    assistant?.setSelection({ itemIds: item ? [item.id] : [], ...(savedComposition ? { compositionId: savedComposition.id, layerIds: selectedLayers } : {}) })
  }, [assistant, item?.id, savedComposition?.id, selectedLayers])
  useEffect(() => {
    if (!state.revealId) return
    const target = items.find(i => i.id === state.revealId) ?? compositions.find(c => c.id === state.revealId)
    if (target) { setSelected(target.id); setSelectedLayers([]); fitTo(target) }
  }, [state.revealId])
  const chosenLayers = composition?.layers.filter(l => selectedLayers.includes(l.id) && !l.hidden) ?? []
  const editableLayers = chosenLayers.filter(l => !l.locked)
  const selectLayer = (id: string, layerId?: string, append = false) => {
    if (operationBusy) return
    setSelectedLayers(previous => !layerId ? [] : append && selected === id ? previous.includes(layerId) ? previous.filter(l => l !== layerId) : [...previous, layerId] : selected === id && previous.includes(layerId) ? previous : [layerId])
    setSelected(id); setEditing(false); host.current?.focus()
  }
  useEffect(() => { setSelectedLayers(previous => previous.filter(id => composition?.layers.some(l => l.id === id && !l.hidden))) }, [selected, layerState?.composition.layers])
  useEffect(() => {
    const reset = () => setSpace(false)
    const warn = (e: BeforeUnloadEvent) => { if (compositions.some(c => model.editor(c).getSnapshot().dirty)) { e.preventDefault(); e.returnValue = '' } }
    window.addEventListener('blur', reset); window.addEventListener('beforeunload', warn)
    return () => { window.removeEventListener('blur', reset); window.removeEventListener('beforeunload', warn) }
  }, [model, compositions])
  useEffect(() => { if (selected && !item && !composition) setSelected(undefined) }, [selected, item, composition])
  useEffect(() => { setConfirming(false) }, [selected])
  useEffect(() => { if (!item) setEditing(false) }, [item])
  const zoomAt = (factor: number, point = { x: size.width / 2, y: size.height / 2 }) => setView(v => {
    const scale = clamp(v.scale * factor, MIN_SCALE, MAX_SCALE), k = scale / v.scale
    return { scale, x: point.x - (point.x - v.x) * k, y: point.y - (point.y - v.y) * k }
  })
  const onWheel = (e: KonvaEventObject<WheelEvent>) => {
    e.evt.preventDefault()
    const pointer = stage.current?.getPointerPosition() ?? undefined
    if (e.evt.ctrlKey || e.evt.metaKey) zoomAt(Math.exp(-e.evt.deltaY * 0.01), pointer)
    else setView(v => ({ ...v, x: v.x - e.evt.deltaX, y: v.y - e.evt.deltaY }))
  }
  const apply = (moves: Move[], to: 'from' | 'to') => { void model.move(moves.map(m => ({ id: m.id, ...m[to] }))) }
  const recordChange = (change: CanvasChange) => setHistory(h => ({ done: [...h.done, change].slice(-50), undone: [] }))
  const onMove = (move: Move) => { recordChange({ kind: 'move', move }); apply([move], 'to') }
  const recordEdit = (editor: EditorModel) => recordChange({ kind: 'layers', editor })
  const changeComposition = (update: (c: Composition) => Composition) => {
    if (!layerEditor || operationBusy) return
    const before = layerEditor.getSnapshot().composition; layerEditor.change(update)
    if (layerEditor.getSnapshot().composition !== before) recordEdit(layerEditor)
  }
  const undo = () => {
    if (operationBusy) return
    const change = history.done.at(-1); if (!change) { layerEditor?.undo(); return }
    setHistory(h => ({ done: h.done.slice(0, -1), undone: [...h.undone, change] }))
    if (change.kind === 'layers') change.editor.undo(); else apply([change.move], 'from')
  }
  const redo = () => {
    if (operationBusy) return
    const change = history.undone.at(-1); if (!change) { layerEditor?.redo(); return }
    setHistory(h => ({ done: [...h.done, change], undone: h.undone.slice(0, -1) }))
    if (change.kind === 'layers') change.editor.redo(); else apply([change.move], 'to')
  }
  const [notice, setNotice] = useState('')
  const flash = (text: string) => { setNotice(text); setTimeout(() => setNotice(n => n === text ? '' : n), 2500) }
  const handoff = async (action: (() => Promise<Outcome>) | undefined, success: string) => {
    try {
      const outcome = await action?.()
      flash(outcome === 'filled' ? success : outcome === 'copied' ? '已复制，可粘贴到原对话中' : outcome === 'busy' ? '对话正在提交，请稍后再试' : '请先打开这张画布所属的对话')
    } catch (error) { flash(error instanceof Error ? error.message : '无法写入对话输入框') }
  }
  const submit = () => {
    const text = prompt.trim()
    if (!text || inConversation || !state.canvas || model.getSnapshot().generationSettingsBusy) return
    const options = drawing.request
    const extra = composerRefs.filter(r => r.id !== mainRef?.id).map(r => `item:${r.id}`)
    if (referenceSource) void model.generate({ prompt: text, images: [`item:${referenceSource.item.id}`, ...extra], ...options }, referenceSource.item.id)
    // Opaque output keeps repeated edits of one image consistent, unless transparency was asked for.
    else if (editing && item) void model.generate({ prompt: text, images: [`item:${item.id}`, ...extra], title: `${labelOf(item)} · 编辑`, style: 'auto', ...(drawing.native && !drawing.transparent ? { opaque: true } : {}), ...options }, item.id)
    else if (extra.length) void model.generate({ prompt: text, images: extra, ...options }, composerRefs[0]!.id)
    else void model.generate({ prompt: text, ...options })
    setPrompt(''); setEditing(false); setReferenceSource(undefined); setExtraRefs([])
  }
  const upload = async (file: File) => {
    if (uploading || inConversation || operationBusy || !state.canvas) return
    const canAddReference = composerRefs.length < MAX_COMPOSER_REFS
    setUploading(true); setOperationError('')
    try {
      const image = await readImportFile(file)
      const imported = await model.importImage(image, file.name.replace(/\.[^.]+$/, '') || '上传图片')
      setSelected(imported.id); setSelectedLayers([]); setEditing(false); setReferenceSource(undefined)
      if (canAddReference) setExtraRefs(previous => previous.some(item => item.id === imported.id) ? previous : [...previous, imported])
      flash(canAddReference ? '图片已上传，并加入参考图' : '图片已上传；参考图已达上限，移除一张后可加入')
      requestAnimationFrame(() => host.current?.querySelector<HTMLTextAreaElement>('.sd-composer textarea')?.focus())
    } catch (error) { setOperationError(error instanceof Error ? error.message : '上传图片失败。') }
    finally { setUploading(false) }
  }
  const openTextEditor = (c: Composition) => {
    const assets = model.getSnapshot().canvas?.items ?? []
    const available = c.layers.filter(l => !l.hidden && !l.locked)
    setEditorFocus((available.find(l => l.kind === 'text' || readOCR(assets.find(a => a.id === l.assetId), c)) ?? available[0])?.id)
    setSourceTool(undefined); setEditorId(c.id)
  }
  const useToolSource = (source: CanvasItem, tool: Exclude<ResearchToolId, 'generate'> | 'import') => {
    setSourceTool(undefined); setSelected(source.id); setSelectedLayers([]); setEditing(false)
    if (tool === 'decompose' || tool === 'text') {
      const existing = (model.getSnapshot().canvas?.compositions ?? []).find(c => c.sourceId === source.id)
      if (tool === 'text' && existing) { openTextEditor(existing); return }
      setSplitForText(tool === 'text'); setSplitSource(source)
    } else if (tool === 'remove-background') setEditSource(source)
    else if (tool === 'reference' || tool === 'sketch') {
      const description = referencePrompt(tool)
      if (inConversation) void handoff(conversation ? () => conversation.prompt(`${referenceText(source)}\n${description}`) : undefined, '参考图已加入对话，请补充内容后发送')
      else if (assistant) { assistant.compose(description, [source.id]); onAssistantRequested?.() }
      else { setReferenceSource({ item: source, kind: tool }); setPrompt(description); requestAnimationFrame(() => host.current?.querySelector<HTMLTextAreaElement>('.sd-composer textarea')?.focus()) }
    }
  }
  const launchTool = (tool: ResearchToolId) => {
    setToolMenu(false)
    if (tool === 'generate') {
      setReferenceSource(undefined); setEditing(false)
      if (inConversation) void handoff(conversation?.focus, '请在对话输入框描述科研插图')
      else if (assistant) { assistant.focus(); onAssistantRequested?.() }
      else {
        host.current?.querySelector<HTMLTextAreaElement>('.sd-composer textarea')?.focus()
        flash(ILLUSTRATION_PROMPT_HINT)
      }
    } else if (tool === 'text' && composition) openTextEditor(composition)
    else if (item) useToolSource(item, tool)
    else setSourceTool(tool)
  }
  const remove = () => { if (item) void model.remove(item.id); else if (composition) void model.deleteComposition(composition.id); setConfirming(false) }
  const operate = async (action: () => Promise<void>) => {
    if (operation.current) return
    operation.current = true; setOperationBusy(true); setOperationError('')
    try { await action() } catch (error) { setOperationError(error instanceof Error ? error.message : '操作失败') }
    finally { operation.current = false; setOperationBusy(false) }
  }
  const createBoard = () => operate(async () => { if (item) { const created = await model.createComposition(item.id); setSelected(created.id); setEditorId(created.id) } })
  const split = () => operate(async () => {
    if (!splitSource || splitCredits == null) return
    const source = splitSource, forText = splitForText
    setSplitSource(undefined)
    const created = await model.decompose({ image: `item:${source.id}`, prompt: decomposePrompt(splitPrompt, splitRegions, source.width, source.height), maxImages, quotedCredits: splitCredits })
    setSplitRegions([])
    setSelected(created.id); setSelectedLayers([]); flash(created.layerTask?.billing ? `分层完成，实收 ${created.layerTask.billing.chargedCredits} 积分，已退回 ${created.layerTask.billing.refundedCredits} 积分。` : '分层完成，直接点击图层编辑；Shift 可多选')
    if (forText) openTextEditor(created)
  })
  const removeLayers = () => {
    if (!layerEditor || operationBusy) return
    const ids = new Set(editableLayers.map(l => l.id))
    changeComposition(c => ({ ...c, layers: c.layers.filter(l => !ids.has(l.id)) })); setSelectedLayers([])
  }
  const mergeLayers = () => operate(async () => {
    if (!layerEditor) return
    const id = await mergeSelectedLayers(model, layerEditor, selectedLayers)
    recordEdit(layerEditor); setSelectedLayers([id]); flash('已合并图层，可撤销恢复')
  })
  const pointer = () => { const p = stage.current?.getPointerPosition(); return p ? { x: (p.x - view.x) / view.scale, y: (p.y - view.y) / view.scale } : undefined }
  const startMarquee = (e: KonvaEventObject<MouseEvent | TouchEvent>) => {
    if (e.target !== e.target.getStage() || panning || operationBusy || ('button' in e.evt && e.evt.button !== 0)) return
    const p = pointer(); if (!p) return
    const keep = 'shiftKey' in e.evt && e.evt.shiftKey ? selectedLayers : []
    marqueeStart.current = { ...p, compositionId: composition?.id, keep }; setMarquee({ ...p, width: 0, height: 0 })
    setSelectedLayers(keep); setEditing(false); host.current?.focus()
  }
  const endMarquee = () => {
    const start = marqueeStart.current
    if (!start) return
    if (marquee && (marquee.width * view.scale > 3 || marquee.height * view.scale > 3)) {
      const hits = compositions.map(saved => {
        const c = model.editor(saved).getSnapshot().composition
        return { id: c.id, layers: c.layers.filter(l => {
          if (l.locked || l.hidden) return false
          const b = layerBounds(l), x = saved.x + b.x, y = saved.y + b.y
          return x <= marquee.x + marquee.width && x + b.width >= marquee.x && y <= marquee.y + marquee.height && y + b.height >= marquee.y
        }).map(l => l.id) }
      })
      const target = hits.find(c => c.id === start.compositionId && c.layers.length) ?? hits.findLast(c => c.layers.length)
      if (target) { setSelected(target.id); setSelectedLayers([...new Set([...(target.id === start.compositionId ? start.keep : []), ...target.layers])]) }
    } else if (!start.keep.length) { setSelected(undefined); setSelectedLayers([]) }
    marqueeStart.current = undefined; setMarquee(undefined)
  }
  const startEdit = () => {
    setConfirming(false)
    if (assistant && item) { assistant.compose('修改这张图：', [item.id]); onAssistantRequested?.(); return }
    if (inConversation) { if (item) void handoff(conversation && (() => conversation.edit(item)), '已引用图片，请在对话中描述修改要求'); return }
    setEditing(true); requestAnimationFrame(() => host.current?.querySelector<HTMLTextAreaElement>('.sd-composer textarea')?.focus())
  }
  const onKey = (e: React.KeyboardEvent) => {
    if ((e.target as HTMLElement).closest('input,textarea,select,button')) return
    const mod = e.metaKey || e.ctrlKey
    if (e.code === 'Space') { e.preventDefault(); setSpace(true); return }
    if (operationBusy) return
    if (mod && e.key.toLowerCase() === 'z') { e.preventDefault(); if (e.shiftKey) redo(); else undo() }
    else if (mod && e.key.toLowerCase() === 'a' && composition) { e.preventDefault(); setSelectedLayers(composition.layers.filter(l => !l.locked && !l.hidden).map(l => l.id)) }
    else if ((e.key === 'Delete' || e.key === 'Backspace') && (item || composition)) { e.preventDefault(); if (chosenLayers.length) removeLayers(); else setConfirming(true) }
    else if (e.key === 'Tab' && item) { e.preventDefault(); startEdit() }
    else if (e.key === 'Escape') { setEditing(false); setConfirming(false); setSelectedLayers([]); setSelected(undefined); setLayerPanel(false); setMarquee(undefined); marqueeStart.current = undefined }
    else if (e.key === '0' && mod) { e.preventDefault(); fitAll() }
    else if (!mod && e.key.toLowerCase() === 'v') setHand(false)
    else if (!mod && e.key.toLowerCase() === 'h') setHand(true)
    else if (layerEditor && editableLayers.length && ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) {
      e.preventDefault(); const step = e.shiftKey ? 10 : 1, dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0, dy = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0
      const ids = new Set(editableLayers.map(l => l.id)); changeComposition(c => ({ ...c, layers: c.layers.map(l => ids.has(l.id) ? { ...l, x: l.x + dx, y: l.y + dy } : l) }))
    }
  }
  const toolbar = useRef<HTMLDivElement>(null), [toolbarWidth, setToolbarWidth] = useState(280), [toolbarHeight, setToolbarHeight] = useState(42)
  useLayoutEffect(() => {
    const el = toolbar.current; if (!el) return
    const measure = () => { setToolbarWidth(el.offsetWidth); setToolbarHeight(el.offsetHeight) }
    measure(); const observer = new ResizeObserver(measure); observer.observe(el); return () => observer.disconnect()
  }, [item?.id, composition?.id, chosenLayers.length, confirming, inConversation, editorId])
  const viewControls = useRef<HTMLDivElement>(null), [viewControlsBottom, setViewControlsBottom] = useState(58)
  useLayoutEffect(() => {
    const el = viewControls.current; if (!el) return
    const measure = () => setViewControlsBottom(el.offsetTop + el.offsetHeight + 8)
    measure(); const observer = new ResizeObserver(measure); observer.observe(el); return () => observer.disconnect()
  }, [editorId])
  // Floating controls stay inside the canvas even when the image extends past its edge.
  const inside = (left: number, width: number) => clamp(left, 8, Math.max(8, size.width - width - 8))
  const screen = (b: Box) => ({ left: view.x + b.x * view.scale, top: view.y + b.y * view.scale, width: b.width * view.scale, height: b.height * view.scale })
  const chosenBox = layersBounds(chosenLayers)
  const box = item ? screen(item) : composition ? screen(chosenBox ? { ...chosenBox, x: composition.x + chosenBox.x, y: composition.y + chosenBox.y } : composition) : undefined
  // Keep selected-image actions below the floating view controls, including when they wrap.
  const labelTop = box ? Math.max(viewControlsBottom, box.top - 24) : 0
  const toolbarTop = composition && layerPanel ? viewControlsBottom + 6 : box ? (labelTop - toolbarHeight - 10 >= viewControlsBottom ? labelTop - toolbarHeight - 10 : Math.min(Math.max(labelTop + 26, box.top + box.height + 10), Math.max(viewControlsBottom, size.height - bottom - toolbarHeight - 12))) : 0
  const labelWidth = box ? Math.min(Math.max(box.width, 180), size.width - 16) : 0
  const waiting = state.pending.some(p => p.key.startsWith('local-'))
  const layerTasks = state.canvas?.layerTasks?.filter(task => task.error) ?? []
  const reviewWarning = item?.warnings?.join('；')
  const error = operationError || layerState?.error || state.error, toast = notice || (reviewWarning ? undefined : state.message)
  const dots = Math.max(8, 24 * view.scale)
  const empty = !items.length && !compositions.length && !state.pending.length && !state.loading
  if (opened) return <LayerEditor key={opened.id} model={model} initial={opened} initialSelectedId={editorFocus} conversation={conversation} onOpenCopy={setEditorId} onClose={() => { setEditorId(undefined); setEditorFocus(undefined); setSelected(opened.id) }}/>
  return <div className="sd-canvas-shell">
    {layerTasks.length > 0 && <div className="sd-layer-recoveries" aria-label="待取回的分层任务">
      {layerTasks.map(task => {
        const recovering = state.pending.some(p => p.key === task.id), removing = state.dismissingLayerTasks?.includes(task.id)
        return <div key={task.id} className="sd-alert sd-layer-recovery" role="status" aria-busy={recovering || removing}>
          <span>{removing ? '正在移除取回记录，请稍候。' : recovering ? '正在取回分层结果，请稍候。' : task.error}</span>
          <div className="sd-layer-recovery-actions">
            <button type="button" className="sd-button" disabled={recovering || removing} onClick={() => { setOperationError(''); void model.refresh(task.id) }}>取回分层结果</button>
            <button type="button" className="sd-button" disabled={recovering || removing} onClick={() => { setOperationError(''); void model.dismissLayerTask(task.id) }}>移除取回记录</button>
          </div>
        </div>
      })}
    </div>}
    <div className="sd-canvas" data-mode={inConversation ? 'conversation' : 'board'} ref={host} tabIndex={0} onKeyDown={onKey} onKeyUp={e => { if (e.code === 'Space') setSpace(false) }}
    style={{ backgroundSize: `${dots}px ${dots}px`, backgroundPosition: `${view.x}px ${view.y}px`, cursor: panning ? 'grab' : 'default' }}>
    <div className="sd-canvas-bar" ref={viewControls}>
      <div className="sd-research-actions">
        <button type="button" className="sd-button" disabled={operationBusy} onClick={() => setToolMenu(true)} aria-haspopup="dialog">科研工具</button>
        {inConversation && modelPicker}
        {inConversation ? <ResearchStyleButton value={state.canvas?.generationStyle ?? 'auto'} busy={!!state.generationSettingsBusy} open={stylePicker} onClick={() => setStylePicker(true)}/> : null}
        <button type="button" className="sd-button sd-import-button" disabled={operationBusy} onClick={() => setSourceTool('import')} aria-label="上传图片" title="上传 PNG 或 JPEG 图片"><ImageIcon size={14}/><span>上传图片</span></button>
      </div>
      <div className="sd-zoom" role="toolbar" aria-label="视图">
        <button onClick={() => setHand(false)} aria-pressed={!hand} title="选择与框选 (V)" aria-label="选择与框选"><SelectIcon/></button>
        <button onClick={() => setHand(true)} aria-pressed={hand} title="抓手 (H)，按住空格临时平移" aria-label="抓手"><HandIcon/></button>
        <span className="sd-zoom-sep"/>
        <button onClick={undo} disabled={operationBusy || (!layerState?.canUndo && !history.done.length)} title="撤销 (⌘Z)" aria-label="撤销"><UndoIcon/></button>
        <button onClick={redo} disabled={operationBusy || (!layerState?.canRedo && !history.undone.length)} title="重做 (⇧⌘Z)" aria-label="重做"><RedoIcon/></button>
        <span className="sd-zoom-sep"/>
        <button onClick={() => zoomAt(1 / 1.2)} title="缩小" aria-label="缩小"><MinusIcon/></button>
        <button className="sd-zoom-value" onClick={() => fitAll()} title="适应窗口 (⌘0)">{Math.round(view.scale * 100)}%</button>
        <button onClick={() => zoomAt(1.2)} title="放大" aria-label="放大"><PlusIcon/></button>
        <button onClick={() => fitAll()} title="适应窗口 (⌘0)" aria-label="适应窗口"><FitIcon/></button>
      </div>
    </div>
    {size.width > 0 ? <Stage ref={stage} width={size.width} height={size.height} x={view.x} y={view.y} scaleX={view.scale} scaleY={view.scale}
      draggable={panning} onWheel={onWheel}
      onMouseDown={startMarquee} onTouchStart={startMarquee}
      onMouseMove={() => { const start = marqueeStart.current, p = pointer(); if (start && p) setMarquee({ x: Math.min(start.x, p.x), y: Math.min(start.y, p.y), width: Math.abs(p.x - start.x), height: Math.abs(p.y - start.y) }) }}
      onMouseUp={endMarquee} onMouseLeave={endMarquee} onTouchEnd={endMarquee}
      onDragMove={e => { if (e.target === e.target.getStage()) setView(v => ({ ...v, x: e.target.x(), y: e.target.y() })) }}
      onDragEnd={e => { if (e.target === e.target.getStage()) setView(v => ({ ...v, x: e.target.x(), y: e.target.y() })) }}>
      <Layer>
        {items.map(i => <Picture key={i.id} item={i} sessionId={model.sessionId} selected={i.id === selected} hovered={i.id === hovered} scale={view.scale} panning={panning}
          onSelect={id => { setSelected(id); setSelectedLayers([]); if (id !== selected) setEditing(false); host.current?.focus() }} onHover={setHovered} onMove={onMove}/>)}
        {compositions.map(c => <CanvasArtboard key={c.id} model={model} initial={c} active={c.id === selected} selected={c.id === selected ? selectedLayers : NO_LAYERS} scale={view.scale} panning={panning} busy={operationBusy} onSelect={selectLayer} onMove={onMove} onEdit={recordEdit}/>)}
        {marquee ? <Rect {...marquee} stroke={ACCENT} strokeWidth={1 / view.scale} fill="#3b6cf622" listening={false}/> : null}
      </Layer>
    </Stage> : null}
    {placeholders.map(p => <PendingCard key={p.key} pending={p} rect={screen(p)}/>)}
    {empty ? <div className="sd-empty">
      <div className="sd-empty-icon"><ImageIcon size={22}/></div>
      <strong>{inConversation ? '这个对话的画布' : '新画布'}</strong>
      <p>{inConversation ? '在对话中描述画面，生成的图片会出现在这里。选中图片后可回到同一个对话继续修改。' : assistant ? '在右侧助手描述想画的内容。' : '描述你想要的画面，生成第一张图。这个画布不属于任何对话。'}</p>
      {!assistant ? <div className="sd-examples">{EXAMPLES.map(x => <button key={x} type="button" onClick={() => {
        if (inConversation) void handoff(conversation && (() => conversation.prompt(x)), '示例已填入对话，可修改后发送')
        else { setPrompt(x); host.current?.querySelector<HTMLTextAreaElement>('.sd-composer textarea')?.focus() }
      }}>{x}</button>)}</div> : null}
    </div> : null}
    {item && box ? <>
      <div className="sd-label" style={{ left: inside(box.left, labelWidth), top: labelTop, width: labelWidth }}>
        <span className="sd-label-title"><ImageIcon size={12}/>{labelOf(item)}{item.edit?.needsReview ? ' · 需检查' : ''}</span><span className="sd-label-size">{item.width} × {item.height}</span>
      </div>
      <div className="sd-float" ref={toolbar} role="toolbar" aria-label="图片操作" style={{ left: inside(box.left, toolbarWidth), top: toolbarTop }}>
        {confirming ? <>
          <span className="sd-float-text">删除这张图？本机文件也会删除</span>
          <button className="sd-float-danger" onClick={remove}>删除</button>
          <button onClick={() => setConfirming(false)}>取消</button>
        </> : <>
          <button onClick={() => editing ? setEditing(false) : startEdit()} aria-pressed={editing}><EditIcon/>编辑<kbd>Tab</kbd></button>
          {canRegenerate ? <button disabled={state.pending.some(p => p.replaces === item.id)} onClick={() => regenerate(item)} title="用同样的描述和参数再生成一次，结果放在原位置；旧版本保留，可随时切回。按 1 张图计费"><RedoIcon/>重新生成</button> : null}
          {versions.length > 1 ? <span className="sd-versions" role="group" aria-label="切换版本">
            <button disabled={versions[0]!.id === item.id} onClick={() => { const i = versions.findIndex(v => v.id === item.id); void model.showVersion(versions[i - 1]!.id) }} aria-label="上一个版本">‹</button>
            <span>{versions.findIndex(v => v.id === item.id) + 1} / {versions.length}</span>
            <button disabled={versions.at(-1)!.id === item.id} onClick={() => { const i = versions.findIndex(v => v.id === item.id); void model.showVersion(versions[i + 1]!.id) }} aria-label="下一个版本">›</button>
          </span> : null}
          <button disabled={operationBusy || state.pending.some(p => p.parentId === item.id)} onClick={() => { setSplitForText(false); setSplitSource(item); setOperationError('') }}><LayersIcon/>分图层</button>
          <button disabled={operationBusy || state.pending.some(p => p.parentId === item.id)} onClick={() => setEditSource(item)} title="去背景、涂抹消除、扩图、变清晰">AI 处理</button>
          <button disabled={operationBusy} onClick={() => { void createBoard() }} title="创建可添加文字与图形的画板，不调用模型">加文字 / 图形</button>
          {inConversation ? <button onClick={() => { void handoff(conversation && (() => conversation.reference(item)), '已引用到对话输入框') }} title="引用到对话输入框"><QuoteIcon/>引用</button>
            : <button disabled={composerRefs.some(r => r.id === item.id) || composerRefs.length >= MAX_COMPOSER_REFS} onClick={() => { if (assistant) { assistant.reference(item.id); onAssistantRequested?.() } else setExtraRefs(v => [...v, item]) }} title={assistant ? "加入助手参考图，最多 4 张" : "加入输入框作为参考图，最多 10 张"}><PlusIcon/>加入参考</button>}
          <span className="sd-float-sep"/>
          <a href={imageUrl(model.sessionId, item.id, true)} download={`${labelOf(item)}.png`} title="下载原图" aria-label="下载"><DownloadIcon/></a>
          <button onClick={() => setConfirming(true)} title="删除" aria-label="删除"><TrashIcon/></button>
        </>}
      </div>
    </> : null}
    {composition && box ? <>
      <div className="sd-label" style={{ left: inside(box.left, labelWidth), top: labelTop, width: labelWidth }}><span className="sd-label-title"><LayersIcon/>{chosenLayers.length === 1 ? chosenLayers[0]!.name : chosenLayers.length ? `已选择 ${chosenLayers.length} 个图层` : composition.title}</span><span className="sd-label-size">{layerState?.dirty || layerState?.saving ? '保存中…' : layerState?.error ? '尚未保存' : '已保存'}</span></div>
      <div className="sd-float" ref={toolbar} role="toolbar" aria-label={chosenLayers.length ? '图层操作' : '画板操作'} style={{ left: inside(box.left, toolbarWidth), top: toolbarTop }}>
        {confirming ? <><span className="sd-float-text">删除画板？原图和素材会保留</span><button className="sd-float-danger" onClick={remove}>删除</button><button onClick={() => setConfirming(false)}>取消</button></> : <>
          {chosenLayers.length > 1 ? <>
            <button disabled={operationBusy || editableLayers.length !== chosenLayers.length} onClick={() => { void mergeLayers() }}><LayersIcon/>合并图层</button>
            <button disabled={operationBusy || editableLayers.length < 2} onClick={() => changeComposition(c => ({ ...c, layers: alignLayers(c.layers, new Set(selectedLayers), 'grid') }))}>自动整理</button>
          </> : null}
          <button onClick={() => setLayerPanel(!layerPanel)} aria-pressed={layerPanel} title="在当前画布中选择、显示或锁定图层"><LayersIcon/>图层</button>
          <button disabled={operationBusy} onClick={() => { setHistory({ done: [], undone: [] }); setEditorId(composition.id) }} title="打开详细编辑器，修改文字与属性">详细编辑</button>
          <span className="sd-float-sep"/>
          <button disabled={operationBusy} onClick={() => { void operate(async () => {
            const layers = chosenLayers.length ? chosenLayers : composition.layers, bounds = chosenLayers.length ? selectionBounds(layers) : { x: 0, y: 0, width: composition.width, height: composition.height }
            const png = await renderLayers(model.sessionId, layers, bounds, chosenLayers.length ? 'transparent' : composition.background); downloadPng(png, chosenLayers.length ? `${composition.title} · 选中图层` : composition.title)
          }) }} title={chosenLayers.length ? '导出选中图层 PNG' : '导出画板 PNG'} aria-label={chosenLayers.length ? '导出选中图层 PNG' : '导出画板 PNG'}><DownloadIcon/></button>
          {!chosenLayers.length ? <><button disabled={operationBusy} onClick={() => { void operate(async () => { const bytes = await exportPsd(model.sessionId, composition); downloadFile(bytes, composition.title, 'psd', 'image/vnd.adobe.photoshop'); flash('分层 PSD 已导出') }) }} title="导出独立图层及可编辑文字">PSD</button><button disabled={operationBusy} onClick={() => { void operate(async () => { downloadFile(await exportPdf(model.sessionId, composition), composition.title, 'pdf', 'application/pdf'); flash('PDF 已导出') }) }} title="导出单页 PDF">PDF</button></> : null}
          <button disabled={operationBusy || (chosenLayers.length > 0 && !editableLayers.length)} onClick={() => chosenLayers.length ? removeLayers() : setConfirming(true)} title={chosenLayers.length ? '删除所选图层，可撤销' : '删除画板'} aria-label={chosenLayers.length ? '删除所选图层' : '删除画板'}><TrashIcon/></button>
        </>}
      </div>
      {layerPanel ? <aside className="sd-inline-layers" aria-label="画布图层" style={{ top: toolbarTop + toolbarHeight + 10, bottom }}>
        {composition.layerTask?.billing ? <p className="sd-split-cost">分层实收 {composition.layerTask.billing.chargedCredits} 积分 · 已退回 {composition.layerTask.billing.refundedCredits} 积分</p> : null}
        <div className="sd-inline-layers-head"><strong>图层 <span>{composition.layers.length}</span></strong><button className="sd-icon-button" onClick={() => setLayerPanel(false)} aria-label="关闭图层列表"><CloseIcon/></button></div>
        <div className="sd-layer-list" role="listbox" aria-label="图层列表" aria-multiselectable="true">
          {[...composition.layers].reverse().map(l => <div key={l.id} className="sd-layer-row" data-selected={selectedLayers.includes(l.id)} data-hidden={l.hidden}>
            <button className="sd-layer-select" role="option" aria-selected={selectedLayers.includes(l.id)} disabled={operationBusy || l.hidden} onClick={e => selectLayer(composition.id, l.id, e.shiftKey || e.metaKey || e.ctrlKey)} title={l.name}>
              <span className="sd-layer-thumb">{l.kind === 'image' ? <img src={imageUrl(model.sessionId, l.assetId!)} alt="" loading="lazy"/> : l.kind === 'text' ? 'T' : l.kind === 'rect' ? '▭' : l.kind === 'diamond' ? '◇' : l.kind === 'arrow' ? '↗' : '○'}</span><span>{l.name}</span>
            </button>
            <button className="sd-layer-state" disabled={operationBusy} onClick={() => changeComposition(c => ({ ...c, layers: c.layers.map(value => value.id === l.id ? { ...value, hidden: !value.hidden } : value) }))} aria-label={`${l.hidden ? '显示' : '隐藏'} ${l.name}`} title={l.hidden ? '显示' : '隐藏'}>{l.hidden ? '◌' : '◉'}</button>
            <button className="sd-layer-state" disabled={operationBusy} onClick={() => changeComposition(c => ({ ...c, layers: c.layers.map(value => value.id === l.id ? { ...value, locked: !value.locked } : value) }))} aria-label={`${l.locked ? '解锁' : '锁定'} ${l.name}`} title={l.locked ? '解锁' : '锁定'}>{l.locked ? '▣' : '◇'}</button>
          </div>)}
        </div>
        <p>Shift 多选 · 拖动图层<br/>拖动底图移动整张画板</p>
      </aside> : null}
    </> : null}
    <div className="sd-bottom" ref={bottomControls}>
      {toast ? <div className="sd-toast" role="status">{toast}</div> : null}
      {error ? <div className="sd-error" role="alert"><span>{error} <CreditHelp source="plotfig" error={error}/></span>{layerState?.error ? <button type="button" className="sd-button" disabled={layerState.saving} onClick={() => { void layerEditor?.flush() }}>重试保存</button> : <button type="button" className="sd-icon-button sd-icon-small" onClick={() => { model.dismiss(); setOperationError('') }} aria-label="关闭"><CloseIcon size={12}/></button>}</div> : null}
      {composition ? <div className="sd-inline-hint">{chosenLayers.length ? `已选择 ${chosenLayers.length} 个图层 · Shift 多选` : '点击图层编辑 · 从空白处拖动框选'} · 空格平移</div> : null}
      {reviewWarning ? <div className="sd-review-warning" role="status">{reviewWarning}</div> : null}
      {inConversation ? <><TemplateButton open={templatePicker} disabled={operationBusy} onClick={() => setTemplatePicker(true)}/><button className="sd-conversation-link" onClick={() => { void handoff(conversation?.focus, '请在对话输入框继续描述') }}><QuoteIcon size={14}/>回到对话继续描述</button></> : assistant ? null : <Composer value={prompt} onChange={setPrompt} onSubmit={submit} onStop={() => model.cancel()} onUpload={upload} uploading={uploading} waiting={waiting} autoFocus={empty && active}
        placeholder={editing ? '描述要修改的地方，以及需要保持不变的部分…' : '描述你想生成的画面…'}
        context={composerRefs.length ? <span className="sd-context-refs">{composerRefs.map((r, i) => <span key={r.id} className="sd-context-chip"><img src={imageUrl(model.sessionId, r.id)} alt=""/>{composerRefs.length > 1 ? `图${i + 1} · ` : ''}{i === 0 && referenceSource ? (referenceSource.kind === 'sketch' ? '草图' : '参考') : i === 0 && editing ? '编辑' : '参考'} · {labelOf(r)}{r.id !== mainRef?.id ? <button type="button" className="sd-icon-button sd-icon-small" aria-label={`移除参考图 ${labelOf(r)}`} onClick={() => setExtraRefs(v => v.filter(x => x.id !== r.id))}><CloseIcon size={10}/></button> : null}</span>)}</span> : undefined}
        onClearContext={() => { setEditing(false); if (referenceSource && prompt === referencePrompt(referenceSource.kind)) setPrompt(''); setReferenceSource(undefined); setExtraRefs([]) }}
        modelPicker={modelPicker} disabled={state.generationSettingsBusy || operationBusy || uploading || !state.canvas}
        hint={state.generationSettingsBusy ? '正在保存绘图设置…' : waiting ? '生成中…' : undefined}>
        <ResearchStyleButton value={state.canvas?.generationStyle ?? 'auto'} busy={!!state.generationSettingsBusy} open={stylePicker} onClick={() => setStylePicker(true)}/>
        <TemplateButton open={templatePicker} disabled={operationBusy} onClick={() => setTemplatePicker(true)}/>
        <SizePicker options={drawing}/>
        {drawing.native && <TransparentToggle value={drawing.transparent} onChange={drawing.setTransparent}/>}
      </Composer>}
    </div>
    </div>
    {splitSource ? <div className="sd-split-backdrop"><div className="sd-split-dialog" role="dialog" aria-modal="true" aria-label="拆分图层" onKeyDown={e => { e.stopPropagation(); if (e.key === 'Escape') setSplitSource(undefined) }}>
      <div className="sd-split-title"><LayersIcon/><strong>拆分图层</strong><button className="sd-icon-button" aria-label="关闭分层设置" onClick={() => setSplitSource(undefined)}><CloseIcon/></button></div>
      <p>{splitForText ? '先拆分并识别图中文字，再进入文字编辑。部分装饰文字可能没有识别结果。' : '原图会保留，分层结果将放进新的可编辑画板。'}</p>
      <RegionPicker src={imageUrl(model.sessionId, splitSource.id)} width={splitSource.width} height={splitSource.height} value={splitRegions} onChange={setSplitRegions} maxHeight={260} label="框选要单独拆分的区域"/>
      <label>分层说明<textarea value={splitPrompt} onChange={e => setSplitPrompt(e.target.value)} rows={3} maxLength={4000}/></label>
      {splitRegions.length ? <p className="sd-split-cost">框选区域会以坐标写入分层说明，模型优先把每个区域内的元素拆成独立图层。</p> : null}
      <label>最多输出图片数（含底图）<input type="number" min={2} max={100} value={maxImages} onChange={e => setMaxImages(Number(e.target.value))}/></label>
      <p className="sd-split-cost" role="status">{quoteError || (quote?.maxImages !== maxImages ? '正在获取分层报价…' : !quote.enabled ? (quote.supportedMaxImages ? `当前最多支持 ${quote.supportedMaxImages} 张。` : '分层服务暂不可用。') : splitCredits == null ? '当前没有可用的积分报价。' : quote.pricing ? `最高预留 ${splitCredits} 积分，最多输出 ${maxImages} 张（含底图）。` : `本次分层共 ${splitCredits} 积分，最多输出 ${maxImages} 张（含底图）。`)}</p>
      {splitCredits != null && quote?.pricing ? <p className="sd-split-cost">输入 {quote.pricing.inputCredits} 积分。每张交付图片在 {quote.pricing.standardMaxPixels / 10000} 万像素以内收 {quote.pricing.standardCredits} 积分，超过收 {quote.pricing.largeCredits} 积分。含文字识别，完成后退回差额。</p> : null}
      <div className="sd-split-actions"><button className="sd-button" onClick={() => setSplitSource(undefined)}>取消</button><button className="sd-button sd-button-primary" disabled={operationBusy || splitCredits == null} onClick={() => { void split() }}>开始分层</button></div>
    </div></div> : null}
    {editSource ? <ImageEditDialog key={editSource.id} model={model} source={editSource} initialOperation="remove-background" onClose={() => setEditSource(undefined)} onComplete={result => setSelected(result.id)}/> : null}
    {toolMenu ? <ResearchDialog title="科研工具" onClose={() => setToolMenu(false)}><ResearchTools onSelect={launchTool}/></ResearchDialog> : null}
    {templatePicker ? <DiagramTemplates onClose={() => setTemplatePicker(false)} onCreate={async (id, palette) => {
      const created = await model.createTemplate(id, palette)
      setSelected(created.id); setSelectedLayers([]); setEditorId(created.id); setTemplatePicker(false)
    }}/> : null}
    {stylePicker ? <ResearchStylePicker value={state.canvas?.generationStyle ?? 'auto'} busy={!!state.generationSettingsBusy} error={state.error} onPick={style => { void model.setGenerationOptions({ generationStyle: style }).then(ok => { if (ok) setStylePicker(false) }) }} onClose={() => setStylePicker(false)}/> : null}
    {sourceTool ? <ResearchSourcePicker tool={sourceTool} model={model} items={items} compositions={compositions} onSelect={source => useToolSource(source, sourceTool)} onOpenComposition={id => { const c = compositions.find(c => c.id === id); if (c) openTextEditor(c) }} onClose={() => setSourceTool(undefined)}/> : null}
  </div>
}
