import { AI4ScholarClient } from '../src/ai4scholar.js'
import { CanvasStore } from '../src/store.js'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Context } from '@deepseek-ai/cordis'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Seedream } from '../src/service.js'
import { createHandlers } from '../src/routes.js'
import { Preferences } from '../src/preferences.js'

describe('PlotFig assistant', () => {
  let root: string
  beforeEach(async () => { root = await mkdtemp(join(tmpdir(), 'plotfig-assistant-')) })
  afterEach(async () => { await rm(root, { recursive: true, force: true }) })

  function context(calls: unknown[]) {
    const llm = {
      listProviders: () => [{ id: 'provider-a', name: 'Provider A' }],
      listModels: async () => [{ id: 'model-a', name: 'Model A' }],
      prepareCall: async (config: unknown) => ({
        config,
        retryPolicy: {},
        adapterDefaults: {},
        stream: (options: unknown) => (async function* () {
          calls.push(options)
          yield { type: 'text-delta', text: JSON.stringify({ reply: '建议把图例分成三层。' }) }
          yield { type: 'finish', reason: { kind: 'stop' } }
        })(),
      }),
    }
    return { get(name: string) { return name === 'llm' ? llm : name === 'agentDefaultModel' ? { currentSelection: () => ({ provider: 'provider-a', model: 'model-a' }) } : undefined } } as unknown as Context
  }

  function handlers(contextValue: Context) {
    const prefs = new Preferences(join(root, 'settings.json'), { size: '2K', watermark: true })
    return createHandlers(new Seedream({} as AI4ScholarClient, new CanvasStore(root)), prefs, async () => ({ version: 'test', configured: true, keyRef: 'KEY', model: 'seedream', defaultSize: '2K', watermark: true }), contextValue)
  }

  it('follows DSH default model and preserves a continuous history in the auxiliary call', async () => {
    const calls: unknown[] = [], h = handlers(context(calls))
    const models = await (await h.assistantModels()).json() as { value: { default: { provider: string; model: string }; current: null; effective: { provider: string; model: string; followsDefault: boolean } } }
    expect(models.value.default).toEqual({ provider: 'provider-a', model: 'model-a' })
    expect(models.value.current).toBeNull()
    expect(models.value.effective).toMatchObject({ provider: 'provider-a', model: 'model-a', followsDefault: true })

    await new CanvasStore(root).updateAssistant('chat-a', state => { state.messages.push({ id: 'previous', role: 'user', text: '先看结构', createdAt: 'now' }) })
    const response = await h.assistantChat(new Request('http://x/api/seedream/assistant/chat?session=chat-a', {
      method: 'POST',
      body: JSON.stringify({ requestId: 'request-one', message: '那配色怎么改？', context: '{"图片数量":2}', history: [{ role: 'user', text: '先看结构' }, { role: 'assistant', text: '建议先分层' }] }),
    }))
    expect(response.status).toBe(200)
    await vi.waitFor(async () => expect((await new CanvasStore(root).get('chat-a')).assistant?.messages.at(-1)?.status).toBe('done'))
    const result = (await new CanvasStore(root).get('chat-a')).assistant!.messages.at(-1)!
    expect(result.text).toContain('图例')
    expect(result.model).toBe('model-a')
    const options = calls[0] as { provider: string; model: string; system: string; messages: Array<{ content: Array<{ text: string }> }> }
    expect(options).toMatchObject({ provider: 'provider-a', model: 'model-a' })
    expect(options.system).toContain('PlotFig')
    expect(options.messages[0]?.content[0]?.text).toContain('先看结构')
    expect(options.messages[0]?.content[0]?.text).toContain('配色怎么改')
  })

  it('persists an explicit assistant model without exposing unrelated credentials', async () => {
    const h = handlers(context([]))
    const saved = await h.assistantSettings(new Request('http://x/api/seedream/assistant/settings', { method: 'POST', body: JSON.stringify({ provider: 'provider-a', model: 'model-a' }) }))
    expect(saved.status).toBe(200)
    expect((await saved.json() as { value: { selection: unknown } }).value.selection).toEqual({ provider: 'provider-a', model: 'model-a' })
    expect(JSON.parse(await readFile(join(root, 'settings.json'), 'utf8'))).toEqual({ size: '2K', watermark: true, assistant: { provider: 'provider-a', model: 'model-a' } })
    const current = await h.assistantSettings(new Request('http://x/api/seedream/assistant/settings'))
    expect((await current.json() as { value: { selection: unknown } }).value.selection).toEqual({ provider: 'provider-a', model: 'model-a' })
  })
})

it('passes durable image references only to a vision-capable assistant and rejects malformed operations', async () => {
  const { planCanvasTurn } = await import('../src/assistant.js')
  const calls: Array<{ messages: Array<{ content: Array<Record<string, unknown>> }> }> = []
  let modalities = ['text', 'image'], output = JSON.stringify({ reply: '可以修改。', action: { type: 'generate', prompt: '改色', refs: ['aaaaaaaaaaaa'] } })
  const save = vi.fn(async () => ({ attachmentId: 'attachment-id', mediaType: 'image/png', bytes: 12, width: 2, height: 2 }))
  const context = { get(name: string) { return name === 'attachments' ? { saveImage: save } : name === 'llm' ? {
    prepareCall: async (config: unknown) => ({ config, inputModalities: modalities, stream: (options: unknown) => (async function* () {
      calls.push(options as typeof calls[number]); yield { type: 'text-delta', text: output }; yield { type: 'finish', reason: { kind: 'stop' } }
    })() }),
  } : name === 'agentDefaultModel' ? { currentSelection: () => ({ provider: 'p', model: 'm' }) } : undefined } } as unknown as Context
  const request = { message: '帮我改色', context: '{}', history: [], images: [{ id: 'aaaaaaaaaaaa', bytes: new Uint8Array([1, 2]) }] }
  const result = await planCanvasTurn(context, { provider: '', model: '' }, 'board-test', request, new AbortController().signal)
  expect(result.action?.type).toBe('generate')
  expect(calls[0]!.messages[0]!.content.find(c => c.type === 'image')).toMatchObject({ attachment: { attachmentId: 'attachment-id' } })
  expect(save).toHaveBeenCalledTimes(1)
  modalities = ['text']
  await planCanvasTurn(context, { provider: '', model: '' }, 'board-test', request, new AbortController().signal)
  expect(calls[1]!.messages[0]!.content.some(c => c.type === 'image')).toBe(false)
  expect(JSON.parse(calls[1]!.messages[0]!.content[0]!.text as string).imagesAttached).toEqual([])
  expect(save).toHaveBeenCalledTimes(1)
  output = 'not json'
  await expect(planCanvasTurn(context, { provider: '', model: '' }, 'board-test', request, new AbortController().signal)).rejects.toThrow('操作格式无效')
})
