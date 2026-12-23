import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { PNG } from 'pngjs'
import jpeg from 'jpeg-js'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AI4ScholarClient, AI4ScholarError } from '../src/ai4scholar.js'
import { apply, Config } from '../src/index.js'
import { drawingFetch, drawingQuote } from './fixtures.js'
import { Seedream } from '../src/service.js'
import { CanvasStore } from '../src/store.js'
import { readOCR } from '../src/shared/ocr.js'

let root: string
beforeEach(async () => { root = await mkdtemp(join(tmpdir(), 'plotfig-api-')) })
afterEach(async () => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); await rm(root, { recursive: true, force: true }) })
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })
const client = (fetch: typeof globalThis.fetch) => new AI4ScholarClient({ fetch, apiKey: async () => 'sk-user-fixture', timeoutMs:10000, userAgent:'test' })
const png = (width: number, height: number) => Uint8Array.from(PNG.sync.write(new PNG({ width, height })))

describe('AI4Scholar drawing contract', () => {
  it('reserves token lifetime before an upload and never replays an unauthorized paid request', async () => {
    const apiKey = vi.fn(async (_minValidityMs?: number) => `ai4s_at_${'a'.repeat(64)}`)
    const fetch = vi.fn(async (_url: unknown, init?: RequestInit) => init?.method === 'POST'
      ? json({ success: false, message: 'expired token' }, 401) : json(drawingQuote(2)))
    const api = new AI4ScholarClient({ fetch, apiKey, timeoutMs: 360_000, userAgent: 'test' })
    await expect(api.generate({ prompt: 'edit', images: ['data:image/png;base64,abc'], size: '2K', watermark: false }, new AbortController().signal))
      .rejects.toThrow('expired token')
    expect(apiKey.mock.calls.map(([budget]) => budget)).toEqual([60_000, 420_000])
    expect(fetch.mock.calls.filter(([, init]) => init?.method === 'POST')).toHaveLength(1)
    apiKey.mockClear(); fetch.mockClear()
    await expect(api.submitLayers('task', { image: 'data:image/png;base64,abc', prompt: 'split', size: '2K', watermark: false, maxImages: 4, quotedCredits: 26 }))
      .rejects.toThrow('expired token')
    expect(apiKey).toHaveBeenCalledWith(150_000)
    expect(fetch).toHaveBeenCalledTimes(1)
  })
  it('ignores legacy provider and credential settings at the plugin entry point', async () => {
    type Handler = (request: Request) => Promise<Response>
    const routes = new Map<string, Handler>()
    const bridge = { fetch: { register: (route: { path: string; fetch: Handler }) => routes.set(route.path, route.fetch) } }
    const resolve = vi.fn(async (ref: string) => ({ value: ref === 'AI4SCHOLAR_API_KEY' ? 'sk-user-shared' : 'legacy-provider-token' }))
    let credentials: { resolve: typeof resolve } | undefined
    const ctx = {
      effect: vi.fn(), tools: { register: vi.fn() }, systemPrompt: { section: vi.fn() },
      get: (service: string) => service === 'credentials' ? credentials : service === 'connection' ? bridge : undefined,
      inject: (services: string[], setup: (child: unknown) => void) => { if (services.includes('connection')) setup(ctx) },
    }
    const legacy = { provider: 'other', apiKeyEnv: 'OTHER_DRAWING_API_KEY', ai4scholarKeyEnv: 'OTHER_DRAWING_API_KEY' }
    vi.stubEnv('OTHER_DRAWING_API_KEY', 'legacy-provider-token')
    vi.stubEnv('AI4SCHOLAR_API_KEY', '')
    const network = vi.fn(drawingFetch(() => {}))
    vi.stubGlobal('fetch', network)
    const config = Config({ defaultSize: '2K', watermark: true, requestTimeoutMs: 10000, dataDirectory: root })
    apply(ctx as never, { ...config, ...legacy })
    const catalog = async () => (await routes.get('/api/seedream')!(new Request('http://host/api/seedream'))).json()
    const generate = async () => (await routes.get('/api/seedream/generate')!(new Request('http://host/api/seedream/generate?session=s',
      { method: 'POST', body: JSON.stringify({ prompt: 'diagram' }) }))).json()
    expect(await catalog()).toMatchObject({ ok: true, value: { keyRef: 'AI4SCHOLAR_API_KEY', configured: false, provider: 'ai4scholar', model: 'seedream55' } })
    expect(await generate()).toMatchObject({ ok: false, error: expect.stringContaining('API Key') })
    vi.stubEnv('AI4SCHOLAR_API_KEY', 'legacy-provider-token')
    expect(await generate()).toMatchObject({ ok: false, error: expect.stringContaining('API Key') })
    expect(network).not.toHaveBeenCalled()
    vi.stubEnv('AI4SCHOLAR_API_KEY', 'sk-user-fixture')
    expect(await generate()).toMatchObject({ ok: true })
    const authenticated = network.mock.calls.filter(([, init]) => new Headers(init?.headers).has('Authorization'))
    expect(authenticated.map(([url]) => String(url))).toEqual([
      'https://ai4scholar.net/api/proxy/nano/layers?maxImages=2', 'https://ai4scholar.net/api/proxy/nano/generate',
    ])
    for (const [, init] of authenticated) {
      expect(new Headers(init?.headers).get('Authorization')).toBe('Bearer sk-user-fixture')
      expect(init?.redirect).toBe('error')
    }
    credentials = { resolve }
    network.mockClear()
    expect(await (await routes.get('/api/seedream/account')!(new Request('http://host/api/seedream/account'))).json())
      .toMatchObject({ ok: true, value: { available: false, status: 'signed_out' } })
    expect(await catalog()).toMatchObject({ ok: true, value: { keySource: 'shared', configured: true } })
    expect(await generate()).toMatchObject({ ok: true })
    expect(new Set(resolve.mock.calls.map(([ref]) => ref))).toEqual(new Set(['AI4SCHOLAR_API_KEY']))
    expect(new Headers(network.mock.calls[1]?.[1]?.headers).get('Authorization')).toBe('Bearer sk-user-shared')
  })

  it.each(['network', 'gateway', 'partial body'])('recovers a transient %s download without resubmitting or sending credentials', async (failure) => {
    let posts = 0, downloads = 0
    const bytes = png(64, 32)
    const api = client(async (url, init) => {
      if (new URL(String(url)).hostname === 'storage.test') {
        downloads++
        expect(new Headers(init?.headers).has('Authorization')).toBe(false)
        expect(init?.redirect).toBe('error')
        if (downloads === 1) {
          if (failure === 'network') throw new TypeError('fetch failed')
          if (failure === 'gateway') return new Response('', { status: 503 })
          let pull = 0
          return new Response(new ReadableStream({ pull(controller) {
            if (pull++ === 0) controller.enqueue(bytes.slice(0, 10))
            else controller.error(new TypeError('terminated'))
          } }))
        }
        return new Response(bytes)
      }
      if (init?.method === 'POST') { posts++; return json({ success: true, imageUrl: 'https://storage.test/result.png' }) }
      return json(drawingQuote(2))
    })
    const result = await api.generate({ prompt: 'edit', images: ['data:image/png;base64,abc'], size: '2K', watermark: false }, new AbortController().signal)
    expect(Buffer.from(result.images[0]!.bytes)).toEqual(Buffer.from(bytes))
    expect([posts, downloads]).toEqual([1, 2])
  })

  it.each([404, 0])('bounds failed result downloads (%s) and identifies the download stage', async (status) => {
    let posts = 0, downloads = 0
    const api = client(async (url, init) => {
      if (new URL(String(url)).hostname === 'storage.test') {
        downloads++
        if (status) return new Response('', { status })
        throw new TypeError('fetch failed: https://secret.test/?token=private')
      }
      if (init?.method === 'POST') { posts++; return json({ success: true, imageUrl: 'https://storage.test/result.png' }) }
      return json(drawingQuote(2))
    })
    const error = await api.generate({ prompt: 'edit', images: [], size: '2K', watermark: false }, new AbortController().signal).catch(e => e)
    expect(error).toMatchObject({ code: 'RESULT_DOWNLOAD_FAILED', message: expect.stringContaining('图片') })
    expect(error.message).not.toContain('private')
    expect([posts, downloads]).toEqual([1, status ? 1 : 3])
  })

  it.each(['connection', 'response body', 'invalid JSON'])('does not replay a paid request after losing its %s', async (failure) => {
    let posts = 0
    const api = client(async (_url, init) => {
      if (init?.method !== 'POST') return json(drawingQuote(2))
      posts++
      if (failure === 'connection') throw new TypeError('fetch failed: secret-token')
      if (failure === 'invalid JSON') return new Response('<html>gateway</html>')
      return new Response(new ReadableStream({ start(controller) { controller.error(new TypeError('terminated')) } }))
    })
    const error = await api.generate({ prompt: 'edit', images: [], size: '2K', watermark: false }, new AbortController().signal).catch(e => e)
    expect(error).toBeInstanceOf(AI4ScholarError)
    expect(error.status).toBeGreaterThanOrEqual(500)
    expect(error.message).toContain('请求结果尚未确认')
    expect(error.message).not.toMatch(/secret-token|fetch failed/)
    expect(posts).toBe(1)
  })

  it.each(['connection', 'response body', 'gateway'])('retrieves a Seedream image after losing the %s without another POST', async failure => {
    let taskId = '', posts = 0, reads = 0
    const bytes = png(60, 30)
    const api = client(async (url, init) => {
      const target = new URL(String(url))
      const headers = new Headers(init?.headers)
      if (target.hostname === 'storage.test') {
        expect(headers.has('Authorization')).toBe(false)
        expect(headers.has('X-Ai4S-Idempotency-Key')).toBe(false)
        return new Response(bytes)
      }
      expect(target.origin).toBe('https://ai4scholar.net')
      expect(headers.get('Authorization')).toBe('Bearer sk-user-fixture')
      if (target.pathname.endsWith('/layers')) return json({ ...drawingQuote(2), generationRecovery: true })
      expect(target.pathname).toBe('/api/proxy/nano/generate')
      if (init?.method === 'POST') {
        posts++
        const id = headers.get('X-Ai4S-Idempotency-Key')
        expect(id).toMatch(/^plotfig:[0-9a-f-]{36}$/)
        taskId = id!.slice(8)
        if (failure === 'connection') throw new TypeError('connection closed')
        if (failure === 'gateway') return new Response('<html>timeout</html>', { status: 504 })
        return new Response(new ReadableStream({ start(controller) { controller.error(new TypeError('terminated')) } }))
      }
      expect(init?.method).toBe('GET')
      expect(target.searchParams.get('taskId')).toBe(taskId)
      expect(init?.body).toBeUndefined()
      expect(headers.has('X-Ai4S-Idempotency-Key')).toBe(false)
      if (++reads === 1 && failure === 'connection') return json({ taskId, status: 'processing' })
      return json({ taskId, status: 'completed', creditCost: 6, imageUrl: 'https://storage.test/result.png' })
    })
    const result = await api.generate({ prompt: 'edit', images: ['data:image/png;base64,abc'], size: '2K', watermark: false }, new AbortController().signal)
    expect(Buffer.from(result.images[0]!.bytes)).toEqual(Buffer.from(bytes))
    expect(result.creditCost).toBe(6)
    expect([posts, reads]).toEqual([1, failure === 'connection' ? 2 : 1])
  })

  it.each(['refunded', 'failed', 'unknown', 'mismatch', 'safety', 'insufficient'])('does not generate again on %s', async status => {
    let posts = 0, gets = 0
    const api = client(async (url, init) => {
      const target = new URL(String(url))
      if (target.pathname.endsWith('/layers')) return json({ ...drawingQuote(2), generationRecovery: true })
      if (init?.method === 'POST') {
        posts++
        if (status === 'safety') return json({ error: 'IMAGE_SAFETY_REJECTED' }, 422)
        if (status === 'insufficient') return json({ error: 'INSUFFICIENT_CREDITS' }, 402)
        throw new TypeError('socket closed')
      }
      gets++
      const taskId = target.searchParams.get('taskId')
      return json(status === 'mismatch' ? { taskId: 'other', status: 'completed', imageUrl: 'https://other.test/result' } : { taskId, status })
    })
    const error = await api.generate({ prompt: 'test', images: [], size: '2K', watermark: false }, new AbortController().signal).catch(e => e)
    expect(error).toBeInstanceOf(AI4ScholarError)
    expect(error.message.includes('已退回')).toBe(status === 'refunded')
    expect([posts, gets]).toEqual([1, ['safety', 'insufficient'].includes(status) ? 0 : 1])
  })

  it('verifies the gateway, reads credits for free and preserves the generated alpha channel', async () => {
    const bytes = png(64, 32), posts: unknown[] = []
    const api = client(async (url, init) => {
      const target = new URL(String(url))
      if (target.hostname === 'storage.test') {
        expect(new Headers(init?.headers).has('Authorization')).toBe(false)
        return new Response(bytes)
      }
      expect(target.origin).toBe('https://ai4scholar.net')
      expect(new Headers(init?.headers).get('Authorization')).toBe('Bearer sk-user-fixture')
      if (target.pathname.endsWith('/credits')) return json({credits:{total_available:75}})
      if (target.pathname.endsWith('/layers')) return json(drawingQuote(2))
      posts.push(JSON.parse(String(init?.body)))
      return json({success:true,imageUrl:'https://storage.test/result.png',creditCost:6})
    })
    expect((await api.check(new AbortController().signal)).message).toContain('75 积分')
    const out = await api.generate({prompt:'cut out',size:'2560x1440',background:'transparent',watermark:false,images:['data:image/png;base64,abc']}, new AbortController().signal)
    expect(posts).toEqual([{model:'seedream55',action:'edit',prompt:'cut out',size:'2560x1440',background:'transparent',watermark:false,images:['data:image/png;base64,abc']}])
    expect(out.creditCost).toBe(6)
    expect(PNG.sync.read(Buffer.from(out.images[0]!.bytes)).data[3]).toBe(0)
  })

  // Independently encoded, fractional-alpha WebP images, each 20 × 14.
  const webpAlpha = 'UklGRmAAAABXRUJQVlA4WAoAAAAQAAAAEwAADQAAQUxQSAoAAAABB1DAiAhERP8DVlA4IDAAAADQAgCdASoUAA4APm0skkWkIqGYBABABsSzgF2AFpIAAP7xCo6tpg6rK0iC07gAAAA='
  const webpLossless = 'UklGRh4AAABXRUJQVlA4TBEAAAAvE0ADEAdQpPJUq4CBiOh/AAA='
  const convert = (data: Uint8Array) => client(drawingFetch(() => {}, Uint8Array.from(data))).generate(
    { model: 'gptimage', prompt: 'diagram', size: '2K', images: [], watermark: false }, new AbortController().signal,
  )
  it.each([
    ['JPEG', jpeg.encode({ width: 20, height: 14, data: Buffer.alloc(20 * 14 * 4, 72) }).data, 255],
    ['WebP with alpha', Buffer.from(webpAlpha, 'base64'), 128],
    ['lossless WebP', Buffer.from(webpLossless, 'base64'), 128],
  ] as const)('converts %s to PNG for subsequent editing', async (_format, data, alpha) => {
    const image = (await convert(data)).images[0]!
    expect(image).toMatchObject({ mime: 'image/png', width: 20, height: 14 })
    const png = PNG.sync.read(Buffer.from(image.bytes))
    expect([png.width, png.height, png.data[3]]).toEqual([20, 14, alpha])
  })
  it('rejects an oversized WebP canvas before decoding it', async () => {
    const data = Buffer.from(webpAlpha, 'base64')
    data.writeUIntLE(8191, 24, 3); data.writeUIntLE(8191, 27, 3)
    await expect(convert(data)).rejects.toThrow('4000 万像素')
  })

  it('sends all edit references and uses generate for a prompt alone', async () => {
    const posts: Record<string, unknown>[] = []
    const api = client(drawingFetch(body => { posts.push(body) }))
    const request = { prompt: 'diagram', size: '2K', watermark: false, images: [] }
    const refs = ['https://reference.test/a', 'https://reference.test/b']
    await api.generate({ ...request, images: refs }, new AbortController().signal)
    await api.generate(request, new AbortController().signal)
    expect(posts).toMatchObject([{ action: 'edit', images: refs }, { action: 'generate', images: [] }])
  })

  it('keeps the gateway error and submits a rejected generation only once', async () => {
    const submit = vi.fn(() => json({ error: 'GENERATION_FAILED', message: 'blocked' }, 400))
    const api = client(drawingFetch(submit))
    const error = await api.generate({ prompt: 'test', images: [], size: '2K', watermark: false }, new AbortController().signal).catch(e => e)
    expect(error).toBeInstanceOf(AI4ScholarError)
    expect(error).toMatchObject({ code: 'GENERATION_FAILED', status: 400, message: expect.stringContaining('blocked') })
    expect(submit).toHaveBeenCalledTimes(1)
  })

  it('rejects invalid asset URLs, unexpected file content and oversized responses', async () => {
    const generate = async (imageUrl: string, download: () => Response) => client(async (url, init) => {
      if (String(url).includes('/layers?')) return json(drawingQuote(2))
      if (init?.method === 'POST') return json({ imageUrl })
      return download()
    }).generate({ prompt: 'test', images: [], size: '2K', watermark: false }, new AbortController().signal)
    const skipped = vi.fn(() => new Response())
    await expect(generate('http://storage.test/a', skipped)).rejects.toThrow('图片地址无效')
    expect(skipped).not.toHaveBeenCalled()
    await expect(generate('https://storage.test/a', () => new Response('<html>'))).rejects.toThrow('PNG')
    await expect(generate('https://storage.test/a', () => new Response('x', { headers: { 'content-length': String(65 * 1024 * 1024) } }))).rejects.toThrow('64 MB')
  })

  it('stops before sending an already cancelled request', async () => {
    const network = vi.fn<typeof fetch>()
    await expect(client(network).generate({ prompt: 'test', images: [], size: '2K', watermark: false }, AbortSignal.abort())).rejects.toThrow()
    expect(network).not.toHaveBeenCalled()
  })

  it('sends no generation to an older gateway that would drop native options', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(async () => json({}, 404))
    await expect(client(fetch).generate({prompt:'diagram',size:'1.5K',watermark:true,images:[]}, new AbortController().signal)).rejects.toThrow()
    expect(fetch.mock.calls.map(([, init]) => init?.method)).toEqual(['GET'])
  })

  it('automatically recovers an unconfirmed paid submission and imports thirteen layers once', async () => {
    const id = '14354ec4-f815-4070-841d-8d21f0973a5a', bytes = png(512,512)
    const store = new CanvasStore(root), meta = {title:'source',prompt:'diagram',refs:[],externalRefs:0,size:'512x512'}
    const original = (await store.add('board-test',[{bytes,width:512,height:512}],meta)).items[0]!
    const runs = [{text:'Dose',fontFamily:'Arial',fill:'#123456',bold:true,italic:false,underline:false,strikethrough:false,translucent:false,shadow:false}]
    const manifest = {version:1,layers:Array.from({length:13}, (_,i) => ({
      id:String(i),url:'https://storage.test/'+i,name:'Layer '+i,zIndex:i,x:10,y:20,width:120,height:80,
      ...(i>5 ? {ocr:{width:120,height:80,lines:[{x:5,y:6,width:70,height:20,fontSize:15,runs}]}} : {}),
    })),warnings:[]}
    let posts = 0, expectedTaskId = id
    const api = client(async (url,init) => {
      const target = new URL(String(url))
      if (target.hostname === 'storage.test') return new Response(bytes)
      if (init?.method === 'POST') {
        posts++
        const body=JSON.parse(String(init.body))
        expect(body).toMatchObject({requestId:id,maxImages:30,quotedCredits:182,watermark:true,size:'1.5K'})
        expect(body.image).toMatch(/^data:image\/png;base64,/)
        throw new TypeError('connection lost after commit')
      }
      expect(target.searchParams.get('taskId')).toBe(expectedTaskId)
      return json({taskId:expectedTaskId,status:'completed',result:manifest,creditCost:41,billing:{reservedCredits:182,chargedCredits:41,refundedCredits:141,standardOutputs:13,largeOutputs:0}})
    })
    const input={image:'item:'+original.id,requestId:id,quotedCredits:182,size:'1.5K',watermark:true,prompt:'split',maxImages:30}
    const service = new Seedream(api,store)
    const recovered=await service.decompose('board-test',input,new AbortController().signal)
    expect(recovered.canvas.layerTasks).toEqual([])
    expect(recovered.composition.layerTask?.billing).toEqual({reservedCredits:182,chargedCredits:41,refundedCredits:141,standardOutputs:13,largeOutputs:0})
    expect(recovered.items).toHaveLength(13)
    const ocr=recovered.items.map(item=>readOCR(item,recovered.composition)).filter(Boolean)
    expect(ocr).toHaveLength(7)
    expect(ocr[0]?.lines[0]).toMatchObject({x:5,y:6,runs})
    await expect(service.decompose('board-test',{...input,size:'2K'},new AbortController().signal)).rejects.toThrow('其他参数')
    const restartId = '25354ec4-f815-4070-841d-8d21f0973a5a'
    expectedTaskId = restartId
    const reopenedStore = new CanvasStore(root)
    await reopenedStore.setLayerTask('board-test', { id: restartId, sourceId: original.id, startedAt: new Date().toISOString(), fingerprint: 'restart' })
    const saved=await reopenedStore.get('board-test')
    new Seedream(api,reopenedStore).resumeLayerTasks(saved,restartId)
    await vi.waitFor(async () => expect((await reopenedStore.get('board-test')).compositions).toHaveLength(2))
    expect(posts).toBe(1)
  })
})

it('accepts the shared account access token for free checks', async () => {
  const token = `ai4s_at_${'a'.repeat(64)}`
  const network = vi.fn<typeof fetch>(async url => String(url).includes('/credits') ? json({ credits: { total_available: 42 } }) : json(drawingQuote(2)))
  const accountClient = new AI4ScholarClient({ fetch: network, apiKey: async () => token, timeoutMs: 10000, userAgent: 'test' })
  expect((await accountClient.check(new AbortController().signal)).message).toContain('42')
  expect(network.mock.calls.every(([, init]) => new Headers(init?.headers).get('Authorization') === `Bearer ${token}`)).toBe(true)
  expect(network.mock.calls.every(([, init]) => init?.method === 'GET')).toBe(true)
})
