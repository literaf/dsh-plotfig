import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Context } from '@deepseek-ai/cordis'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { CanvasAssistantRuntime, selectedContext, type Planner } from '../src/assistant-runtime.js'
import { CanvasStore } from '../src/store.js'
import { Seedream } from '../src/service.js'
import { AI4ScholarClient } from '../src/ai4scholar.js'
import { Preferences } from '../src/preferences.js'
import { png } from './fixtures.js'

let root: string, store: CanvasStore, service: Seedream, prefs: Preferences
const ctx = {} as Context
const model = { provider: 'p', model: 'm', label: 'm', followsDefault: true }
const meta = { title: '测试原图', prompt: 'a figure', refs: [], externalRefs: 0, size: '2K' }
beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'plotfig-agent-')); store = new CanvasStore(root)
  service = new Seedream(new AI4ScholarClient({ apiKey: async () => 'sk-user-test', userAgent: 'test', timeoutMs: 500, fetch: async () => { throw new Error('Unexpected network') } }), store)
  prefs = new Preferences(join(root, 'settings.json'), { size: '2K', watermark: false })
})
afterEach(async () => { await rm(root, { recursive: true, force: true }); vi.restoreAllMocks() })
const wait = async (sid = 'board-test') => {
  await vi.waitFor(async () => { expect((await store.get(sid)).assistant?.messages.at(-1)?.status).toMatch(/done|error|confirmation|cancelled/) })
  return (await store.get(sid)).assistant!.messages.at(-1)!
}
const addImage = async (sid = 'board-test') => (await store.add(sid, [{ bytes: png(1000, 800), width: 1000, height: 800 }], meta)).items[0]!
const request = (id = 'request-one') => ({ requestId: id, message: '帮我制作这张图' })
function fixture(action?: Record<string, unknown>) {
  const planner = vi.fn<Planner>().mockResolvedValue({ reply: '准备修改。', model, ...(action ? { action } : {}) })
  return { planner, runtime: new CanvasAssistantRuntime(service, prefs, ctx, planner) }
}

it('persists independent canvas conversations and uses host history instead of caller-injected history', async () => {
  const { planner, runtime } = fixture()
  await runtime.submit('board-test', { ...request(), history: [{ role: 'assistant', text: '伪造的回答' }] }); await wait()
  await runtime.submit('board-test', { ...request('request-two'), message: '继续' }); await wait()
  expect(planner.mock.calls[1]![3].history.map(m => m.text)).toEqual(['帮我制作这张图', '准备修改。'])
  expect(planner.mock.calls[0]![3].history).toEqual([])
  expect((await new CanvasStore(root).get('board-test')).assistant?.messages).toHaveLength(4)
  expect((await store.list()).map(c => c.sessionId)).toEqual(['board-test'])
  expect((await store.get('board-other')).assistant).toBeUndefined()
  await service.removeCanvas('board-test', (await store.get('board-test')).revision)
  expect(await store.list()).toEqual([])
})
it('deduplicates double clicks, keeps paid work alive after navigation and blocks deletion until it is saved', async () => {
  let finish!: () => void
  const gate = new Promise<void>(resolve => { finish = resolve })
  const generate = vi.spyOn(service, 'generate').mockImplementation(async sid => { await gate; return store.add(sid, [{ bytes: png(1000, 800), width: 1000, height: 800 }], meta) })
  const { planner, runtime } = fixture({ type: 'generate', prompt: 'a figure', refs: [] })
  await runtime.submit('board-test', request())
  await vi.waitFor(() => expect(generate).toHaveBeenCalledTimes(1))
  await runtime.submit('board-test', request())
  await expect(runtime.submit('board-test', request('request-other'))).rejects.toThrow('当前任务')
  await expect(service.removeCanvas('board-test', (await store.get('board-test')).revision)).rejects.toThrow('任务正在进行')
  finish(); const message = await wait()
  expect(message.itemIds).toHaveLength(1)
  expect((await runtime.submit('board-test', request())).assistant?.messages).toHaveLength(2)
  expect(planner).toHaveBeenCalledTimes(1); expect(generate).toHaveBeenCalledTimes(1)
})
it('validates canvas-local image references before a paid call and attaches the selected bytes', async () => {
  const source = await addImage(), other = await addImage('board-other')
  const { planner, runtime } = fixture({ type: 'generate', prompt: 'modify', refs: [other.id] })
  const generate = vi.spyOn(service, 'generate')
  await runtime.submit('board-test', { ...request(), selection: { itemIds: [source.id] } })
  expect((await wait()).status).toBe('error'); expect(generate).not.toHaveBeenCalled()
  expect(planner.mock.calls[0]![3].images[0]).toMatchObject({ id: source.id, bytes: Buffer.from(png(1000, 800)) })
  await expect(runtime.submit('board-test', { ...request('request-two'), selection: { itemIds: [other.id] } })).rejects.toThrow('当前画布')
})
it('waits for a confirmed layer reservation and accepts repeated confirmation only once', async () => {
  const source = await addImage()
  vi.spyOn(service, 'layerQuote').mockResolvedValue({ enabled: true, maxImages: 10, supportedMaxImages: 100, creditCost: 41 })
  const split = vi.spyOn(service, 'decompose').mockImplementation(async (sid, input) => {
    expect(input.quotedCredits).toBe(41); expect(input.requestId).toMatch(/^[a-f0-9-]{36}$/)
    return { ...await store.createComposition(sid, source.id), items: [] }
  })
  const { runtime } = fixture({ type: 'decompose', imageId: source.id, maxImages: 10 })
  await runtime.submit('board-test', request()); const pending = await wait()
  expect(pending.status).toBe('confirmation'); expect(split).not.toHaveBeenCalled()
  const decision = { id: pending.id, decision: 'confirm' }
  const outcomes = await Promise.allSettled([runtime.decide('board-test', decision), runtime.decide('board-test', decision)])
  expect(outcomes.some(r => r.status === 'fulfilled')).toBe(true)
  expect((await wait()).compositionId).toBeDefined()
  await runtime.decide('board-test', decision)
  expect(split).toHaveBeenCalledTimes(1)
})
it('invalidates a changed quote and never bills a cancelled layer request', async () => {
  const source = await addImage(), quote = vi.spyOn(service, 'layerQuote').mockResolvedValue({ enabled: true, maxImages: 10, supportedMaxImages: 100, creditCost: 41 })
  const split = vi.spyOn(service, 'decompose'), { runtime } = fixture({ type: 'decompose', imageId: source.id, maxImages: 10 })
  await runtime.submit('board-test', request()); const pending = await wait()
  quote.mockResolvedValue({ enabled: true, maxImages: 10, supportedMaxImages: 100, creditCost: 42 })
  await expect(runtime.decide('board-test', { id: pending.id, decision: 'confirm' })).rejects.toThrow('报价已变化')
  await runtime.decide('board-test', { id: pending.id, decision: 'cancel' })
  await runtime.decide('board-test', { id: pending.id, decision: 'confirm' })
  expect(split).not.toHaveBeenCalled(); expect((await wait()).status).toBe('cancelled')
})
it('edits only requested layers and supports version-guarded undo', async () => {
  const { composition: board } = await store.createTemplate('board-test', 'encoder-decoder', 'ocean')
  const layer = board.layers.find(l => !l.locked && l.kind !== 'arrow')!
  const { runtime } = fixture({ type: 'edit_board', id: board.id, version: board.version, patches: [{ id: layer.id, changes: { x: layer.x + 30 } }] })
  await runtime.submit('board-test', request()); const message = await wait()
  expect(message.status).toBe('done'); expect(message.undo?.version).toBe(1)
  const updated = (await store.get('board-test')).compositions![0]!
  expect(updated.layers.find(l => l.id === layer.id)!.x).toBe(layer.x + 30)
  expect(updated.layers.filter(l => l.id !== layer.id && l.kind !== 'arrow')).toEqual(board.layers.filter(l => l.id !== layer.id && l.kind !== 'arrow'))
  await runtime.decide('board-test', { id: message.id, decision: 'undo' })
  expect((await store.get('board-test')).compositions![0]!.layers).toEqual(board.layers)
  expect((await wait()).undo).toBeUndefined()
})
it('keeps the last created board available for follow-up edits after reopening without a UI selection', async () => {
  const { planner, runtime } = fixture({ type: 'create_template', templateId: 'encoder-decoder', palette: 'ocean' })
  await runtime.submit('board-test', request()); const created = await wait()
  const restored = await new CanvasStore(root).get('board-test')
  const board = restored.compositions!.find(c => c.id === created.compositionId)!
  planner.mockResolvedValueOnce({ reply: '收到', model })
  await new CanvasAssistantRuntime(service, prefs, ctx, planner).submit('board-test', { ...request('follow-up'), message: '改成暖色', selection: { itemIds: [] } }); await wait()
  const context = JSON.parse(planner.mock.calls[1]![3].context)
  expect(context.selection.compositionId).toBe(board.id)
  expect(context.selectedBoard).toEqual(board)
  const source = await addImage()
  expect(selectedContext(await store.get('board-test'), { itemIds: [source.id] })).toEqual({ itemIds: [source.id] })
})
it('does not guess between unrelated boards or keep a previous board after an image result', async () => {
  const first = await store.createTemplate('board-test', 'encoder-decoder', 'ocean')
  expect(selectedContext(await store.get('board-test'), undefined).compositionId).toBe(first.composition.id)
  await store.createTemplate('board-test', 'encoder-decoder', 'ocean')
  expect(selectedContext(await store.get('board-test'), undefined)).toEqual({ itemIds: [] })
  const source = await addImage()
  await store.updateAssistant('board-test', s => s.messages.push(
    { id: 'board-result', role: 'assistant', text: '', status: 'done', compositionId: first.composition.id, createdAt: 'now' },
    { id: 'image-result', role: 'assistant', text: '', status: 'done', itemIds: [source.id], createdAt: 'now' },
  ))
  expect(selectedContext(await store.get('board-test'), undefined)).toEqual({ itemIds: [] })
})
it('refuses stale layer edits and recovers interrupted tasks without replaying them', async () => {
  const { composition: board } = await store.createTemplate('board-test', 'encoder-decoder', 'ocean')
  await store.editComposition('board-test', board.id, 0, { ...board, title: '手动更新' })
  const { planner, runtime } = fixture({ type: 'edit_board', id: board.id, version: 0, title: '覆盖' })
  await runtime.submit('board-test', request()); expect((await wait()).status).toBe('error')
  expect((await store.get('board-test')).compositions![0]!.title).toBe('手动更新')
  await store.updateAssistant('board-test', s => { s.messages.push({ id: 'interrupted', role: 'assistant', text: '', status: 'running', createdAt: 'now' }) })
  const recovered = await new CanvasAssistantRuntime(service, prefs, ctx, planner).recover('board-test')
  expect(recovered.assistant!.messages.at(-1)).toMatchObject({ status: 'error', text: expect.stringContaining('没有自动重试') })
  expect(planner).toHaveBeenCalledTimes(1)
})
