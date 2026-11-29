import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { RATIOS } from '../shared/types.js'
import { defaultModelSize, DRAWING_MODELS, MODEL, MODEL_IDS, modelRatios, modelSizes } from '../shared/models.js'
import type { DrawingModel, DrawingRatio } from '../shared/models.js'
import { CheckIcon, ChevronIcon, CloseIcon, ImageIcon, SendIcon, StopIcon } from './icons.js'

/** '' means the default size from settings; otherwise a tier or one of RATIOS' WxH. */
type SizeChoice = string
export function useDrawingOptions(model: DrawingModel, preferredSize?: string, initial?: { size?: string; aspectRatio?: DrawingRatio; transparent?: boolean }) {
  const [chosenSize, setSize] = useState(initial?.size ?? ''), [chosenRatio, setRatio] = useState<DrawingRatio>(initial?.aspectRatio ?? 'auto')
  const [wantsTransparent, setTransparent] = useState(initial?.transparent ?? false)
  const native = model === MODEL
  const fallback = native ? preferredSize || '2K' : defaultModelSize(model, preferredSize)
  const size = modelSizes(model).includes(chosenSize) || (native && RATIOS.some(r => r.size === chosenSize)) ? chosenSize : ''
  const ratio = !native && modelRatios(model).includes(chosenRatio) ? chosenRatio : 'auto'
  const transparent = native && wantsTransparent
  return { model, native, fallback, size, setSize, ratio, setRatio, transparent, setTransparent,
    request: { model, ...(size && { size }), ...(ratio !== 'auto' && { aspectRatio: ratio }), ...(transparent && { transparent }) } }
}
export function ModelPicker({ value, onChange, disabled }: { value: DrawingModel; onChange(model: DrawingModel): void; disabled?: boolean | undefined }) {
  return <label className="sd-model-picker" title={DRAWING_MODELS[value].label}>
    <span aria-hidden="true">{DRAWING_MODELS[value].label}</span><ChevronIcon size={12}/>
    <select aria-label="绘图模型" value={value} disabled={disabled} onChange={e => onChange(e.target.value as DrawingModel)}>
      {MODEL_IDS.map(id => <option key={id} value={id}>{DRAWING_MODELS[id].label}</option>)}
    </select>
  </label>
}
export function sizeLabel(size: SizeChoice, fallback?: string): string {
  if (!size) return fallback || '尺寸'
  return RATIOS.find(r => r.size === size)?.id ?? size
}
/** Rectangle preview for a ratio chip, scaled into a 16px box. */
function RatioGlyph({ size }: { size: string }) {
  const match = /^(\d+)[x:](\d+)$/.exec(size)
  const w = Number(match?.[1] ?? 1), h = Number(match?.[2] ?? 1)
  const k = 14 / Math.max(w, h)
  return <span className="sd-ratio-glyph"><span style={{ width: Math.max(4, w * k), height: Math.max(4, h * k) }}/></span>
}
function useOutside(open: boolean, close: () => void, ref: React.RefObject<HTMLElement | null>) {
  useEffect(() => {
    if (!open) return
    const down = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) close() }
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') close() }
    document.addEventListener('pointerdown', down, true); document.addEventListener('keydown', key, true)
    return () => { document.removeEventListener('pointerdown', down, true); document.removeEventListener('keydown', key, true) }
  }, [open, close, ref])
}
export function SizePicker({ options }: { options: ReturnType<typeof useDrawingOptions> }) {
  const { model, native, size: value, setSize, ratio, setRatio, fallback } = options
  const [open, setOpen] = useState(false), root = useRef<HTMLDivElement>(null)
  useOutside(open, () => setOpen(false), root)
  // Focus goes back to the prompt so Enter submits right after choosing.
  const finish = () => { setOpen(false); root.current?.closest('.sd-composer')?.querySelector('textarea')?.focus() }
  const pick = (v: SizeChoice) => { setSize(v); finish() }
  const label = sizeLabel(value, fallback) + (ratio === 'auto' ? '' : ' · ' + ratio)
  return <div className="sd-size" ref={root}>
    <button type="button" className="sd-chip" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)} title="尺寸与比例" aria-label={`尺寸与比例：${value || ratio !== 'auto' ? label : '默认 ' + fallback}`}>
      <RatioGlyph size={native ? value : ratio}/>{label}<ChevronIcon size={12}/>
    </button>
    {open ? <div className="sd-menu" role="menu">
      <div className="sd-menu-head">{native ? '比例 · 2K' : '画幅比例'}</div>
      <div className="sd-ratio-grid">{native ? RATIOS.map(r => <button type="button" role="menuitemradio" aria-checked={value === r.size} key={r.id} className="sd-ratio" onClick={() => pick(r.size)}>
        <RatioGlyph size={r.size}/><span>{r.id}</span></button>) : modelRatios(model).map(r => <button type="button" role="menuitemradio" aria-checked={ratio === r} key={r} className="sd-ratio" onClick={() => { setRatio(r); finish() }}>
        <RatioGlyph size={r}/><span>{r === 'auto' ? '自动' : r}</span></button>)}</div>
      <div className="sd-menu-head">{native ? '清晰度 · 比例由模型决定' : '清晰度'}</div>
      {['', ...modelSizes(model)].map(t => <button type="button" role="menuitemradio" aria-checked={value === t} key={t || 'default'} className="sd-menu-item" onClick={() => pick(t)}>
        <span>{t ? t : `默认${fallback ? `（${fallback}）` : ''}`}</span>{value === t ? <CheckIcon size={14}/> : null}</button>)}
    </div> : null}
  </div>
}
/** Transparent-background output, a toggle beside the size picker. */
export function TransparentToggle({ value, onChange }: { value: boolean; onChange(v: boolean): void }) {
  return <button type="button" className="sd-chip sd-transparent-chip" aria-label="透明背景" aria-pressed={value} onClick={() => onChange(!value)} title="透明背景：生成只保留主体的 PNG，适合图标、器件和组图素材">
    <span className="sd-checker" aria-hidden="true"/><span className="sd-transparent-label">透明背景</span>
  </button>
}
/**
 * The prompt box: grows with its text, submits on Enter (Shift+Enter for a new
 * line, IME composition respected), and turns its send button into a stop
 * button while this view waits on a request.
 */
export function Composer({ value, onChange, onSubmit, onStop, onUpload, uploading, waiting, placeholder, autoFocus, children, context, onClearContext, hint, disabled, modelPicker, actionLabel = '生成', inputLabel = '图片描述', footer }: {
  value: string; onChange(v: string): void; onSubmit(): void; onStop?: (() => void) | undefined
  /** Import a local PNG/JPEG and make it available to the current canvas. */
  onUpload?: ((file: File) => void | Promise<void>) | undefined; uploading?: boolean | undefined
  waiting?: boolean; placeholder: string; autoFocus?: boolean; children?: ReactNode
  /** A chip above the text naming what the prompt applies to (e.g. the image being edited). */
  context?: ReactNode; onClearContext?: (() => void) | undefined; hint?: string | undefined; modelPicker: ReactNode
  footer?: ReactNode
  actionLabel?: string
  inputLabel?: string
  disabled?: boolean | undefined
}) {
  const area = useRef<HTMLTextAreaElement>(null)
  useLayoutEffect(() => {
    const el = area.current
    if (!el) return
    el.style.height = 'auto'; el.style.height = Math.min(el.scrollHeight, 160) + 'px'
  }, [value])
  useEffect(() => { if (autoFocus) area.current?.focus() }, [autoFocus])
  const ready = !disabled && value.trim().length > 0
  const uploadDisabled = disabled || uploading
  const input = useRef<HTMLInputElement>(null)
  return <div className="sd-composer-shell"><form className="sd-composer" data-focus-within onSubmit={e => { e.preventDefault(); if (ready) onSubmit() }}>
    {context ? <div className="sd-composer-context">{context}{onClearContext ? <button type="button" className="sd-icon-button sd-icon-small" onClick={onClearContext} aria-label="取消"><CloseIcon size={12}/></button> : null}</div> : null}
    <textarea ref={area} rows={2} aria-label={inputLabel} placeholder={placeholder} value={value} onChange={e => onChange(e.target.value)}
      onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); if (ready) onSubmit() } }}/>
    <div className="sd-composer-bar">
      <div className="sd-composer-tools">
        {onUpload ? <>
          <button type="button" className="sd-chip sd-upload-button" disabled={uploadDisabled} onClick={() => input.current?.click()} aria-label={uploading ? '上传中…' : '上传图片'} title="上传 PNG 或 JPEG，加入当前画布并作为参考图">
            <ImageIcon size={14}/><span>{uploading ? '上传中…' : '上传图片'}</span>
          </button>
          <input ref={input} className="sd-upload-input" type="file" accept="image/png,image/jpeg,.png,.jpg,.jpeg" hidden aria-label="上传图片" onChange={e => {
            const file = e.target.files?.[0]
            e.target.value = ''
            if (file) void onUpload(file)
          }}/>
        </> : null}
        {children}
      </div>
      <div className="sd-composer-submit">{modelPicker}
      {waiting && onStop && !ready
        ? <button type="button" className="sd-send sd-send-stop" onClick={onStop} title="停止等待（已发出的请求仍可能计费）" aria-label="停止等待"><StopIcon size={14}/></button>
        : <button type="submit" className="sd-send" disabled={!ready} title={`${actionLabel}（Enter）`} aria-label={actionLabel}><SendIcon size={16}/></button>}
      </div>
    </div>
  </form><div className="sd-composer-footer">
    {footer}
    {hint ? <span className="sd-composer-hint">{hint}</span> : null}
    <span className="sd-composer-keyboard">Enter {actionLabel} · Shift + Enter 换行</span>
  </div></div>
}
