// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CanvasModel, Controller, POLL_MS } from '../src/client/controller.js'
import type { Catalog, Fetcher, Method } from '../src/client/controller.js'
import { entryOf, ROUTE } from '../src/shared/types.js'
import type { Canvas, PendingGeneration } from '../src/shared/types.js'

const id = '11111111-1111-4111-8111-111111111111', otherId = '22222222-2222-4222-8222-222222222222', sourceId = 'aaaaaaaaaaaa'
const startedAt = '2026-11-25T00:00:00.000Z'
const failed = (revision = 1, ids = [id]): Canvas => ({
  sessionId: 's', revision, createdAt: startedAt, updatedAt: startedAt,
  items: [{ id: sourceId, title: 'source', prompt: 'source', width: 10, height: 10, x: 0, y: 0, refs: [], externalRefs: 0, size: '2K', createdAt: startedAt }],
  layerTasks: ids.map(id => ({ id, sourceId, startedAt, fingerprint: id, error: 'timeout' })),
})
const active = (key = id): PendingGeneration => ({ key, prompt: '取回分层结果', size: 'auto', parentId: sourceId, startedAt })
type Snapshot = Canvas & { pending: PendingGeneration[] }
type Reply = { ok: true; value: unknown } | { ok: false; error: string }
const ok = (value: unknown): Reply => ({ ok: true, value })
const deferred = <T,>() => {
  let resolve!: (value: T) => void, reject!: (reason: unknown) => void
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no })
  return { promise, resolve, reject }
}
const disposables: Array<{ dispose(): void }> = []
beforeEach(() => { vi.useFakeTimers() })
afterEach(() => { for (const model of disposables.splice(0)) model.dispose(); vi.useRealTimers() })
const flush = () => vi.advanceTimersByTimeAsync(0)
function setup(initial: Snapshot = { ...failed(), pending: [] }) {
  let snapshot = initial
  const fetcher = vi.fn(async (_path: string, _signal: AbortSignal, _body?: unknown, _method?: Method): Promise<Reply> => ok(snapshot))
  const onChange = vi.fn(), model = new CanvasModel('s', fetcher as Fetcher, onChange)
  disposables.push(model)
  return { model, fetcher, onChange, setSnapshot: (value: Snapshot) => { snapshot = value } }
}

describe('layer recovery request lifecycle', () => {
  it.each(['reply', 'network'] as const)('unlocks failed %s attempts for an explicit retry without duplicate requests', async kind => {
    const { model, fetcher, onChange, setSnapshot } = setup()
    await model.refresh(); onChange.mockClear()
    const reply = deferred<Reply>()
    fetcher.mockImplementationOnce(() => reply.promise)
    const recovering = model.refresh(id)
    await model.refresh(id); await model.dismissLayerTask(id)
    expect(fetcher).toHaveBeenCalledTimes(2)
    expect(model.getSnapshot().pending.map(p => p.key)).toEqual([id])
    if (kind === 'reply') reply.resolve({ ok: false, error: 'recovery failed' }); else reply.reject(new Error('recovery failed'))
    await recovering
    expect(model.getSnapshot().pending).toEqual([])
    expect(model.getSnapshot().error).toBe('recovery failed')
    expect(model.getSnapshot().message).toBeUndefined()
    expect(onChange).toHaveBeenCalledTimes(1)
    await flush(); expect(fetcher).toHaveBeenCalledTimes(2)
    setSnapshot({ ...failed(), pending: [active()] })
    await model.refresh(id)
    expect(model.getSnapshot().error).toBeUndefined()
    expect(model.getSnapshot().pending.map(p => p.key)).toEqual([id])
    await model.refresh(id); await model.dismissLayerTask(id)
    expect(fetcher).toHaveBeenCalledTimes(3)
  })

  it('uses fresh host pending even when the saved task error and timestamp did not change', async () => {
    const { model, setSnapshot, onChange, fetcher } = setup()
    await model.refresh()
    setSnapshot({ ...failed(), pending: [active()] }); await model.refresh(id)
    onChange.mockClear()
    setSnapshot({ ...failed(), pending: [] }); await model.refresh()
    expect(model.getSnapshot().pending).toEqual([])
    expect(model.getSnapshot().message).toBeUndefined()
    expect(onChange).toHaveBeenCalledTimes(1)
    await model.refresh(); expect(onChange).toHaveBeenCalledTimes(1)
    setSnapshot({ ...failed(), pending: [active()] }); await model.refresh(id)
    expect(fetcher.mock.calls.filter(([path]) => path.includes('resumeLayer='))).toHaveLength(2)
  })

  it('clears local recovery when the host is idle even without a saved task error', async () => {
    const snapshot = { ...failed(), pending: [] }
    delete snapshot.layerTasks![0]!.error
    const { model, setSnapshot } = setup(snapshot)
    await model.refresh()
    setSnapshot({ ...snapshot, pending: [active()] }); await model.refresh(id)
    setSnapshot(snapshot); await model.refresh()
    expect(model.getSnapshot().pending).toEqual([])
    expect(model.getSnapshot().message).toBeUndefined()
  })

  it('locks removal and recovery together, then unlocks a failed removal for retry', async () => {
    const { model, fetcher, onChange, setSnapshot } = setup()
    await model.refresh(); onChange.mockClear()
    const reply = deferred<Reply>()
    fetcher.mockImplementationOnce(() => reply.promise)
    const removing = model.dismissLayerTask(id)
    expect(model.getSnapshot().dismissingLayerTasks).toEqual([id])
    await model.dismissLayerTask(id); await model.refresh(id)
    expect(fetcher).toHaveBeenCalledTimes(2)
    expect(model.getSnapshot().pending).toEqual([])
    reply.resolve({ ok: false, error: 'remove failed' }); await removing
    expect(model.getSnapshot().dismissingLayerTasks).toEqual([])
    expect(model.getSnapshot().error).toBe('remove failed')
    setSnapshot({ ...failed(2, []), pending: [] })
    await model.dismissLayerTask(id)
    expect(model.getSnapshot().dismissingLayerTasks).toEqual([])
    expect(model.getSnapshot().error).toBeUndefined()
    expect(model.getSnapshot().canvas?.layerTasks).toEqual([])
    expect(onChange).toHaveBeenCalledTimes(1)
    await model.dismissLayerTask(id); await model.refresh(id)
    expect(fetcher).toHaveBeenCalledTimes(3)
  })

  it('also releases the removal lock when transport throws', async () => {
    const { model, fetcher } = setup()
    await model.refresh()
    fetcher.mockRejectedValueOnce(new Error('offline'))
    await model.dismissLayerTask(id)
    expect(model.getSnapshot().dismissingLayerTasks).toEqual([])
    await model.refresh(id)
    expect(fetcher.mock.calls.at(-1)![0]).toContain(`resumeLayer=${id}`)
  })

  it('does not treat a host task with an old error as stopped', async () => {
    const { model, fetcher, setSnapshot } = setup({ ...failed(), pending: [active()] })
    await model.refresh()
    await model.refresh(id); await model.dismissLayerTask(id); model.cancel()
    expect(fetcher).toHaveBeenCalledTimes(1)
    expect(model.getSnapshot().pending.map(p => p.key)).toEqual([id])
    setSnapshot({ ...failed(), pending: [] }); await model.refresh()
    await model.dismissLayerTask(id)
    expect(fetcher.mock.calls.at(-1)![2]).toEqual({ dismissLayerTask: id })
  })

  it('queues distinct recovery clicks without duplicates or losing the earlier queued id', async () => {
    const initial = { ...failed(1, [id, otherId]), pending: [] }
    const { model, fetcher } = setup(initial)
    await model.refresh()
    const heldPoll = deferred<Reply>(), pending: PendingGeneration[] = []
    fetcher.mockImplementation(async path => {
      const taskId = new URL(path, 'https://local.invalid').searchParams.get('resumeLayer')
      if (taskId) { pending.push(active(taskId)); return ok({ ...initial, pending: [...pending] }) }
      return heldPoll.promise
    })
    const polling = model.refresh()
    await model.refresh(id); await model.refresh(id); await model.refresh(otherId)
    await model.dismissLayerTask(id)
    expect(fetcher).toHaveBeenCalledTimes(2)
    expect(model.getSnapshot().pending.map(p => p.key)).toEqual([id, otherId])
    heldPoll.resolve(ok(initial)); await polling; await flush()
    expect(fetcher.mock.calls.filter(([path]) => path.includes('resumeLayer=')).map(([path]) => new URL(path, 'https://local.invalid').searchParams.get('resumeLayer'))).toEqual([id, otherId])
    expect(model.getSnapshot().pending.map(p => p.key)).toEqual([id, otherId])
  })

  it.each(['running', 'imported'] as const)('does not dispatch a queued retry when the preceding poll reports it %s', async phase => {
    const { model, fetcher } = setup()
    await model.refresh()
    const reply = deferred<Reply>(); fetcher.mockImplementationOnce(() => reply.promise)
    const polling = model.refresh()
    await model.refresh(id)
    reply.resolve(ok({ ...failed(2, phase === 'imported' ? [] : [id]), pending: phase === 'running' ? [active()] : [] }))
    await polling; await flush()
    expect(fetcher.mock.calls.filter(([path]) => path.includes('resumeLayer='))).toHaveLength(0)
    expect(model.getSnapshot().pending.map(p => p.key)).toEqual(phase === 'running' ? [id] : [])
  })

  it('does not hide another host recovery that has the same prompt as a queued local one', async () => {
    const initial = { ...failed(1, [id, otherId]), pending: [] }
    const { model, fetcher } = setup(initial)
    await model.refresh()
    const poll = deferred<Reply>(), resume = deferred<Reply>()
    fetcher.mockImplementationOnce(() => poll.promise).mockImplementationOnce(() => resume.promise)
    const polling = model.refresh()
    await model.refresh(id)
    poll.resolve(ok({ ...initial, pending: [active(otherId)] })); await polling
    expect(model.getSnapshot().pending.map(p => p.key)).toEqual([id, otherId])
    resume.resolve(ok({ ...initial, pending: [active(id), active(otherId)] })); await flush()
    expect(model.getSnapshot().pending.map(p => p.key)).toEqual([id, otherId])
  })

  it('does not roll pending backwards from older revisions, but accepts activity at equal revisions', async () => {
    const { model, fetcher, setSnapshot, onChange } = setup({ ...failed(3), pending: [] })
    await model.refresh()
    setSnapshot({ ...failed(3), pending: [active()] }); await model.refresh(id)
    onChange.mockClear()
    setSnapshot({ ...failed(2), pending: [] }); await model.refresh()
    expect(model.getSnapshot().pending.map(p => p.key)).toEqual([id])
    expect(onChange).not.toHaveBeenCalled()
    setSnapshot({ ...failed(3), pending: [] }); await model.refresh()
    expect(model.getSnapshot().pending).toEqual([])
    expect(onChange).toHaveBeenCalledTimes(1)
    setSnapshot({ ...failed(4, []), pending: [] }); await model.refresh()
    onChange.mockClear()
    setSnapshot({ ...failed(3), pending: [active()] }); await model.refresh()
    expect(model.getSnapshot().pending).toEqual([])
    expect(model.getSnapshot().canvas?.revision).toBe(4)
    expect(onChange).not.toHaveBeenCalled()
    await model.refresh(id)
    expect(fetcher.mock.calls.filter(([path]) => path.includes('resumeLayer='))).toHaveLength(1)
  })

  it('accepts pending during optimistic layout writes without overwriting the layout', async () => {
    const { model, setSnapshot, fetcher } = setup()
    await model.refresh()
    setSnapshot({ ...failed(), pending: [active()] }); await model.refresh(id)
    const write = deferred<Reply>(); fetcher.mockImplementationOnce(() => write.promise)
    const moving = model.move([{ id: sourceId, x: 500, y: 40 }])
    setSnapshot({ ...failed(), pending: [] }); await model.refresh()
    expect(model.getSnapshot().pending).toEqual([])
    expect(model.getSnapshot().canvas?.items[0]).toMatchObject({ x: 500, y: 40 })
    const saved = failed(2); saved.items[0]!.x = 500; saved.items[0]!.y = 40
    write.resolve(ok(saved)); await moving
    expect(model.getSnapshot().canvas?.revision).toBe(2)
  })

  it('cancel stops image waits without dropping a dispatched recovery or allowing its removal', async () => {
    const { model, fetcher } = setup()
    await model.refresh()
    const resume = deferred<Reply>(), generate = deferred<Reply>()
    fetcher.mockImplementationOnce(() => resume.promise).mockImplementationOnce(() => generate.promise)
    const recovering = model.refresh(id), generating = model.generate({ prompt: 'image' })
    model.cancel()
    expect(model.getSnapshot().pending.map(p => p.key)).toEqual([id])
    expect(fetcher.mock.calls[1]![1].aborted).toBe(false)
    expect(fetcher.mock.calls[2]![1].aborted).toBe(true)
    await model.dismissLayerTask(id); await model.refresh(id)
    expect(fetcher).toHaveBeenCalledTimes(3)
    resume.resolve(ok({ ...failed(), pending: [active()] })); await recovering
    generate.resolve(ok({ canvas: failed(2), created: [] })); await generating
    model.cancel()
    expect(model.getSnapshot().pending.map(p => p.key)).toEqual([id])
    expect(model.getSnapshot().message).toContain('计费')
  })
})

describe('recovery abort and visibility boundaries', () => {
  it('cleans an aborted resume immediately and isolates an old finally from a reopened view', async () => {
    const { model, fetcher } = setup()
    const release = model.hold(); await flush()
    const old = deferred<Reply>(); fetcher.mockImplementationOnce(() => old.promise)
    const oldAttempt = model.refresh(id), oldSignal = fetcher.mock.calls.at(-1)![1]
    release()
    expect(oldSignal.aborted).toBe(true)
    expect(model.getSnapshot().pending).toEqual([])
    expect(model.getSnapshot().message).toBeUndefined()
    const releaseAgain = model.hold(); await flush()
    const next = deferred<Reply>(); fetcher.mockImplementationOnce(() => next.promise)
    const nextAttempt = model.refresh(id)
    old.resolve(ok({ ...failed(10, []), pending: [] })); await oldAttempt
    expect(model.getSnapshot().canvas?.revision).toBe(1)
    expect(model.getSnapshot().pending.map(p => p.key)).toEqual([id])
    await model.refresh(id); await model.dismissLayerTask(id)
    expect(fetcher.mock.calls.filter(([path]) => path.includes('resumeLayer='))).toHaveLength(2)
    next.resolve(ok({ ...failed(), pending: [active()] })); await nextAttempt
    releaseAgain()
    expect(model.getSnapshot().pending.map(p => p.key)).toEqual([id])
  })

  it('preserves known host activity after a poll abort and clears it on reopening with fresh idle pending', async () => {
    const { model, fetcher, setSnapshot } = setup()
    const release = model.hold(); await flush()
    setSnapshot({ ...failed(), pending: [active()] }); await model.refresh(id)
    const poll = deferred<Reply>(); fetcher.mockImplementationOnce(() => poll.promise)
    const polling = model.refresh(); release()
    expect(model.getSnapshot().pending.map(p => p.key)).toEqual([id])
    poll.reject(new DOMException('aborted', 'AbortError')); await polling
    expect(model.getSnapshot().error).toBeUndefined()
    setSnapshot({ ...failed(), pending: [] })
    const releaseAgain = model.hold(); await flush()
    expect(model.getSnapshot().pending).toEqual([])
    setSnapshot({ ...failed(), pending: [active()] }); await model.refresh(id)
    expect(fetcher.mock.calls.filter(([path]) => path.includes('resumeLayer='))).toHaveLength(2)
    releaseAgain()
  })

  it('clears failed poll recovery bookkeeping but keeps the host busy until fresh pending says otherwise', async () => {
    const { model, fetcher, setSnapshot } = setup()
    await model.refresh()
    setSnapshot({ ...failed(), pending: [active()] }); await model.refresh(id)
    fetcher.mockRejectedValueOnce(new Error('offline')); await model.refresh()
    expect(model.getSnapshot().pending.map(p => p.key)).toEqual([id])
    await model.dismissLayerTask(id)
    expect(fetcher).toHaveBeenCalledTimes(3)
    setSnapshot({ ...failed(), pending: [] }); await model.refresh()
    expect(model.getSnapshot().pending).toEqual([])
    await model.refresh(id)
    expect(fetcher.mock.calls.filter(([path]) => path.includes('resumeLayer='))).toHaveLength(2)
  })

  it('does not dispatch queued retries after the last hold is released, including duplicate release', async () => {
    const { model, fetcher } = setup()
    const first = model.hold(), second = model.hold(); await flush()
    const poll = deferred<Reply>(); fetcher.mockImplementationOnce(() => poll.promise)
    const polling = model.refresh(), signal = fetcher.mock.calls.at(-1)![1]
    await model.refresh(id)
    first(); first()
    expect(signal.aborted).toBe(false)
    expect(model.getSnapshot().pending.map(p => p.key)).toEqual([id])
    second()
    expect(signal.aborted).toBe(true)
    expect(model.getSnapshot().pending).toEqual([])
    poll.resolve(ok({ ...failed(), pending: [] })); await polling
    await vi.advanceTimersByTimeAsync(POLL_MS * 2)
    expect(fetcher.mock.calls.filter(([path]) => path.includes('resumeLayer='))).toHaveLength(0)
    const release = model.hold(); await flush()
    await model.refresh(id)
    expect(fetcher.mock.calls.filter(([path]) => path.includes('resumeLayer='))).toHaveLength(1)
    release()
  })

  it('does not dispatch queued recovery after disposal', async () => {
    const { model, fetcher, onChange } = setup()
    await model.refresh(); onChange.mockClear()
    const poll = deferred<Reply>(); fetcher.mockImplementationOnce(() => poll.promise)
    const polling = model.refresh()
    await model.refresh(id)
    model.dispose()
    expect(model.getSnapshot().pending).toEqual([])
    poll.resolve(ok({ ...failed(), pending: [] })); await polling
    expect(fetcher).toHaveBeenCalledTimes(2)
    expect(onChange).not.toHaveBeenCalled()
    await model.refresh(id); await model.dismissLayerTask(id)
    expect(fetcher).toHaveBeenCalledTimes(2)
  })
})

describe('catalog synchronization', () => {
  it('notifies once per revision or host activity change, not once per normal poll', async () => {
    const { model, setSnapshot, onChange } = setup()
    await model.refresh(); expect(onChange).toHaveBeenCalledTimes(1)
    await model.refresh(); await model.refresh(); expect(onChange).toHaveBeenCalledTimes(1)
    setSnapshot({ ...failed(), pending: [active()] }); await model.refresh()
    expect(onChange).toHaveBeenCalledTimes(2)
    setSnapshot({ ...failed(), pending: [{ ...active() }] }); await model.refresh()
    expect(onChange).toHaveBeenCalledTimes(2)
    setSnapshot({ ...failed(2), pending: [] }); await model.refresh()
    expect(onChange).toHaveBeenCalledTimes(3)
    await model.refresh(); expect(onChange).toHaveBeenCalledTimes(3)
  })

  it.each(['success', 'failure'] as const)('refreshes catalog active/revision/layer flags on recovery %s without loading flashes', async outcome => {
    let snapshot: Snapshot = { ...failed(), pending: [] }
    const catalog = (): Catalog => ({ version: '0', configured: true, keyRef: 'AI4SCHOLAR_API_KEY', model: 'm', defaultSize: '2K', watermark: true, canvases: [entryOf(snapshot)], active: snapshot.pending.length ? { s: snapshot.pending } : {} })
    const fetcher = vi.fn(async (path: string): Promise<Reply> => {
      if (path === ROUTE) return ok(catalog())
      if (path.includes('resumeLayer=')) snapshot = { ...snapshot, pending: [active()] }
      return ok(snapshot)
    })
    const controller = new Controller(() => { throw new Error('credentials must not be used') }, fetcher as Fetcher)
    disposables.push(controller)
    await controller.attach()
    const loading: boolean[] = [], changed = vi.fn()
    controller.subscribe(() => loading.push(controller.getSnapshot().loading)); controller.subscribeActive(changed)
    const model = controller.canvas('s')
    await model.refresh(); await flush(); fetcher.mockClear()
    await model.refresh(id); await flush()
    expect(controller.getSnapshot().catalog?.active).toEqual({ s: [active()] })
    expect(controller.getActive()).toEqual({ s: [active()] })
    await model.refresh(); await model.refresh(); await flush()
    expect(fetcher.mock.calls.filter(([path]) => path === ROUTE)).toHaveLength(1)
    snapshot = { ...failed(2, outcome === 'success' ? [] : [id]), pending: [] }
    await model.refresh(); await flush()
    expect(controller.getSnapshot().catalog?.active).toEqual({})
    expect(controller.getActive()).toEqual({})
    expect(controller.getSnapshot().catalog?.canvases[0]).toMatchObject({ revision: 2 })
    expect(controller.getSnapshot().catalog?.canvases[0]?.hasPendingLayers).toBe(outcome === 'success' ? undefined : true)
    expect(model.getSnapshot().pending).toEqual([])
    expect(loading).not.toContain(true)
    expect(changed).toHaveBeenCalledTimes(2)
    expect(fetcher.mock.calls.filter(([path]) => path === ROUTE)).toHaveLength(2)
    await model.refresh(); await flush()
    expect(fetcher.mock.calls.filter(([path]) => path === ROUTE)).toHaveLength(2)
  })

  it('refreshes catalog after successful removal and does not upgrade a selected deletion revision', async () => {
    let snapshot: Snapshot = { ...failed(4), pending: [] }
    const catalog = (): Catalog => ({ version: '0', configured: true, keyRef: 'AI4SCHOLAR_API_KEY', model: 'm', defaultSize: '2K', watermark: true, canvases: [entryOf(snapshot)], active: {} })
    const fetcher = vi.fn(async (path: string, _signal: AbortSignal, body?: unknown, method?: Method): Promise<Reply> => {
      if (path === ROUTE) return ok(catalog())
      if (method === 'DELETE') return { ok: false, error: 'revision conflict' }
      if (body) snapshot = { ...failed(5, []), pending: [] }
      return ok(snapshot)
    })
    const controller = new Controller(() => { throw new Error('credentials must not be used') }, fetcher as Fetcher)
    disposables.push(controller)
    await controller.attach()
    const selected = controller.getSnapshot().catalog!.canvases[0]!, model = controller.canvas('s')
    await model.refresh(); await flush(); fetcher.mockClear()
    await model.dismissLayerTask(id); await flush()
    expect(controller.getSnapshot().catalog?.canvases[0]?.revision).toBe(5)
    expect(controller.getSnapshot().catalog?.canvases[0]?.hasPendingLayers).toBeUndefined()
    expect(controller.getSnapshot().catalog?.active).toEqual({})
    expect(fetcher.mock.calls.filter(([path]) => path === ROUTE)).toHaveLength(1)
    const failures = await controller.removeCanvases([selected])
    expect(failures).toEqual([{ entry: selected, error: 'revision conflict' }])
    const deletion = fetcher.mock.calls.filter(([, , , method]) => method === 'DELETE')
    expect(deletion).toHaveLength(1)
    expect(new URL(deletion[0]![0], 'https://local.invalid').searchParams.get('revision')).toBe('4')
  })
})
