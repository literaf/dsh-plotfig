import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createHash } from 'node:crypto'
import { AI4ScholarClient } from '../src/ai4scholar.js'
import type { ImageResult } from '../src/ai4scholar.js'
import { CanvasStore } from '../src/store.js'
import { Seedream } from '../src/service.js'
import { Preferences } from '../src/preferences.js'
import { createHandlers } from '../src/routes.js'
import { alignLayers, layerBounds, parseCompositionEdit, parseDecompose } from '../src/shared/layers.js'
import type { CanvasLayer, Composition } from '../src/shared/types.js'
import { EditorModel } from '../src/client/editor-model.js'
import { png } from './fixtures.js'

let root: string
beforeEach(async () => { root = await mkdtemp(join(tmpdir(), 'seedream-layers-')) })
afterEach(async () => { vi.useRealTimers(); await rm(root, { recursive: true, force: true }) })
const meta = { title: '雨林', prompt: 'rainforest', refs: [], externalRefs: 0, size: '2K' }
const shape = (id: string, x = 0, y = 0): CanvasLayer => ({ id, name: id, kind: 'rect', x, y, width: 100, height: 80, rotation: 0, opacity: 1, hidden: false, locked: false, fill: '#112233', stroke: '#ffffff', strokeWidth: 0 })
const scene = (): Composition => ({ id: 'aaaaaaaaaaaa', title: '画板', sourceId: 'bbbbbbbbbbbb', x: 0, y: 0, width: 1000, height: 800, background: 'transparent', version: 0, layers: [shape('a'), shape('b', 200, 100)] })
const status = async () => ({ version: '0', configured: true, keyRef: 'AI4SCHOLAR_API_KEY', model: 'm', defaultSize: '2K', watermark: true })
const request = (name: string, body: unknown, method = 'POST', session = 's') => new Request(`http://local/api/seedream/${name}?session=${session}`, { method, body: JSON.stringify(body) })

function layerFetch(layers: object[], download: (url: URL) => Response, onSubmit?: (body: Record<string, unknown>) => void | Promise<void>) {
  return vi.fn<typeof fetch>(async (input, init) => {
    const url = new URL(String(input))
    if (url.origin === 'https://cdn.test') {
      expect(new Headers(init?.headers).has('Authorization')).toBe(false)
      return download(url)
    }
    expect(url.origin + url.pathname).toBe('https://ai4scholar.net/api/proxy/nano/layers')
    expect(new Headers(init?.headers).get('Authorization')).toBe('Bearer sk-user-fixture')
    if (init?.method === 'POST') {
      const body = JSON.parse(String(init.body))
      await onSubmit?.(body)
      return Response.json({ taskId: body.requestId })
    }
    return Response.json({ taskId: url.searchParams.get('taskId'), status: 'completed', result: { version: 1, layers } })
  })
}
const baseLayer = { id: 'base', name: '底图', url: 'https://cdn.test/base', zIndex: 0, x: 0, y: 0, width: 1000, height: 800 }

describe('decomposition contract and persistence', () => {
  it('restores layers by their bounding boxes, keeps immutable originals and survives reload', async () => {
    const bodies: Record<string, unknown>[] = []
    const fetch = layerFetch([
      baseLayer,
      { id: 'frog', name: '树蛙', url: 'https://cdn.test/frog', zIndex: 2, x: 320, y: 280, width: 160, height: 120 },
    ], url => new Response(url.pathname === '/base' ? png(1000, 800) : png(1600, 1200)), body => { bodies.push(body) })
    const store = new CanvasStore(root), api = new AI4ScholarClient({ apiKey: async () => 'sk-user-fixture', timeoutMs: 5000, userAgent: 'test', fetch }), service = new Seedream(api, store)
    const { items: [source] } = await store.add('s', [{ bytes: png(1000, 800), width: 1000, height: 800 }], meta)
    const input = parseDecompose({ image: `item:${source!.id}`, max_images: 12 }, false)
    await expect(service.decompose('s', input, new AbortController().signal)).rejects.toThrow('积分报价')
    expect(fetch).not.toHaveBeenCalled()
    const result = await service.decompose('s', { ...input, quotedCredits: 41 }, new AbortController().signal)
    expect(bodies).toHaveLength(1)
    expect(bodies[0]).toMatchObject({ image: expect.stringMatching(/^data:image\/png;base64,/), maxImages: 12, quotedCredits: 41, size: 'auto', watermark: false })
    expect(bodies[0]).not.toHaveProperty('background')
    expect(result.composition.layers[0]).toMatchObject({ locked: true, width: 1000, height: 800 })
    expect(result.composition.layers[1]).toMatchObject({ name: '树蛙', x: 320, y: 280, width: 160, height: 120 })
    expect(result.items[1]).toMatchObject({ width: 1600, height: 1200, role: 'layer', layerMetadata: { name: '树蛙', bounds: [320, 280, 480, 400], zIndex: 2 } })
    expect(await store.readImage('s', source!.id)).toEqual(Buffer.from(png(1000, 800)))
    const moved = { ...result.composition, layers: result.composition.layers.map((l, i) => i === 1 ? { ...l, x: 1250, rotation: 25 } : l) }
    const saved = await store.editComposition('s', moved.id, 0, moved)
    expect(saved.composition.version).toBe(1)
    const reloaded = await new CanvasStore(root).get('s')
    expect(reloaded.compositions![0]!.layers[1]).toMatchObject({ x: 1250, rotation: 25, assetId: result.items[1]!.id })
    expect((await store.list())[0]!.count).toBe(2)
    await expect(store.editComposition('s', moved.id, 0, moved)).rejects.toThrow('其他窗口')
    await expect(store.remove('s', source!.id)).rejects.toThrow('仍被')
    await store.removeComposition('s', moved.id)
    expect(await store.readImage('s', result.items[1]!.id)).toEqual(Buffer.from(png(1600, 1200)))
  })
  it('does not discard other billed files or retry generation after a download failure', async () => {
    const fetch = layerFetch([
      baseLayer,
      { ...baseLayer, id: 'bad', url: 'https://cdn.test/bad', zIndex: 1 },
      { ...baseLayer, id: 'good', url: 'https://cdn.test/good', zIndex: 2 },
    ], url => url.pathname === '/bad' ? new Response('gone', { status: 404 }) : new Response(png(1000, 800)))
    const api = new AI4ScholarClient({ apiKey: async () => 'sk-user-fixture', timeoutMs: 5000, userAgent: 'test', fetch })
    const id = crypto.randomUUID()
    await api.submitLayers(id, { image: 'https://source.test/a.png', prompt: 'split', size: 'auto', watermark: false, maxImages: 3, quotedCredits: 41 })
    const result = await api.waitForLayers(id)
    expect(result.images.map(i => i.layer?.zIndex)).toEqual([0, 2]); expect(result.warnings).toHaveLength(1)
    expect(vi.mocked(fetch).mock.calls.filter(([, init]) => init?.method === 'POST')).toHaveLength(1)
    expect(fetch.mock.calls).toHaveLength(5)
  })
  it('persists a completed split after the caller stops waiting', async () => {
    let finish!: () => void
    const gate = new Promise<void>(r => { finish = r })
    const fetch = layerFetch([baseLayer], () => new Response(png(1000, 800)), () => gate)
    const store = new CanvasStore(root), service = new Seedream(new AI4ScholarClient({ apiKey: async () => 'sk-user-fixture', userAgent: 't', timeoutMs: 5000, fetch }), store)
    const { items: [source] } = await store.add('s', [{ bytes: png(1000, 800), width: 1000, height: 800 }], meta)
    const control = new AbortController(), running = service.decompose('s', parseDecompose({ image: `item:${source!.id}`, quoted_credits: 41 }, false), control.signal)
    await vi.waitFor(() => expect(service.pending('s')).toHaveLength(1))
    control.abort(); finish(); await running
    expect((await store.get('s')).compositions).toHaveLength(1); expect(service.pending('s')).toEqual([])
  })
})
function deferred<T>() {
  let resolve!: (value: T) => void, reject!: (error: Error) => void
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no })
  return { promise, resolve, reject }
}
describe('layer task lifecycle coordination', () => {
  const result: ImageResult = { images: [{ bytes: png(1000, 800), width: 1000, height: 800, mime: 'image/png', layer: { zIndex: 0 } }], warnings: [] }
  async function setup() {
    const fetch = vi.fn<typeof globalThis.fetch>(), store = new CanvasStore(root)
    const api = new AI4ScholarClient({ apiKey: async () => 'sk-user-fixture', timeoutMs: 1000, userAgent: 't', fetch })
    const service = new Seedream(api, store), poll = deferred<ImageResult>()
    const wait = vi.spyOn(api, 'waitForLayers').mockImplementation(() => poll.promise)
    const submit = vi.spyOn(api, 'submitLayers').mockResolvedValue(undefined)
    const { items: [source] } = await store.add('s', result.images, meta)
    const input = parseDecompose({ image: `item:${source!.id}`, requestId: '14354ec4-f815-4070-841d-8d21f0973a5a', quotedCredits: 41 }, false)
    const fingerprint = createHash('sha256').update(JSON.stringify([source!.id, input.prompt, input.maxImages, input.size, input.watermark])).digest('hex')
    const job = { id: input.requestId!, sourceId: source!.id, startedAt: 'now', fingerprint, error: '取回已停止' }
    const canvas = await store.setLayerTask('s', job)
    const h = createHandlers(service, new Preferences(join(root, 'prefs.json'), { size: '2K', watermark: false }), status)
    return { store, service, poll, wait, submit, fetch, job, canvas, h, input }
  }
  const get = () => new Request('http://local/api/seedream/canvas?session=s&resumeLayer=14354ec4-f815-4070-841d-8d21f0973a5a')
  const remove = (revision: number) => new Request(`http://local/api/seedream/canvas?session=s&revision=${revision}`, { method: 'DELETE' })
  async function settled(service: Seedream) { await vi.waitFor(() => expect(service.pending('s')).toEqual([])) }

  it('protects a resumed stopped record, polls once and saves a late result without submitting again', async () => {
    const { service, store, poll, wait, submit, h, canvas, job } = await setup()
    const replies = await Promise.all([h.canvas(get()), h.canvas(get()), h.canvas(get())])
    for (const reply of replies) expect((await reply.json()).value.pending).toHaveLength(1)
    expect(wait).toHaveBeenCalledExactlyOnceWith(job.id)
    expect((await h.canvas(request('canvas', { dismissLayerTask: job.id }, 'PATCH'))).status).toBe(400)
    expect((await h.canvas(remove(canvas.revision))).status).toBe(409)
    poll.resolve(result); await settled(service)
    expect((await store.get('s')).compositions).toHaveLength(1)
    const fresh = await service.resumeLayerTasks(canvas, job.id)
    expect(fresh.layerTasks).toEqual([]); expect(fresh.pending).toEqual([])
    expect(wait).toHaveBeenCalledTimes(1); expect(submit).not.toHaveBeenCalled()
  })

  it('finishes dismissal before a concurrent retry reads, and ignores the old snapshot afterwards', async () => {
    const { store, service, wait, submit, job, canvas, h } = await setup()
    const entered = deferred<void>(), release = deferred<void>(), set = store.setLayerTask.bind(store)
    vi.spyOn(store, 'setLayerTask').mockImplementationOnce(async (...args) => { entered.resolve(); await release.promise; return set(...args) })
    const dismissing = h.canvas(request('canvas', { dismissLayerTask: job.id }, 'PATCH'))
    await entered.promise
    const retrying = h.canvas(get())
    try { expect(service.pending('s')).toEqual([]) }
    finally { release.resolve() }
    expect((await dismissing).status).toBe(200)
    const reply = await (await retrying).json()
    expect(reply.value.layerTasks).toEqual([]); expect(reply.value.pending).toEqual([])
    await service.resumeLayerTasks(canvas, job.id)
    expect(wait).not.toHaveBeenCalled(); expect(submit).not.toHaveBeenCalled()
  })

  it('serializes deletion with queued retries and cannot recover a stale snapshot into a fresh canvas', async () => {
    const { store, service, wait, submit, h, canvas, job } = await setup()
    const entered = deferred<void>(), release = deferred<void>(), removeCanvas = store.removeCanvas.bind(store)
    vi.spyOn(store, 'removeCanvas').mockImplementationOnce(async (...args) => { entered.resolve(); await release.promise; return removeCanvas(...args) })
    const deleting = h.canvas(remove(canvas.revision))
    await entered.promise
    const retrying = h.canvas(get())
    release.resolve()
    expect((await deleting).status).toBe(200)
    const reply = await (await retrying).json()
    expect(reply.value.items).toEqual([]); expect(reply.value.pending).toEqual([])
    expect(reply.value.layerTasks).toBeUndefined()
    await store.add('s', result.images, meta)
    const fresh = await service.resumeLayerTasks(canvas, job.id)
    expect(fresh.items).toHaveLength(1); expect(fresh.layerTasks).toBeUndefined()
    expect(wait).not.toHaveBeenCalled(); expect(submit).not.toHaveBeenCalled()
  })

  it('does not start recovery when deletion begins during the snapshot read', async () => {
    const { store, service, wait, h, canvas } = await setup()
    const entered = deferred<void>(), release = deferred<void>(), read = store.get.bind(store)
    vi.spyOn(store, 'get').mockImplementationOnce(async id => { const snapshot = await read(id); entered.resolve(); await release.promise; return snapshot })
    const retrying = h.canvas(get())
    await entered.promise
    const deleting = h.canvas(remove(canvas.revision))
    release.resolve()
    expect((await retrying).status).toBe(200)
    expect((await deleting).status).toBe(200)
    expect(service.pending('s')).toEqual([]); expect(wait).not.toHaveBeenCalled()
    expect((await store.get('s')).items).toEqual([])
  })

  it('holds result persistence behind an in-progress snapshot read instead of polling a completed task again', async () => {
    const { service, store, poll, wait, job } = await setup()
    await service.resumeLayerTasks('s', job.id)
    const entered = deferred<void>(), release = deferred<void>(), read = store.get.bind(store)
    vi.spyOn(store, 'get').mockImplementationOnce(async id => { const snapshot = await read(id); entered.resolve(); await release.promise; return snapshot })
    const snapshot = service.resumeLayerTasks('s', job.id)
    await entered.promise
    poll.resolve(result)
    release.resolve()
    expect((await snapshot).pending).toHaveLength(1)
    await settled(service)
    expect((await service.resumeLayerTasks('s', job.id)).layerTasks).toEqual([])
    expect(wait).toHaveBeenCalledTimes(1)
    expect((await store.get('s')).compositions).toHaveLength(1)
  })

  it.each(['dismissed', 'deleted', 'completed'] as const)('never upserts a %s task after a late import fails', async state => {
    const { service, store, poll, wait, job } = await setup()
    await service.resumeLayerTasks('s', job.id)
    // Simulate a separate store writer; normal service calls forbid removal while active.
    if (state === 'dismissed') await store.setLayerTask('s', job, true)
    else if (state === 'deleted') await store.removeCanvas('s', (await store.get('s')).revision)
    else await store.addDecomposition('s', job.sourceId, result.images, [], job.id)
    const before = await store.get('s')
    if (state === 'completed') poll.resolve(result) // addDecomposition now rejects the duplicate.
    else poll.reject(new Error('late failure'))
    await settled(service)
    const after = await store.get('s')
    expect(after.revision).toBe(before.revision)
    expect(after.items).toEqual(before.items); expect(after.layerTasks ?? []).toEqual([])
    expect(after.compositions).toEqual(before.compositions)
    expect(wait).toHaveBeenCalledTimes(1)
    if (state === 'deleted') await expect(readFile(join(root, 's', 'canvas.json'))).rejects.toMatchObject({ code: 'ENOENT' })
  })

  it('unlocks after poll and dismissal failures and lets the stopped record be removed', async () => {
    const { service, store, poll, wait, job, h } = await setup()
    await service.resumeLayerTasks('s', job.id)
    poll.reject(new Error('offline')); await settled(service)
    expect((await store.get('s')).layerTasks?.[0]?.error).toBe('offline')
    await service.resumeLayerTasks('s')
    expect(wait).toHaveBeenCalledTimes(1) // Failed polling needs an explicit retry.
    vi.spyOn(store, 'setLayerTask').mockRejectedValueOnce(new Error('disk full'))
    expect((await h.canvas(request('canvas', { dismissLayerTask: job.id }, 'PATCH'))).status).toBe(400)
    expect((await h.canvas(request('canvas', { dismissLayerTask: job.id }, 'PATCH'))).status).toBe(200)
    expect((await store.get('s')).layerTasks).toEqual([])
  })

  it('unlocks deletion and recovery after disk read or removal failures', async () => {
    const { service, store, poll, wait, h, canvas, job } = await setup()
    vi.spyOn(store, 'get').mockRejectedValueOnce(new Error('read failed'))
    expect((await h.canvas(get())).status).toBe(400)
    vi.spyOn(store, 'removeCanvas').mockRejectedValueOnce(new Error('disk busy'))
    expect((await h.canvas(remove(canvas.revision))).status).toBe(400)
    expect((await h.canvas(get())).status).toBe(200)
    expect(wait).toHaveBeenCalledExactlyOnceWith(job.id)
    poll.resolve(result); await settled(service)
    expect((await store.get('s')).compositions).toHaveLength(1)
  })

  it.each([false, true])('reserves one request id across concurrent decomposition and recovery (saved: %s)', async saved => {
    const { service, store, poll, submit, wait, input, job } = await setup()
    if (!saved) await store.setLayerTask('s', job, true)
    const entered = deferred<void>(), release = deferred<void>(), resolve = service.resolve.bind(service)
    vi.spyOn(service, 'resolve').mockImplementationOnce(async (...args) => { entered.resolve(); await release.promise; return resolve(...args) })
    const running = service.decompose('s', input, new AbortController().signal)
    await entered.promise
    const duplicate = expect(service.decompose('s', input, new AbortController().signal)).rejects.toThrow('正在进行')
    const recovery = service.resumeLayerTasks('s', job.id)
    release.resolve(); await duplicate; await recovery
    await vi.waitFor(() => expect(wait).toHaveBeenCalledTimes(1))
    expect(submit).toHaveBeenCalledTimes(saved ? 0 : 1)
    poll.resolve(result); const first = await running
    const repeated = await service.decompose('s', input, new AbortController().signal)
    expect(repeated.composition.id).toBe(first.composition.id)
    expect(submit).toHaveBeenCalledTimes(saved ? 0 : 1); expect(wait).toHaveBeenCalledTimes(1)
  })

  it('cannot dismiss a paid task while decomposition is preparing to retrieve it', async () => {
    const { service, poll, submit, wait, input, job } = await setup()
    const entered = deferred<void>(), release = deferred<void>(), resolve = service.resolve.bind(service)
    vi.spyOn(service, 'resolve').mockImplementationOnce(async (...args) => { entered.resolve(); await release.promise; return resolve(...args) })
    const running = service.decompose('s', input, new AbortController().signal)
    await entered.promise
    const dismissing = expect(service.dismissLayerTask('s', job.id)).rejects.toThrow('已停止')
    release.resolve(); await dismissing
    expect(wait).toHaveBeenCalledTimes(1); expect(submit).not.toHaveBeenCalled()
    poll.resolve(result); await running
    expect(service.pending('s')).toEqual([])
  })
})
describe('edit route boundaries', () => {
  it('accepts local artboards without AI and rejects foreign assets, unsafe numbers and stale writes', async () => {
    const fetch = vi.fn(), store = new CanvasStore(root), service = new Seedream(new AI4ScholarClient({ apiKey: async () => 'sk-user-fixture', timeoutMs: 1000, userAgent: 't', fetch }), store)
    const h = createHandlers(service, new Preferences(join(root, 'prefs.json'), { size: '2K', watermark: true }), status)
    const { items: [source] } = await store.add('s', [{ bytes: png(1000, 800), width: 1000, height: 800 }], meta)
    const created = await (await h.composition(request('composition', { sourceId: source!.id }))).json() as { value: { composition: Composition } }
    const comp = created.value.composition
    expect(fetch).not.toHaveBeenCalled()
    const badLayer = { ...comp.layers[0]!, assetId: 'eeeeeeeeeeee' }
    expect((await h.composition(request('composition', { id: comp.id, version: 0, composition: { ...comp, layers: [badLayer] } }, 'PATCH'))).status).toBe(400)
    expect((await h.composition(request('composition', { id: comp.id, version: 0, composition: { ...comp, layers: [shape('x', Infinity)] } }, 'PATCH'))).status).toBe(400)
    expect((await h.composition(request('composition', { id: comp.id, version: 0, composition: comp }, 'PATCH'))).status).toBe(200)
    expect((await h.composition(request('composition', { id: comp.id, version: 0, composition: comp }, 'PATCH'))).status).toBe(409)
    const artifact = await (await h.composite(request('composite', { png: `data:image/png;base64,${Buffer.from(png(256, 128)).toString('base64')}`, title: '合成', asLayer: true }))).json() as { value: { item: { role: string; width: number } } }
    expect(artifact.value.item).toMatchObject({ role: 'layer', width: 256 })
    expect((await h.composite(request('composite', { png: 'file:///private/a.png' }))).status).toBe(400)
    expect((await h.composition(request('composition', { sourceId: source!.id }, 'POST', 'other'))).status).toBe(400)
    expect(JSON.parse(await readFile(join(root, 's', 'canvas.json'), 'utf8')).compositions).toHaveLength(1)
  })
  it('does not share the canvas revision with an artboard revision', async () => {
    const store = new CanvasStore(root), image = { bytes: png(1000, 800), width: 1000, height: 800 }
    const { items: [source] } = await store.add('s', [image], meta)
    const { composition } = await store.createComposition('s', source!.id)
    await store.add('s', [image], meta)
    const edited = await store.editComposition('s', composition.id, 0, { ...composition, layers: [...composition.layers, shape('new')] })
    expect(edited.canvas.items).toHaveLength(2); expect(edited.composition.layers).toHaveLength(2)
  })
  it('recovers a conflicting edit as a separate artboard without overwriting the saved version', async () => {
    const store = new CanvasStore(root), image = { bytes: png(1000, 800), width: 1000, height: 800 }
    const { items: [source] } = await store.add('s', [image], meta)
    const { composition } = await store.createComposition('s', source!.id)
    await store.editComposition('s', composition.id, 0, { ...composition, title: 'Other window' })
    const local = { ...composition, title: 'My work', layers: [...composition.layers, shape('added', 1200)] }
    await expect(store.editComposition('s', composition.id, 0, local)).rejects.toThrow('其他窗口')
    const { composition: recovered } = await store.createComposition('s', source!.id, local)
    expect(recovered.id).not.toBe(composition.id); expect(recovered.version).toBe(0)
    const saved = await store.get('s')
    expect(saved.compositions!.map(c => c.title)).toEqual(['Other window', 'My work'])
    expect(recovered.layers.at(-1)).toMatchObject({ id: 'added', x: 1200 })
    await expect(store.createComposition('s', source!.id, { ...local, layers: [{ ...local.layers[0], assetId: 'eeeeeeeeeeee' }] })).rejects.toThrow('当前对话')
  })
})
describe('editor saves and history', () => {
  it('serializes saves without overwriting edits made during a pending write', async () => {
    vi.useFakeTimers()
    let release!: (c: Composition) => void
    const save = vi.fn<(c: Composition, version: number) => Promise<Composition>>()
      .mockImplementationOnce(() => new Promise(r => { release = r }))
      .mockImplementation(async (c, v) => ({ ...c, version: v + 1 }))
    const editor = new EditorModel(scene(), save)
    editor.change(c => ({ ...c, title: 'first' })); const waiting = editor.flush()
    editor.change(c => ({ ...c, title: 'second' }))
    release({ ...scene(), title: 'first', version: 1 }); expect(await waiting).toBe(true)
    expect(save.mock.calls.map(([c, v]) => [c.title, v])).toEqual([['first', 0], ['second', 1]])
    expect(editor.getSnapshot()).toMatchObject({ composition: { title: 'second' }, dirty: false, saving: false })
    editor.undo(); expect(editor.getSnapshot().composition.title).toBe('first')
    editor.redo(); expect(editor.getSnapshot().composition.title).toBe('second')
    await editor.flush(); editor.dispose()
  })
  it('keeps failed saves and supports an explicit retry with the same version', async () => {
    vi.useFakeTimers()
    const save = vi.fn<(c: Composition, v: number) => Promise<Composition>>().mockRejectedValueOnce(new Error('offline')).mockImplementation(async (c, v) => ({ ...c, version: v + 1 }))
    const editor = new EditorModel(scene(), save)
    editor.change(c => ({ ...c, layers: c.layers.filter(l => l.id !== 'a') })); expect(await editor.flush()).toBe(false)
    expect(editor.getSnapshot()).toMatchObject({ dirty: true, error: 'offline' }); expect(editor.getSnapshot().composition.layers).toHaveLength(1)
    await vi.advanceTimersByTimeAsync(5000); expect(save).toHaveBeenCalledTimes(1)
    expect(await editor.flush()).toBe(true); expect(save.mock.calls.map(([, v]) => v)).toEqual([0, 0])
    editor.undo(); expect(editor.getSnapshot().composition.layers).toHaveLength(2); await editor.flush(); editor.dispose()
  })
})
describe('layer geometry and validation', () => {
  it('aligns rotated objects using their visible bounds and leaves locked layers alone', () => {
    const a = { ...shape('a', 10, 20), rotation: 90 }, b = shape('b', 250, 200), locked = { ...shape('locked', 500), locked: true }
    expect(layerBounds(a)).toMatchObject({ x: -70, y: 20, width: 80, height: 100 })
    const aligned = alignLayers([a, b, locked], new Set(['a', 'b', 'locked']), 'left')
    expect(layerBounds(aligned[0]!).x).toBeCloseTo(layerBounds(aligned[1]!).x)
    expect(aligned[2]).toEqual(locked)
    const grid = alignLayers([a, b], new Set(['a', 'b']), 'grid')
    expect(layerBounds(grid[1]!).x).toBeGreaterThan(layerBounds(grid[0]!).x + 80)
  })
  it('limits billed output and whitelists scene data', () => {
    for (const maxImages of [0, 1, 101, 3.5, '10']) expect(() => parseDecompose({ image: 'item:aaaaaaaaaaaa', maxImages }, false)).toThrow()
    expect(() => parseDecompose({ image: '/tmp/a.png' }, false)).toThrow()
    const c = scene(); expect(parseCompositionEdit({ ...c, extra: 'drop me', layers: [{ ...shape('a'), url: 'https://foreign.test/secret' }] }, new Set()).layers[0]).not.toHaveProperty('url')
    expect(() => parseCompositionEdit({ ...c, layers: [shape('a'), shape('a')] }, new Set())).toThrow('重复')
    expect(() => parseCompositionEdit({ ...c, layers: [{ ...shape('a'), fill: 'url(javascript:alert(1))' }] }, new Set())).toThrow('颜色')
  })
})
