// @vitest-environment jsdom
import { beforeEach, expect, it, vi } from 'vitest'
import { AssistantClient, CanvasModel, type Fetcher } from '../src/client/controller.js'
import { createDiagramTemplate } from '../src/shared/templates.js'
import type { Canvas, Composition } from '../src/shared/types.js'

beforeEach(() => localStorage.clear())
const board = (): Composition => ({ ...createDiagramTemplate('experiment', 'ocean'), id: 'aaaaaaaaaaaa', version: 0, sourceId: '', x: 0, y: 0 })
const canvas = (): Canvas => ({ sessionId: 'board-test', revision: 1, items: [], compositions: [board()], createdAt: 'now', updatedAt: 'now' })
it('refreshes clean editors after assistant edits but retains conflicting unsaved manual changes', async () => {
  const fetcher: Fetcher = async () => ({ ok: false, error: '版本冲突' })
  const model = new CanvasModel('board-test', fetcher, () => {})
  try {
    const original = canvas(); model.acceptAssistantCanvas(original)
    const editor = model.editor(original.compositions![0]!)
    const updated = { ...original, revision: 2, compositions: [{ ...board(), version: 1, title: '助手改名' }] }
    model.acceptAssistantCanvas(updated)
    expect(editor.getSnapshot().composition.title).toBe('助手改名')
    editor.change(c => ({ ...c, title: '用户正在修改' }))
    model.acceptAssistantCanvas({ ...updated, revision: 3, compositions: [{ ...board(), version: 2, title: '其他窗口改名' }] })
    expect(editor.getSnapshot().composition.title).toBe('用户正在修改')
    await expect(model.flushEditors()).rejects.toThrow('尚未保存')
    expect(editor.getSnapshot().dirty).toBe(true)
  } finally { model.dispose() }
})
it('retains the request id across a lost acknowledgment and client recreation, without automatic resubmission', async () => {
  const saved = canvas(), seen = new Set<string>(), requests: string[] = []
  let first = true
  const fetcher: Fetcher = async <T,>(_path: string, _signal: AbortSignal, body?: unknown) => {
    const input = body as { requestId: string; message: string }; requests.push(input.requestId)
    if (!seen.has(input.requestId)) {
      seen.add(input.requestId); saved.revision++
      ;(saved.assistant ??= { messages: [] }).messages.push({ id: input.requestId, role: 'user', text: input.message, createdAt: 'now' }, { id: input.requestId + '-reply', role: 'assistant', text: '已完成', status: 'done', createdAt: 'now' })
    }
    if (first) { first = false; throw new Error('网络断开') }
    return { ok: true, value: saved as T }
  }
  const model = new CanvasModel('board-test', fetcher, () => {}), firstClient = new AssistantClient(model, fetcher)
  try {
    firstClient.setDraft('请修改配色')
    expect(await firstClient.submit()).toBe(false)
    expect(requests).toHaveLength(1)
    firstClient.dispose()
    const reloaded = new AssistantClient(model, fetcher)
    expect(reloaded.getSnapshot().draft).toBe('请修改配色')
    expect(await reloaded.submit()).toBe(true)
    expect(requests).toHaveLength(2); expect(requests[1]).toBe(requests[0]); expect(seen.size).toBe(1)
    expect(reloaded.getSnapshot().draft).toBe('')
    reloaded.dispose()
  } finally { firstClient.dispose(); model.dispose() }
})
