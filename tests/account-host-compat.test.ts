import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Context as HostContext } from '@deepseek-ai/cordis'
import { apply, Config } from '../src/index.js'
import { installAccount, resolveAccountToken } from '../src/account/host.js'

const sdk = createRequire(resolve(process.env.DSH_COMPAT_ROOT ?? '.', 'package.json'))
const { Context } = sdk('@deepseek-ai/cordis') as typeof import('@deepseek-ai/cordis')
const origin = 'https://ai4scholar.net'
const guardRoot = (ctx: HostContext) => new Proxy(ctx, {
  get(target, key) {
    if (key === 'root') throw new Error('cannot get property "root" without inject')
    return Reflect.get(target, key, target)
  },
})
type Route = { path: string; fetch(request: Request): Promise<Response> }
function host() {
  const ctx = new Context(), routes = new Map<string, Route>()
  ctx.provide('connection', { fetch: { register(route: Route) {
    routes.set(route.path, route)
    return () => { routes.delete(route.path) }
  } } } as never)
  return { ctx, routes }
}
afterEach(() => vi.unstubAllGlobals())

describe('hosts that guard the experimental root property', () => {
  it('starts the full plugin and reads an existing API Key without account-grant support', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'plotfig-compat-'))
    const { ctx, routes } = host()
    const network = vi.fn<typeof fetch>()
    vi.stubGlobal('fetch', network)
    ctx.provide('credentials', { resolve: async () => ({ value: 'sk-user-existing' }) } as never)
    ctx.provide('tools', { register: vi.fn() } as never)
    ctx.provide('systemPrompt', { section: vi.fn() } as never)
    const fiber = await ctx.plugin({ inject: ['tools', 'systemPrompt'], apply(child: HostContext) {
      apply(guardRoot(child), { ...Config(), dataDirectory: directory })
    } })
    try {
      expect(routes.has('/api/seedream')).toBe(true)
      const response = await routes.get('/api/seedream')!.fetch(new Request('http://host/api/seedream'))
      expect(await response.json()).toMatchObject({ ok: true, value: { configured: true, keySource: 'shared' } })
      const account = await routes.get('/api/seedream/account')!.fetch(new Request('http://host/api/seedream/account'))
      expect(await account.json()).toMatchObject({ ok: true, value: { available: false, status: 'signed_out' } })
      expect(network).not.toHaveBeenCalled()
      const keyBalance = routes.get('/api/seedream/key-balance')!
      expect((await keyBalance.fetch(new Request('http://host/', { method: 'POST' }))).status).toBe(400)
      network.mockResolvedValueOnce(Response.json({ credits: { total_available: 0 }, unrelated: 'ignored' }))
      const balance = await keyBalance.fetch(new Request('http://host/', { method: 'POST', headers: { 'X-Ai4s-Account': '1' } }))
      expect(await balance.json()).toEqual({ source: 'shared', credits: 0 })
      expect(network).toHaveBeenCalledOnce()
      expect(network.mock.calls[0]?.[0]).toBe(origin + '/api/credits')
      expect(new Headers(network.mock.calls[0]?.[1]?.headers).get('authorization')).toBe('Bearer sk-user-existing')
    } finally { await fiber.dispose(); await rm(directory, { recursive: true, force: true }) }
  })

  it('shares one account across plugin contexts, survives an unload, and isolates different hosts', async () => {
    const a = host(), b = host()
    const store = { readRecord: async () => undefined, modifyRecord: vi.fn(), deleteRecord: vi.fn() }
    a.ctx.provide('credentials', store as never)
    b.ctx.provide('credentials', { ...store } as never)
    const accounts: ReturnType<typeof installAccount>[] = []
    const fibers = []
    for (const [i, ctx] of [a.ctx, a.ctx, b.ctx].entries()) {
      fibers.push(await ctx.plugin({ apply(child: HostContext) {
        accounts[i] = installAccount(guardRoot(child), origin, `/api/account-${i}`)
      } }))
    }
    try {
      expect(accounts[0]).toBeDefined()
      expect(accounts[0]).toBe(accounts[1])
      expect(accounts[1]).not.toBe(accounts[2])
      await fibers[0]!.dispose()
      expect(await accounts[1]!.view()).toMatchObject({ available: true, status: 'signed_out' })
      expect(await resolveAccountToken(accounts[1], async () => 'sk-user-existing')).toBe('sk-user-existing')
    } finally { for (const fiber of fibers) await fiber.dispose() }
  })
})
