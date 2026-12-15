// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Controller, POLL_MS } from '../src/client/controller.js'
import { walletEvent } from '../src/account/wallet-links.js'
import type { Fetcher } from '../src/client/controller.js'
import type { Canvas } from '../src/shared/types.js'

const canvas = (revision: number, ids: string[] = []): Canvas => ({ sessionId: 's', revision, createdAt: '', updatedAt: '', items: ids.map((id, i) => ({ id, title: id, prompt: 'p', width: 10, height: 10, x: i * 90, y: 0, refs: [], externalRefs: 0, size: '2K', createdAt: '' })) })
const port = { describe: vi.fn(), set: vi.fn(async () => {}), unset: vi.fn(async () => {}) }
const catalog = { version: '0', configured: true, keyRef: 'AI4SCHOLAR_API_KEY', model: 'm', defaultSize: '2K', watermark: true, canvases: [] }
afterEach(() => { vi.useRealTimers() })
describe('canvas model', () => {
  it('refreshes credits only for newly generated items, never when reopening or importing', async () => {
    let current = canvas(1, ['a'])
    const fetcher = vi.fn(async () => ({ ok: true, value: current })) as unknown as Fetcher
    const controller = new Controller(() => port, fetcher), model = controller.canvas('s')
    const onNewImage = vi.fn()
    window.addEventListener(walletEvent('plotfig'), onNewImage)
    try {
      await model.refresh()
      current = canvas(2, ['a', 'import'])
      Object.assign(current.items[1]!, { imported: true })
      await model.refresh()
      expect(onNewImage).not.toHaveBeenCalled()
      current = canvas(3, ['a', 'import', 'b', 'c'])
      await model.refresh()
      await model.refresh()
      expect(onNewImage).toHaveBeenCalledOnce()
    } finally {
      window.removeEventListener(walletEvent('plotfig'), onNewImage)
      controller.dispose()
    }
  })

  it('polls only while held and ignores older revisions', async () => {
    vi.useFakeTimers()
    let revision = 2
    const fetcher = vi.fn(async (path: string) => path.includes('/canvas') ? { ok: true, value: canvas(revision, revision > 2 ? ['a', 'b'] : ['a']) } : { ok: true, value: catalog }) as unknown as Fetcher
    const c = new Controller(() => port, fetcher), model = c.canvas('s')
    const release = model.hold(); await vi.advanceTimersByTimeAsync(0)
    expect(model.getSnapshot().canvas?.revision).toBe(2)
    revision = 3; await vi.advanceTimersByTimeAsync(POLL_MS)
    expect(model.getSnapshot().canvas?.items).toHaveLength(2)
    revision = 1; await vi.advanceTimersByTimeAsync(POLL_MS)
    expect(model.getSnapshot().canvas?.revision).toBe(3)
    release(); const count = (fetcher as unknown as { mock: { calls: unknown[] } }).mock.calls.length
    await vi.advanceTimersByTimeAsync(POLL_MS * 3)
    expect((fetcher as unknown as { mock: { calls: unknown[] } }).mock.calls.length).toBe(count)
    c.dispose()
  })
  it('stops waiting on cancel and drops the late reply', async () => {
    let resolve!: (v: unknown) => void
    const fetcher = vi.fn(async (path: string) => path.includes('/generate') ? new Promise(r => { resolve = r }) : { ok: true, value: canvas(1) }) as unknown as Fetcher
    const model = new Controller(() => port, fetcher).canvas('s')
    await model.refresh()
    const pending = model.generate({ prompt: '猫' })
    expect(model.getSnapshot().pending).toHaveLength(1)
    model.cancel(); resolve({ ok: true, value: { canvas: canvas(5, ['late']), created: ['late'] } }); await pending
    expect(model.getSnapshot().pending).toHaveLength(0); expect(model.getSnapshot().canvas?.revision).toBe(1); expect(model.getSnapshot().message).toContain('计费')
  })
  it('shows generations started by the conversation and does not duplicate its own', async () => {
    let pending = [{ key: 'h1', prompt: '对话里的图', startedAt: '' }], current = canvas(1)
    let finish!: (v: unknown) => void
    const fetcher = vi.fn(async (path: string) => path.includes('/generate') ? new Promise(r => { finish = r }) : { ok: true, value: { ...current, pending } }) as unknown as Fetcher
    const model = new Controller(() => port, fetcher).canvas('s')
    await model.refresh()
    expect(model.getSnapshot().pending.map(p => p.prompt)).toEqual(['对话里的图'])
    const mine = model.generate({ prompt: '画布里的图' })
    pending = [...pending, { key: 'h2', prompt: '画布里的图', startedAt: '' }]; await model.refresh()
    expect(model.getSnapshot().pending.map(p => p.prompt)).toEqual(['画布里的图', '对话里的图'])
    pending = []; current = canvas(2, ['a']); finish({ ok: true, value: { canvas: current, created: ['a'] } }); await mine; await model.refresh()
    expect(model.getSnapshot().pending).toEqual([]); expect(model.getSnapshot().canvas?.items).toHaveLength(1)
  })
  it('shows layer recovery progress and clears it after the result is imported', async () => {
    const id = '11111111-1111-4111-8111-111111111111', sourceId = 'aaaaaaaaaaaa'
    const failed: Canvas = { ...canvas(1, [sourceId]), layerTasks: [{ id, sourceId, startedAt: '2026-11-25T00:00:00.000Z', fingerprint: 'fingerprint', error: 'The operation was aborted due to timeout' }] }
    let phase: 'failed' | 'running' | 'done' = 'failed'
    const calls: string[] = []
    const fetcher = vi.fn(async (path: string) => {
      calls.push(path)
      if (!path.includes('/canvas')) return { ok: true, value: catalog }
      if (path.includes('resumeLayer=')) {
        phase = 'running'
        return { ok: true, value: { ...failed, pending: [{ key: id, prompt: '取回分层结果', size: 'auto', parentId: sourceId, startedAt: failed.layerTasks![0]!.startedAt }] } }
      }
      if (phase === 'done') return { ok: true, value: { ...failed, revision: 2, layerTasks: [], pending: [] } }
      return { ok: true, value: { ...failed, pending: [] } }
    }) as unknown as Fetcher
    const model = new Controller(() => port, fetcher).canvas('s')
    await model.refresh()
    await model.refresh(id)
    expect(model.getSnapshot().pending).toEqual([expect.objectContaining({ key: id, prompt: '取回分层结果' })])
    expect(model.getSnapshot().message).toContain('正在取回')
    expect(calls.some(path => path.includes(`resumeLayer=${id}`))).toBe(true)
    phase = 'done'
    await model.refresh()
    expect(model.getSnapshot().pending).toEqual([])
    expect(model.getSnapshot().canvas?.layerTasks).toEqual([])
    expect(model.getSnapshot().message).toContain('已取回')
  })
  it('queues a layer recovery click behind an in-flight canvas poll', async () => {
    const id = '22222222-2222-4222-8222-222222222222', sourceId = 'aaaaaaaaaaaa'
    const failed: Canvas = { ...canvas(1, [sourceId]), layerTasks: [{ id, sourceId, startedAt: '2026-11-25T00:00:00.000Z', fingerprint: 'fingerprint', error: 'timeout' }] }
    let release!: (value: unknown) => void
    let blockNext = false
    const calls: string[] = []
    const fetcher = vi.fn(async (path: string) => {
      calls.push(path)
      if (!path.includes('/canvas')) return { ok: true, value: catalog }
      if (blockNext) { blockNext = false; return new Promise(resolve => { release = resolve }) }
      return { ok: true, value: { ...failed, pending: path.includes('resumeLayer=') ? [{ key: id, prompt: '取回分层结果', size: 'auto', parentId: sourceId, startedAt: failed.layerTasks![0]!.startedAt }] : [] } }
    }) as unknown as Fetcher
    const model = new Controller(() => port, fetcher).canvas('s')
    await model.refresh()
    blockNext = true
    const poll = model.refresh()
    await vi.waitFor(() => expect(calls.filter(path => path.includes('/canvas'))).toHaveLength(2))
    await model.refresh(id)
    expect(model.getSnapshot().pending).toEqual([expect.objectContaining({ key: id })])
    release({ ok: true, value: { ...failed, pending: [] } })
    await poll
    await vi.waitFor(() => expect(calls.some(path => path.includes(`resumeLayer=${id}`))).toBe(true))
    await vi.waitFor(() => expect(model.getSnapshot().pending).toEqual([expect.objectContaining({ key: id })]))
  })
  it('applies layout optimistically and keeps it over a stale poll', async () => {
    let finish!: (v: unknown) => void
    const fetcher = vi.fn(async (_path: string, _signal: AbortSignal, _body?: unknown, method?: string) => method === 'PATCH' ? new Promise(r => { finish = r }) : { ok: true, value: canvas(1, ['a']) }) as unknown as Fetcher
    const model = new Controller(() => port, fetcher).canvas('s')
    await model.refresh()
    const moving = model.move([{ id: 'a', x: 500, y: 40 }])
    expect(model.getSnapshot().canvas?.items[0]).toMatchObject({ x: 500, y: 40 })
    await model.refresh(); expect(model.getSnapshot().canvas?.items[0]).toMatchObject({ x: 500 })
    const saved = canvas(2, ['a']); saved.items[0]!.x = 500; saved.items[0]!.y = 40
    finish({ ok: true, value: saved }); await moving
    expect(model.getSnapshot().canvas?.revision).toBe(2)
  })
  it('saves and removes only the shared AI4Scholar key, even with stale catalog metadata', async () => {
    const legacy = { ...catalog, keyRef: 'OTHER_DRAWING_API_KEY' }
    const fetcher = vi.fn(async () => ({ ok: true, value: legacy })) as unknown as Fetcher
    const c = new Controller(() => port, fetcher)
    await c.attach()
    expect(await c.saveKey('legacy-provider-token')).toBe(false)
    expect(port.set).not.toHaveBeenCalled()
    expect(await c.saveKey(' sk-user-fixture ')).toBe(true)
    await c.removeKey()
    expect(port.set.mock.calls).toEqual([['AI4SCHOLAR_API_KEY', 'sk-user-fixture']])
    expect(port.unset.mock.calls).toEqual([['AI4SCHOLAR_API_KEY']])
    c.dispose()
  })
})
