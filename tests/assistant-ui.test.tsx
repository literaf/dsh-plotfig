// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { Simulate } from 'react-dom/test-utils'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { AssistantDock } from '../src/client/AssistantDock.js'
import { Controller, type Fetcher } from '../src/client/controller.js'
import type { Canvas } from '../src/shared/types.js'

beforeEach(() => { localStorage.clear(); vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true) })
afterEach(() => vi.unstubAllGlobals())
it('restores host history and per-canvas drafts after closing or remounting the assistant', async () => {
  const canvases = new Map<string, Canvas>(), posted: unknown[] = []
  const fetcher: Fetcher = async <T,>(path: string, _signal: AbortSignal, body?: unknown) => {
    const sid = new URL(path, 'http://local').searchParams.get('session') ?? ''
    const canvas = canvases.get(sid) ?? { sessionId: sid, revision: 0, createdAt: 'now', updatedAt: 'now', items: [] }
    if (path.includes('/assistant/chat?')) {
      posted.push(body)
      const request = body as { requestId: string; message: string }
      ;(canvas.assistant ??= { messages: [] }).messages.push({ id: request.requestId, role: 'user', text: request.message, createdAt: 'now' }, { id: request.requestId + '-reply', role: 'assistant', text: '回答 ' + posted.length, status: 'done', createdAt: 'now' })
      canvas.revision++; canvases.set(sid, canvas)
    }
    const value = path.endsWith('/settings') ? { selection: null, effective: null } : path.endsWith('/models') ? { providers: [], current: null, effective: null } : path === '/api/seedream' ? { configured: true, canvases: [], defaultSize: '2K' } : structuredClone(canvas)
    return { ok: true, value: value as T }
  }
  let controller = new Controller(() => { throw new Error('No credentials expected') }, fetcher)
  const node = document.createElement('div'), root = createRoot(node), handoff = vi.fn(async () => 'filled' as const)
  const render = async (sid: string) => act(async () => root.render(<AssistantDock key={sid} controller={controller} sessionId={sid} canvas={controller.canvas(sid)} onHandoff={handoff}/>))
  const type = async (text: string) => act(async () => Simulate.change(node.querySelector('textarea')!, { target: { value: text } } as never))
  try {
    await render('board-a'); await type('先看图例'); await act(async () => Simulate.submit(node.querySelector('form')!))
    expect(node.textContent).toContain('回答 1')
    expect(posted[0]).not.toHaveProperty('history')
    await type('还没发出的配色问题'); await render('board-b')
    expect(node.textContent).not.toContain('先看图例'); expect(node.querySelector('textarea')!.value).toBe('')
    await act(async () => root.render(null)); controller.dispose()
    controller = new Controller(() => { throw new Error('No credentials expected') }, fetcher)
    await render('board-a')
    expect(node.textContent).toContain('回答 1'); expect(node.querySelector('textarea')!.value).toBe('还没发出的配色问题')
    await act(async () => Simulate.submit(node.querySelector('form')!)); expect(node.textContent).toContain('回答 2')
    await act(async () => node.querySelector<HTMLButtonElement>('.sd-assistant-handoff')!.click())
    expect(handoff).toHaveBeenCalledWith('回答 1')
  } finally { await act(async () => root.unmount()); controller.dispose() }
})

it('offers the previous prompt after a host credit failure, without overwriting a draft or sending', async () => {
  const canvas: Canvas = { sessionId: 'board-low', revision: 1, createdAt: 'now', updatedAt: 'now', items: [], assistant: { messages: [
    { id: 'job', role: 'user', text: '绘制一个实验流程', createdAt: 'now', selection: { itemIds: ['removed'] } },
    { id: 'job-reply', role: 'assistant', text: '积分不足，请购买或兑换积分。', status: 'error', createdAt: 'now' },
  ] } }
  const sent: string[] = []
  const fetcher: Fetcher = async <T,>(path: string, _signal: AbortSignal, body?: unknown) => {
    if (body) sent.push(path)
    return { ok: true, value: (path.includes('/canvas?') ? canvas : {}) as T }
  }
  const controller = new Controller(() => { throw new Error('No credentials expected') }, fetcher)
  const node = document.createElement('div'), root = createRoot(node)
  const client = controller.assistant(canvas.sessionId)
  const restore = () => Array.from(node.querySelectorAll('button')).find(b => b.textContent === '填回上一条描述')
  try {
    await act(async () => root.render(<AssistantDock controller={controller} sessionId={canvas.sessionId} canvas={controller.canvas(canvas.sessionId)}/>))
    expect(node.querySelectorAll('article[data-status="error"] a')).toHaveLength(2)
    await act(async () => client.setDraft('保留新内容'))
    expect(restore()).toBeUndefined()
    await act(async () => client.setDraft(''))
    await act(async () => restore()!.click())
    expect(node.querySelector('textarea')!.value).toBe('绘制一个实验流程')
    expect(client.getSnapshot().references).toEqual([])
    expect(sent).toEqual([])
  } finally { await act(async () => root.unmount()); controller.dispose() }
})
