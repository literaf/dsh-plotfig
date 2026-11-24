// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { conversationActions, referenceItem } from '../src/client/handoff.js'
import { ConversationReferences } from '../src/client/ConversationReferences.js'
import { imageReference, parseImageReference, registerImageReferenceSource, removeImageReference } from '../src/client/native-references.js'
import type { InputState, ReferenceOccurrence, ReferenceService, SessionInput } from '../src/client/native-references.js'

const item = { id: 'abcdefabcdef', title: '枝头知更鸟' }
function fixture() {
  const sourceDispose = vi.fn(), registered: Parameters<ReferenceService['registerSource']>[0][] = []
  const triggers = { registerSource: vi.fn((source: Parameters<ReferenceService['registerSource']>[0]) => { registered.push(source); return sourceDispose }) }
  const state: InputState = { draft: '保留这段文字', phase: 'plain', draftRev: 7, occurrences: [] }
  const snapshot: NonNullable<SessionInput['draftSnapshot']> = { text: state.draft, references: [] }
  const input = { state: { getSnapshot: () => state }, draftSnapshot: snapshot, insertReference: vi.fn(() => true), actions: { insertText: vi.fn(() => true) }, focus: vi.fn(), setDraft: vi.fn(), submit: vi.fn() }
  const current = { id: 'session-a' }, binding = { ctx: {} }
  const services: Record<string, unknown> = {
    inputTriggers: triggers, sessions: { binding: (id: string) => id === 'session-a' ? binding : undefined },
    conversation: { input: { for: () => input, requestDraftInitialization: vi.fn(() => 'applied') } },
    sidebarRight: { mounted: { getSnapshot: () => current.id } },
  }
  const ctx = { get: (key: string) => services[key] } as never
  const dispose = registerImageReferenceSource(ctx, triggers)
  const occurrence = (offset = 0, occurrenceId = 11): ReferenceOccurrence => {
    const reference = imageReference('session-a', item, 'reference')
    return { ...reference, occurrenceId, offset, length: reference.clipboardText.length }
  }
  return { ctx, state, snapshot, input, current, occurrence, triggers, registered, dispose, sourceDispose }
}
afterEach(() => vi.unstubAllGlobals())

describe('native image references', () => {
  it('inserts an atomic reference after an existing draft, without replacing it or submitting', async () => {
    const f = fixture()
    expect(await referenceItem(f.ctx, 'session-a', item)).toBe('filled')
    expect(f.input.insertReference).toHaveBeenCalledWith(imageReference('session-a', item, 'reference'), { start: 6, end: 6, draftRev: 7 })
    expect(f.state.draft).toBe('保留这段文字')
    expect(f.input.setDraft).not.toHaveBeenCalled(); expect(f.input.submit).not.toHaveBeenCalled()
    const ref = f.occurrence(); f.state.occurrences = [ref]
    f.state.draft = f.snapshot.text = ref.clipboardText
    f.snapshot.references = [ref]
    await referenceItem(f.ctx, 'session-a', { ...item })
    expect(f.input.insertReference).toHaveBeenCalledOnce()
    await conversationActions(f.ctx, 'session-a').edit(item)
    expect(f.input.insertReference).toHaveBeenLastCalledWith(imageReference('session-a', item, 'edit'), { start: 0, end: 1, draftRev: 7 })
    f.dispose()
  })

  it('removes only the chosen image after a command, file reference, quote and emoji', () => {
    const f = fixture()
    const file = { source: 'reference', ref: 'paper.pdf', label: 'paper.pdf', clipboardText: '@paper.pdf', occurrenceId: 4, offset: 6, length: 10 }
    const prefix = '/goal @paper.pdf 引用文字\n🐦 '
    const image = f.occurrence(prefix.length)
    f.state.draft = f.snapshot.text = prefix + image.clipboardText + ' 颜色改成蓝色'
    f.state.phase = 'claimed'; f.state.occurrences = [file, image]
    f.snapshot.references = [file, image]; f.snapshot.command = { token: '/goal ' }; f.snapshot.quotes = [{ offset: 17, length: 4 }]
    expect(removeImageReference(f.ctx, 'session-a', image.occurrenceId, image.ref)).toBe(true)
    // detect form: [command] [file] [quote]\n🐦 [image] 颜色改成蓝色
    expect(f.input.actions.insertText).toHaveBeenCalledExactlyOnceWith('', { start: 9, end: 10, draftRev: 7 })
    expect(f.input.setDraft).not.toHaveBeenCalled(); expect(f.input.submit).not.toHaveBeenCalled()
    f.state.phase = 'sending'
    expect(removeImageReference(f.ctx, 'session-a', image.occurrenceId, image.ref)).toBe(false)
    expect(f.input.actions.insertText).toHaveBeenCalledOnce()
    f.dispose()
  })

  it('honors editor refusal and stale cards without copying or changing a different session', async () => {
    const f = fixture(), image = f.occurrence()
    f.state.draft = f.snapshot.text = image.clipboardText; f.state.occurrences = [image]; f.snapshot.references = [image]
    expect(removeImageReference(f.ctx, 'session-a', 99, image.ref)).toBe(false)
    f.current.id = 'session-b'
    expect(removeImageReference(f.ctx, 'session-a', image.occurrenceId, image.ref)).toBe(false)
    expect(f.input.actions.insertText).not.toHaveBeenCalled()
    f.current.id = 'session-a'; f.input.insertReference.mockReturnValue(false)
    expect(await conversationActions(f.ctx, 'session-a').edit(item)).toBe('busy')
    expect(f.input.setDraft).not.toHaveBeenCalled()
    f.dispose()
  })

  it('serializes the image identity and edit intent only on send, and rejects malformed or cancelled references', async () => {
    const f = fixture(), codec = f.registered[0]!.codec
    const reference = imageReference('session-a', item, 'edit')
    expect(reference.label).toBe('编辑 · 枝头知更鸟'); expect(reference.label).not.toContain('item:')
    expect(await codec.serialize(reference.ref, new AbortController().signal)).toContain(`请使用 PlotFig 编辑 [PlotFig 图片 item:${item.id} 枝头知更鸟]`)
    expect(parseImageReference('{broken')).toBeUndefined()
    await expect(codec.serialize('{broken', new AbortController().signal)).rejects.toThrow('引用已失效')
    const aborted = new AbortController(); aborted.abort()
    await expect(codec.serialize(reference.ref, aborted.signal)).rejects.toThrow()
    f.dispose(); expect(f.sourceDispose).toHaveBeenCalledOnce()
  })

  it('derives cards from restored native occurrences and follows native deletion, busy state and session switches', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    const f = fixture(), image = f.occurrence(), node = document.createElement('div'), root = createRoot(node)
    f.state.draft = f.snapshot.text = image.clipboardText; f.state.occurrences = [image]; f.snapshot.references = [image]
    const render = (session = 'session-a') => act(async () => root.render(<ConversationReferences ctx={f.ctx} session={{ sessionId: session }} input={{ ...f.state }}/>))
    try {
      await render()
      expect(node.querySelector('img')?.src).toContain('session=session-a&id=abcdefabcdef')
      expect(node.textContent).toContain(item.title); expect(node.textContent).not.toContain('item:')
      f.state.phase = 'sending'; await render(); expect(node.querySelector('button')?.disabled).toBe(true)
      f.state.phase = 'plain'; await render()
      await act(async () => node.querySelector('button')!.click())
      expect(f.input.actions.insertText).toHaveBeenCalledOnce()
      f.state.occurrences = []; await render(); expect(node.innerHTML).toBe('')
      f.state.occurrences = [image]; await render(); expect(node.querySelectorAll('img')).toHaveLength(1)
      await render('session-b'); expect(node.innerHTML).toBe('')
    } finally { await act(async () => root.unmount()); f.dispose() }
  })
})
