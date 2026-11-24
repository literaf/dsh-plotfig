import type { ClientContext } from '@deepseek-ai/dsh-client-runtime/client'
import { ITEM_ID, SESSION_ID } from '../shared/types.js'
import type { CanvasItem } from '../shared/types.js'

export const IMAGE_REFERENCE_SOURCE = 'plotfig-image'
export type ReferenceMode = 'reference' | 'edit'
type ItemReference = Pick<CanvasItem, 'id' | 'title'>
type Host = Pick<ClientContext, 'get'>
export interface ImageReference { sessionId: string; id: string; title: string; mode: ReferenceMode }
export interface ReferenceInsert { source: string; ref: string; label: string; clipboardText: string }
export interface ReferenceOccurrence extends ReferenceInsert {
  occurrenceId: number; offset: number; length: number; invalid?: boolean
}
export interface InputState {
  draft: string; phase: string; draftRev?: number; occurrences?: readonly ReferenceOccurrence[]
}
interface Span { start: number; end: number; draftRev: number }
interface DraftSnapshot {
  text: string
  references: readonly { offset: number; length: number }[]
  quotes?: readonly { offset: number; length: number }[]
  command?: { token: string }
}
export interface SessionInput {
  state: { getSnapshot(): InputState }
  focus?(): void
  readonly draftSnapshot?: DraftSnapshot
  insertReference?(reference: ReferenceInsert, span: Span): boolean
  actions?: { insertText(text: string, span: Span): boolean }
}
interface ReferenceSource {
  trigger: '@'; name: string
  candidates(): Promise<never[]>
  onPick(): undefined
  codec: { clipboardText(ref: string): string; serialize(ref: string, signal: AbortSignal): Promise<string> }
}
export interface ReferenceService { registerSource(source: ReferenceSource): () => void }
const ready = new WeakSet<Host>()

export const referenceText = (item: ItemReference): string => `[PlotFig 图片 item:${item.id} ${item.title}] `
export const inputBusy = (state: InputState): boolean => ['submitting', 'adjudicating', 'sending', 'submitted'].includes(state.phase)

export function parseImageReference(ref: string): ImageReference | undefined {
  try {
    const value = JSON.parse(ref) as Partial<ImageReference> | null
    if (!value || typeof value !== 'object' || typeof value.sessionId !== 'string' || !SESSION_ID.test(value.sessionId)
      || typeof value.id !== 'string' || !ITEM_ID.test(value.id) || typeof value.title !== 'string' || value.title.length > 500
      || (value.mode !== 'reference' && value.mode !== 'edit')) return undefined
    return value as ImageReference
  } catch { return undefined }
}

export function imageReference(sessionId: string, item: ItemReference, mode: ReferenceMode): ReferenceInsert {
  const value: ImageReference = { sessionId, id: item.id, title: item.title.slice(0, 500), mode }
  return { source: IMAGE_REFERENCE_SOURCE, ref: JSON.stringify(value), label: `${mode === 'edit' ? '编辑' : '参考'} · ${value.title || '未命名图片'}`, clipboardText: referenceText(value).trimEnd() }
}

/** The native editor persists the identity and resolves the model form only on the user's send. */
export function registerImageReferenceSource(ctx: Host, service: ReferenceService): () => void {
  const read = (ref: string) => {
    const value = parseImageReference(ref)
    if (!value) throw new Error('PlotFig 图片引用已失效，请从画布重新选择图片。')
    return value
  }
  const dispose = service.registerSource({
    trigger: '@', name: IMAGE_REFERENCE_SOURCE,
    candidates: async () => [], onPick: () => undefined,
    codec: {
      clipboardText: ref => referenceText(read(ref)).trimEnd(),
      serialize: async (ref, signal) => {
        signal.throwIfAborted()
        const value = read(ref), text = referenceText(value).trimEnd()
        return value.mode === 'edit' ? `请使用 PlotFig 编辑 ${text}，修改要求以本条消息的描述为准。` : text
      },
    },
  })
  ready.add(ctx)
  return () => { ready.delete(ctx); dispose() }
}

/** Resolve only the visible conversation; a stale canvas must never mutate the newly selected one. */
export function nativeInput(ctx: Host, sessionId: string): SessionInput | undefined {
  const sessions = ctx.get('sessions') as unknown as { binding(id: string): { ctx: ClientContext } | undefined } | undefined
  const service = (ctx.get('conversation') as unknown as { input?: { for(ctx: ClientContext): SessionInput } } | undefined)?.input
  const mounted = (ctx.get('sidebarRight' as never) as { mounted?: { getSnapshot(): string | undefined } } | undefined)?.mounted
  const binding = sessions?.binding(sessionId)
  return binding && service?.for && (!mounted || mounted.getSnapshot() === sessionId) ? service.for(binding.ctx) : undefined
}

/** Clipboard offsets expand every reference, quote and command; native edit spans count each as one. */
function detectOffset(snapshot: DraftSnapshot, offset: number): number {
  const atoms = [...snapshot.references, ...(snapshot.quotes ?? [])]
  if (snapshot.command) atoms.push({ offset: 0, length: snapshot.command.token.trimEnd().length })
  return offset - atoms.filter(atom => atom.offset < offset).reduce((total, atom) => total + atom.length - 1, 0)
}

function documentOf(input: SessionInput, state: InputState): DraftSnapshot | undefined {
  const snapshot = input.draftSnapshot
  return snapshot && snapshot.text === state.draft && Array.isArray(snapshot.references)
    && typeof state.draftRev === 'number' && Array.isArray(state.occurrences) ? snapshot : undefined
}

/** undefined means an older host: use the existing safe text handoff. false means the editor refused. */
export function insertImageReference(ctx: Host, sessionId: string, item: ItemReference, mode: ReferenceMode): boolean | undefined {
  const input = nativeInput(ctx, sessionId)
  if (!ready.has(ctx) || !input?.insertReference || !input.actions?.insertText) return undefined
  const state = input.state.getSnapshot(), snapshot = documentOf(input, state)
  if (!snapshot) return undefined
  if (inputBusy(state)) return false
  const reference = imageReference(sessionId, item, mode)
  if (!parseImageReference(reference.ref)) return false
  const existing = state.occurrences!.find(occurrence => {
    const value = occurrence.source === IMAGE_REFERENCE_SOURCE && parseImageReference(occurrence.ref)
    return value && value.sessionId === sessionId && value.id === item.id
  })
  if (existing?.ref === reference.ref) { input.focus?.(); return true }
  const start = detectOffset(snapshot, existing?.offset ?? snapshot.text.length)
  const applied = input.insertReference(reference, { start, end: start + (existing ? 1 : 0), draftRev: state.draftRev! })
  if (applied) queueMicrotask(() => { if (nativeInput(ctx, sessionId) === input) input.focus?.() })
  return applied
}

export function removeImageReference(ctx: Host, sessionId: string, occurrenceId: number, ref: string): boolean {
  const input = nativeInput(ctx, sessionId)
  if (!input?.actions?.insertText) return false
  const state = input.state.getSnapshot(), snapshot = documentOf(input, state)
  if (!snapshot || inputBusy(state)) return false
  const occurrence = state.occurrences!.find(value => value.occurrenceId === occurrenceId && value.source === IMAGE_REFERENCE_SOURCE && value.ref === ref)
  if (!occurrence || parseImageReference(ref)?.sessionId !== sessionId) return false
  const start = detectOffset(snapshot, occurrence.offset)
  const removed = input.actions.insertText('', { start, end: start + 1, draftRev: state.draftRev! })
  if (removed) queueMicrotask(() => { if (nativeInput(ctx, sessionId) === input) input.focus?.() })
  return removed
}
