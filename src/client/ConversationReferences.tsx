import { useState } from 'react'
import type { ClientContext } from '@deepseek-ai/dsh-client-runtime/client'
import { imageUrl } from './controller.js'
import { CloseIcon, ImageIcon } from './icons.js'
import { IMAGE_REFERENCE_SOURCE, inputBusy, parseImageReference, removeImageReference } from './native-references.js'
import type { ImageReference, InputState, ReferenceOccurrence } from './native-references.js'

export interface ConversationReferenceProps { session: { sessionId: string }; input: InputState }
function ReferenceCard({ value, occurrence, disabled, remove }: {
  value: ImageReference; occurrence: ReferenceOccurrence; disabled: boolean; remove(): void
}) {
  const [failed, setFailed] = useState(false)
  const title = value.title || '未命名图片'
  return <span className="sd-native-reference" data-invalid={occurrence.invalid || undefined}>
    <span className="sd-native-reference-thumb">{failed ? <ImageIcon size={18}/> : <img src={imageUrl(value.sessionId, value.id)} alt="" onError={() => setFailed(true)}/>}</span>
    <span className="sd-native-reference-label" title={title}><small>{value.mode === 'edit' ? '编辑图片' : '参考图片'}</small><span>{title}</span></span>
    <button type="button" className="sd-icon-button sd-icon-small" disabled={disabled} aria-label={`移除图片引用 ${title}`} onClick={remove}><CloseIcon size={12}/></button>
  </span>
}

/** A projection of native draft occurrences, never a second reference store. Undo/send/restore update both views. */
export function ConversationReferences({ ctx, session, input }: ConversationReferenceProps & { ctx: Pick<ClientContext, 'get'> }) {
  const references = (input.occurrences ?? []).flatMap(occurrence => {
    const value = occurrence.source === IMAGE_REFERENCE_SOURCE && parseImageReference(occurrence.ref)
    return value && value.sessionId === session.sessionId ? [{ occurrence, value }] : []
  })
  if (!references.length) return null
  return <div className="sd sd-native-references" role="group" aria-label="PlotFig 图片引用">
    {references.map(({ occurrence, value }) => <ReferenceCard key={`${session.sessionId}:${occurrence.occurrenceId}:${value.id}`} value={value} occurrence={occurrence} disabled={inputBusy(input)}
      remove={() => { removeImageReference(ctx, session.sessionId, occurrence.occurrenceId, occurrence.ref) }}/>) }
  </div>
}
