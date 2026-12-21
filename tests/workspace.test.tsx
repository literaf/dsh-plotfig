// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { Simulate } from 'react-dom/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Settings, Workspace } from '../src/client/Workspace.js'
import { Controller, request } from '../src/client/controller.js'
import type { Fetcher } from '../src/client/controller.js'

vi.mock('../src/client/Canvas.js', () => ({ CanvasView: () => <div data-saved-canvas>本地画布编辑器</div> }))
beforeEach(() => { localStorage.clear(); vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true) })
afterEach(() => vi.unstubAllGlobals())
it('saves the key from the form and offers connection testing and removal for the configured key', async () => {
  let configured = false
  const port = {
    describe: async () => ({ configured, writable: true }),
    set: vi.fn(async () => { configured = true }),
    unset: vi.fn(async () => { configured = false }),
  }
  const fetcher = vi.fn(async (path: string) => ({ ok: true, value: path.endsWith('/check')
    ? { ok: true, modelAvailable: true, message: '连接成功' }
    : { version: '0.4.0', configured, defaultSize: '2K', watermark: true, canvases: [] } })) as unknown as Fetcher
  const controller = new Controller(() => port, fetcher)
  const node = document.createElement('div'), root = createRoot(node)
  try {
    await act(async () => root.render(<Settings controller={controller}/>))
    const field = node.querySelector<HTMLInputElement>('input[type="password"]')!
    const form = field.form!
    const save = form.querySelector('button')!
    expect(save.disabled).toBe(true)
    await act(async () => Simulate.change(field, { target: { value: 'sk-user-fixture' } } as never))
    expect(save.disabled).toBe(false)
    await act(async () => Simulate.submit(form))
    expect(port.set).toHaveBeenCalledExactlyOnceWith('AI4SCHOLAR_API_KEY', 'sk-user-fixture')
    expect(field.value).toBe('')
    expect(node.querySelector('.sd-key-status')?.textContent).toBe('已配置 API Key')
    const buttons = [...node.querySelectorAll<HTMLButtonElement>('.sd-settings-actions button')]
    await act(async () => buttons.find(b => b.textContent === '测试连接')!.click())
    expect(node.querySelector('[role="status"]')?.textContent).toBe('连接成功')
    await act(async () => buttons.find(b => b.textContent === '移除密钥')!.click())
    expect(port.unset).toHaveBeenCalledExactlyOnceWith('AI4SCHOLAR_API_KEY')
    expect(node.querySelector('.sd-key-status')?.textContent).toBe('未登录')
    expect(node.querySelector('.sd-settings-actions')).toBeNull()
  } finally { await act(async () => root.unmount()); controller.dispose() }
})

describe('API Key settings when account or plugin routes are unavailable', () => {
  it('keeps the host key form usable after a local 404 and preserves the service error after saving', async () => {
    const network = vi.fn<typeof fetch>(async () => new Response('Not found', { status: 404, headers: { 'Content-Type': 'text/plain' } }))
    vi.stubGlobal('fetch', network)
    const port = {
      describe: vi.fn(async () => ({ configured: false, writable: true })),
      set: vi.fn(async () => {}), unset: vi.fn(async () => {}),
    }
    const controller = new Controller(() => port, request)
    controller.setAccount({ busy: false, error: 'UNAVAILABLE' })
    const node = document.createElement('div'), root = createRoot(node)
    try {
      await act(async () => root.render(<Settings controller={controller}/>))
      expect(node.querySelector<HTMLDetailsElement>('.sd-settings-advanced')?.open).toBe(true)
      const alert = () => node.querySelector('.sd-alert[role="alert"]')?.textContent
      expect(alert()).toContain('本地服务未连接（HTTP 404）')
      expect(alert()).toContain('确认 PlotFig 已启用')
      expect(alert()).toContain('完整退出并重新打开 DSH')
      const field = node.querySelector<HTMLInputElement>('input[type="password"]')!
      await act(async () => Simulate.change(field, { target: { value: 'sk-user-existing' } } as never))
      expect(field.form!.querySelector<HTMLButtonElement>('button')!.disabled).toBe(false)
      await act(async () => Simulate.submit(field.form!))
      expect(port.set).toHaveBeenCalledExactlyOnceWith('AI4SCHOLAR_API_KEY', 'sk-user-existing')
      expect(field.value).toBe('')
      expect(node.textContent).toContain('API Key 已保存')
      expect(alert()).toContain('本地服务未连接')
      expect(controller.getSnapshot().catalog).toBeUndefined()
      expect(network.mock.calls.every(call => !String(call[0]).includes('sk-user-existing'))).toBe(true)
    } finally { await act(async () => root.unmount()); controller.dispose() }
  })

  it('still respects a read-only host key when the plugin catalog is unavailable', async () => {
    const port = { describe: async () => ({ configured: true, writable: false }), set: vi.fn(), unset: vi.fn() }
    const controller = new Controller(() => port, async () => { throw new Error('Local service unavailable') })
    try {
      await controller.attach()
      expect(await controller.saveKey('sk-user-existing')).toBe(false)
      expect(port.set).not.toHaveBeenCalled()
      expect(controller.getSnapshot().error).toContain('只读来源')
    } finally { controller.dispose() }
  })

  it('shows an existing API Key without requiring account grant support', async () => {
    const fetcher = vi.fn(async () => ({ ok: true, value: { version: '0.7.2', keySource: 'shared', configured: true, defaultSize: '2K', watermark: false, canvases: [] } })) as unknown as Fetcher
    const controller = new Controller(() => { throw new Error('Existing key does not need to be rewritten') }, fetcher)
    controller.setAccount({ busy: false, view: { available: false, status: 'signed_out' } })
    const node = document.createElement('div'), root = createRoot(node)
    try {
      await act(async () => root.render(<Settings controller={controller}/>))
      expect(node.querySelector<HTMLDetailsElement>('.sd-settings-advanced')?.open).toBe(true)
      expect(node.querySelector('fieldset')?.disabled).toBe(false)
      expect(node.querySelector('.sd-settings-connection')?.textContent).toContain('API Key 已配置')
      expect(node.textContent).toContain('已有 API Key 可继续使用，无需网页登录')
      expect(node.querySelector('.sd-key-status')?.textContent).toBe('已配置 API Key')
    } finally { await act(async () => root.unmount()); controller.dispose() }
  })
})

describe('saved canvas access without model credentials', () => {
  it('opens a saved board without obscuring the controls at compact widths', async () => {
    const catalog = { configured: false, canvases: [{ sessionId: 'board-local', title: '草稿', count: 1 }] }
    const controller = new Controller(() => { throw new Error('No credentials') },
      vi.fn(async () => ({ ok: true, value: catalog })) as unknown as Fetcher)
    const node = document.createElement('div')
    const root = createRoot(node)
    try {
      await act(async () => {
        await controller.attach()
        root.render(<Workspace controller={controller} openConversation={() => false} conversation={vi.fn()}/>)
      })
      const body = node.querySelector<HTMLElement>('.sd-workspace-body')!
      body.getBoundingClientRect = () => ({ width: 750 } as DOMRect)
      await act(async () => node.querySelector<HTMLButtonElement>('.sd-card')!.click())
      const toggle = node.querySelector<HTMLButtonElement>('.sd-assistant-launch')!
      expect(toggle.getAttribute('aria-expanded')).toBe('false')
      await act(async () => toggle.click())
      expect(toggle.getAttribute('aria-expanded')).toBe('true')
      await act(async () => { toggle.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })) })
      expect(toggle.getAttribute('aria-expanded')).toBe('false')
    } finally { await act(async () => root.unmount()); controller.dispose() }
  })

  it('keeps saved canvases accessible after removing the key, including settings roundtrips', async () => {
    const catalog = { version: '0.1.0', configured: false, keyRef: 'AI4SCHOLAR_API_KEY', model: 'seedream', defaultSize: '2K', watermark: false, canvases: [{ sessionId: 'board-local', title: '已有分层画布', count: 2, updatedAt: new Date().toISOString() }] }
    const fetcher = vi.fn(async () => ({ ok: true, value: catalog })) as unknown as Fetcher
    const controller = new Controller(() => { throw new Error('Local editing must not request credentials') }, fetcher)
    const node = document.createElement('div'), root = createRoot(node)
    const openConversation = vi.fn(() => true), conversation = vi.fn()
    const render = () => root.render(<Workspace controller={controller} openConversation={openConversation} conversation={conversation}/>)
    try {
      await act(async () => { await controller.attach(); render() })
      expect(node.querySelector('.sd-settings')).toBeNull()
      expect(node.textContent).toContain('已保存的画布可继续编辑和导出')
      expect(node.querySelector('.sd-title')?.textContent).toBe('PlotFig')
      expect(node.querySelector('.sd-all-canvases .sd-canvas-count')?.textContent).toBe('1')
      await act(async () => { node.querySelector<HTMLButtonElement>('.sd-card')!.click() })
      expect(node.querySelector('[data-saved-canvas]')).not.toBeNull()
      expect(node.querySelector('.sd-brand')?.textContent).toBe('独立画布 · 2 张')
      expect(openConversation).not.toHaveBeenCalled()
      await act(async () => { await controller.attach() })
      expect(node.querySelector('[data-saved-canvas]')).not.toBeNull()
      await act(async () => { node.querySelector<HTMLButtonElement>('[aria-label="设置"]')!.click() })
      expect(node.querySelector('.sd-settings')).not.toBeNull()
      expect(node.querySelector('.sd-title')?.textContent).toBe('PlotFig 设置')
      const homeLink = node.querySelector<HTMLAnchorElement>('.sd-settings-heading a.sd-button-primary')!
      expect(homeLink.textContent).toContain('获取密钥')
      expect(homeLink.href).toBe('https://ai4scholar.net/?src=dsh_plotfig')
      expect(homeLink.target).toBe('_blank')
      expect(homeLink.relList.contains('noopener')).toBe(true)
      expect(homeLink.relList.contains('noreferrer')).toBe(true)
      expect(node.querySelector('.sd-key-status')?.textContent).toBe('未登录')
      expect(node.querySelector('.sd-settings-actions')).toBeNull()
      const billing = node.querySelector<HTMLDetailsElement>('.sd-settings-footer details')!
      expect(billing.open).toBe(false)
      billing.querySelector('summary')!.click()
      expect(billing.open).toBe(true)
      expect(billing.textContent).toContain('按实际交付的图片结算')
      await act(async () => { node.querySelector<HTMLButtonElement>('[aria-label="返回首页"]')!.click() })
      expect(node.querySelector('.sd-card')).not.toBeNull()
      expect(vi.mocked(fetcher).mock.calls.every(([url]) => !String(url).includes('/generate') && !String(url).includes('/decompose'))).toBe(true)
    } finally { await act(async () => root.unmount()); controller.dispose() }
  })
  it('offers the six visible templates without credentials and creates the visible default', async () => {
    const fetcher = vi.fn(async (path: string) => {
      if (path.startsWith('/api/seedream/composition?')) return { ok: true, value: { canvas: { revision: 1, items: [] }, composition: { id: 'local-template' } } }
      return { ok: true, value: { version: '0.1.0', configured: false, canvases: [], defaultSize: '2K', watermark: false } }
    }) as unknown as Fetcher
    const controller = new Controller(() => { throw new Error('No credential read expected') }, fetcher)
    const node = document.createElement('div'), root = createRoot(node)
    try {
      await act(async () => { await controller.attach(); root.render(<Workspace controller={controller} openConversation={() => false} conversation={vi.fn()}/>) })
      expect(node.querySelector('.sd-gallery')).toBeNull()
      await act(async () => node.querySelector<HTMLButtonElement>('[aria-label="选择图形模板"]')!.click())
      const tabs = Array.from(node.querySelectorAll<HTMLButtonElement>('.sd-template-tabs button'))
      const cards = () => Array.from(node.querySelectorAll('.sd-template-card strong'), el => el.textContent)
      const create = node.querySelector<HTMLButtonElement>('.sd-template-footer .sd-button-primary')!
      expect(tabs.map(tab => tab.textContent)).toEqual(['全部', '模型架构', '循环图', '时间线'])
      expect(cards()).toEqual(['编码器与解码器', '多路特征融合', '研究迭代', '反馈闭环', '研究计划', '里程碑'])
      expect(create.textContent).toBe('使用「编码器与解码器」')
      await act(async () => tabs.find(tab => tab.textContent === '循环图')!.click())
      expect(cards()).toEqual(['研究迭代', '反馈闭环'])
      expect(create.textContent).toBe('使用「研究迭代」')
      await act(async () => node.querySelector<HTMLButtonElement>('[aria-label="关闭图形模板"]')!.click())
      await act(async () => node.querySelector<HTMLButtonElement>('[aria-label="选择图形模板"]')!.click())
      await act(async () => node.querySelector<HTMLButtonElement>('.sd-template-footer .sd-button-primary')!.click())
      expect(vi.mocked(fetcher).mock.calls.filter(([url]) => url.includes('/composition?')).map(call => call[2]))
        .toEqual([{ templateId: 'encoder-decoder', palette: 'ocean' }])
      expect(node.querySelector('[data-saved-canvas]')).not.toBeNull()
    } finally { await act(async () => root.unmount()); controller.dispose() }
  })
})

describe('home generation entry', () => {
  function setup(failSubmit = false) {
    const saved = new Map<string, object>()
    const catalog = { version: '0.1.0', configured: true, keyRef: 'AI4SCHOLAR_API_KEY', model: 'seedream', defaultSize: '2K', watermark: false, canvases: [] }
    const fetcher = vi.fn(async (path: string, _signal: AbortSignal, data?: unknown, method?: string) => {
      if (path === '/api/seedream') return { ok: true, value: catalog }
      const sessionId = new URL(path, 'http://local').searchParams.get('session')!
      const canvas = { sessionId, revision: 1, items: [], createdAt: 'now', updatedAt: 'now', ...saved.get(sessionId) }
      if (method === 'PATCH') {
        if (failSubmit) return { ok: false, error: '提交失败' }
        const updated = { ...canvas, ...(data as object) }
        saved.set(sessionId, updated)
        return { ok: true, value: updated }
      }
      if (path.includes('/assistant/chat?')) {
        if (failSubmit) return { ok: false, error: '提交失败' }
        const input = data as { requestId: string; message: string }
        const updated = { ...canvas, revision: 2, assistant: { messages: [{ id: input.requestId, role: 'user', text: input.message, createdAt: 'now' }, { id: input.requestId + '-reply', role: 'assistant', text: '已接收任务', status: 'done', createdAt: 'now' }] } }
        saved.set(sessionId, updated)
        return { ok: true, value: updated }
      }
      return { ok: true, value: canvas }
    }) as unknown as Fetcher
    const controller = new Controller(() => { throw new Error('No key access expected') }, fetcher)
    const node = document.createElement('div'); document.body.appendChild(node)
    const root = createRoot(node)
    const render = async () => act(async () => { await controller.attach(); root.render(<Workspace controller={controller} openConversation={() => false} conversation={vi.fn()}/>) })
    const type = async (text: string) => act(async () => { const input = node.querySelector('textarea')!; Simulate.change(input, { target: { value: text } } as never) })
    const pick = async () => {
      await act(async () => node.querySelector<HTMLButtonElement>('[aria-label="选择生图风格"]')!.click())
      const card = Array.from(node.querySelectorAll<HTMLButtonElement>('.sd-style-card')).find(e => e.textContent?.includes('清晰线稿'))!
      await act(async () => card.click())
    }
    const cleanup = async () => { await act(async () => root.unmount()); controller.dispose(); node.remove() }
    return { fetcher, node, render, type, pick, cleanup }
  }
  it('focuses the existing assistant draft without submitting a paid request', async () => {
    const h = setup()
    try {
      await h.render(); await h.type('保留这份实验流程图描述')
      await act(async () => h.node.querySelector<HTMLButtonElement>('[aria-label="科研插图"]')!.click())
      expect(document.activeElement).toBe(h.node.querySelector('textarea'))
      expect(h.node.querySelector('textarea')!.value).toBe('保留这份实验流程图描述')
      expect(vi.mocked(h.fetcher).mock.calls.filter(([, , data]) => data !== undefined)).toEqual([])
    } finally { await h.cleanup() }
  })
  it('continues the home conversation on the right with one submission and the same canvas identity', async () => {
    const h = setup()
    try {
      await h.render(); await h.type('绘制 A → B 的信号通路'); await h.pick()
      expect(h.node.querySelector('.sd-workspace-assistant')).toBeNull()
      await act(async () => { const form = h.node.querySelector('form')!; Simulate.submit(form); Simulate.submit(form) })
      const calls = vi.mocked(h.fetcher).mock.calls.filter(([url]) => url.includes('/assistant/chat?'))
      expect(calls).toHaveLength(1)
      expect(calls[0]![2]).toMatchObject({ requestId: expect.any(String), message: '绘制 A → B 的信号通路', options: { style: 'line-art' } })
      expect(h.node.querySelector('[data-saved-canvas]')).not.toBeNull()
      expect(h.node.querySelector('.sd-workspace-assistant')?.textContent).toContain('绘制 A → B 的信号通路')
      expect(h.node.querySelectorAll('textarea')).toHaveLength(1)
      expect(h.node.querySelector<HTMLButtonElement>('[aria-label="发送"]')).not.toBeNull()
      await h.type('下一步调整配色')
      const draft = h.node.querySelector('textarea')!
      const panel = h.node.querySelector<HTMLElement>('.sd-workspace-assistant')!
      const toggle = h.node.querySelector<HTMLButtonElement>('.sd-assistant-launch')!
      const modelReads = () => vi.mocked(h.fetcher).mock.calls.filter(([url]) => url.endsWith('/assistant/models')).length
      const readsBeforeClose = modelReads()
      draft.focus()
      await act(async () => h.node.querySelector<HTMLButtonElement>('[aria-label="关闭助手"]')!.click())
      expect(panel.inert).toBe(true)
      expect(panel.getAttribute('aria-hidden')).toBe('true')
      expect(toggle.getAttribute('aria-expanded')).toBe('false')
      expect(document.activeElement).toBe(toggle)
      expect(h.node.querySelector('textarea')).toBe(draft)
      await act(async () => toggle.click())
      expect(panel.inert).toBe(false)
      expect(panel.getAttribute('aria-hidden')).toBe('false')
      expect(toggle.getAttribute('aria-expanded')).toBe('true')
      expect(draft.value).toBe('下一步调整配色')
      // Rapid reversals must not let a delayed unmount hide a reopened dock.
      await act(async () => toggle.click())
      await act(async () => toggle.click())
      expect(panel.inert).toBe(false)
      expect(h.node.querySelector('textarea')).toBe(draft)
      expect(modelReads()).toBe(readsBeforeClose)
      expect(h.node.textContent).toContain('已接收任务')
      expect(vi.mocked(h.fetcher).mock.calls.filter(([url]) => url.includes('/assistant/chat?'))).toHaveLength(1)
    } finally { await h.cleanup() }
  })
  it('keeps drawing model, resolution and ratio when the input moves into the dock', async () => {
    const h = setup()
    try {
      await h.render(); await h.type('同一份描述')
      const selector = () => h.node.querySelector<HTMLSelectElement>('select[aria-label="绘图模型"]')!
      await act(async () => Simulate.change(selector(), { target: { value: 'gpt26flare' } } as never))
      const choose = async (text: string) => {
        await act(async () => h.node.querySelector<HTMLButtonElement>('[title="尺寸与比例"]')!.click())
        await act(async () => Array.from(h.node.querySelectorAll<HTMLButtonElement>('[role=menuitemradio]')).find(b => b.textContent === text)!.click())
      }
      await choose('4K'); await choose('16:9')
      await act(async () => Simulate.submit(h.node.querySelector('form')!))
      const calls = vi.mocked(h.fetcher).mock.calls.filter(([url]) => url.includes('/assistant/chat?'))
      expect(calls).toHaveLength(1)
      expect(calls[0]![2]).toMatchObject({ message: '同一份描述', options: { model: 'gpt26flare', size: '4K', aspectRatio: '16:9' } })
      expect(selector().value).toBe('gpt26flare')
      expect(h.node.querySelector('[title="尺寸与比例"]')?.textContent).toContain('4K · 16:9')
    } finally { await h.cleanup() }
  })
  it('retains a rejected home draft and retries the same id without entering a different canvas', async () => {
    const h = setup(true)
    try {
      await h.render(); await h.type('保留这段描述'); await h.pick()
      await act(async () => Simulate.submit(h.node.querySelector('form')!))
      expect(h.node.querySelector('textarea')!.value).toBe('保留这段描述')
      expect(h.node.textContent).toContain('提交失败')
      expect(h.node.querySelector('[data-saved-canvas]')).toBeNull()
      await act(async () => Simulate.submit(h.node.querySelector('form')!))
      const calls = vi.mocked(h.fetcher).mock.calls.filter(([url]) => url.includes('/assistant/chat?'))
      expect(calls).toHaveLength(2); expect(calls[0]![2]).toEqual(calls[1]![2])
      expect(vi.mocked(h.fetcher).mock.calls.some(([url]) => url.includes('/generate?'))).toBe(false)
    } finally { await h.cleanup() }
  })
})

describe('gallery canvas deletion', () => {
  function setup(rejectOne = false) {
    const entries = ['chat', 'board-a', 'board-b', 'busy', 'layers'].map(sessionId => ({
      sessionId, title: sessionId, revision: 3, updatedAt: new Date().toISOString(), count: 1, hasPendingLayers: sessionId === 'layers',
    }))
    const deleted: string[] = [], revisions: number[] = []
    const fetcher = vi.fn(async (path: string, _signal: AbortSignal, _body?: unknown, method?: string) => {
      if (method === 'DELETE') {
        const params = new URL(path, 'http://local').searchParams
        const id = params.get('session')!
        const revision = Number(params.get('revision'))
        deleted.push(id); revisions.push(revision)
        if (entries.find(entry => entry.sessionId === id)?.revision !== revision || (rejectOne && id === 'board-b')) return { ok: false, error: '画布内容已更新' }
        entries.splice(entries.findIndex(entry => entry.sessionId === id), 1)
        return { ok: true, value: { sessionId: id, revision: revision + 1, items: [] } }
      }
      return { ok: true, value: { configured: false, defaultSize: '2K', canvases: [...entries], active: { busy: [{ key: 'running' }] } } }
    }) as unknown as Fetcher
    const controller = new Controller(() => { throw new Error('No credential needed') }, fetcher)
    const node = document.createElement('div'), root = createRoot(node), open = vi.fn(() => true)
    const render = () => act(async () => { root.render(<Workspace controller={controller} openConversation={open} conversation={vi.fn()}/>) })
    const button = (text: string) => [...node.querySelectorAll('button')].find(b => b.textContent === text)!
    const click = (el: HTMLElement) => act(async () => { el.click() })
    const close = async () => { await act(async () => root.unmount()); controller.dispose() }
    return { node, open, render, button, click, close, deleted, revisions, entries, controller }
  }
  it('confirms by name in Recent, supports cancellation and removes a chat canvas without opening its conversation', async () => {
    const h = setup()
    const remove = () => h.node.querySelector<HTMLButtonElement>('[aria-label="删除画布「chat」"]')!
    try {
      await h.render()
      await h.click(remove())
      expect(h.node.querySelector('[role="dialog"]')?.textContent).toContain('确定删除「chat」')
      expect(h.node.querySelector('[role="dialog"]')?.textContent).toContain('原对话记录会保留')
      await h.click(h.button('取消'))
      expect(h.deleted).toEqual([])
      await h.click(remove())
      await h.click(h.button('确认删除'))
      expect(h.deleted).toEqual(['chat'])
      expect(remove()).toBeNull()
      expect(h.node.querySelector('.sd-canvas-count')?.textContent).toBe('4')
      expect(h.open).not.toHaveBeenCalled()
    } finally { await h.close() }
  })
  it('allows deleting a stopped recovery after warning, while a running canvas stays protected', async () => {
    const h = setup()
    try {
      await h.render()
      expect(h.node.querySelector<HTMLButtonElement>('[aria-label="删除画布「busy」"]')?.disabled).toBe(true)
      const remove = h.node.querySelector<HTMLButtonElement>('[aria-label="删除画布「layers」"]')!
      expect(remove.disabled).toBe(false)
      await h.click(remove)
      expect(h.node.querySelector('[role="dialog"]')?.textContent).toContain('待取回的分层记录也会删除')
      expect(h.node.querySelector('[role="dialog"]')?.textContent).toContain('不会取消云端任务或退还')
      await h.click(h.button('确认删除'))
      expect(h.deleted).toEqual(['layers'])
      expect(h.node.querySelector('[aria-label="删除画布「layers」"]')).toBeNull()
      expect(h.node.querySelector('[aria-label="删除画布「busy」"]')).not.toBeNull()
    } finally { await h.close() }
  })
  it('keeps the confirmed revision and requires a fresh confirmation after the canvas changes', async () => {
    const h = setup()
    const remove = () => h.node.querySelector<HTMLButtonElement>('[aria-label="删除画布「chat」"]')!
    try {
      await h.render()
      await h.click(remove())
      h.entries[0] = { ...h.entries[0]!, revision: 4 }
      await act(async () => h.controller.attach())
      await h.click(h.button('确认删除'))
      expect(h.revisions).toEqual([3])
      expect(h.node.querySelector('[role="alert"]')?.textContent).toContain('画布内容已更新')
      expect(remove()).not.toBeNull()
      await h.click(remove())
      await h.click(h.button('确认删除'))
      expect(h.revisions).toEqual([3, 4])
      expect(remove()).toBeNull()
    } finally { await h.close() }
  })
  it('selects only eligible canvases, clears selection, and reports partial success with the failed canvas still selected', async () => {
    const h = setup(true)
    try {
      await h.render()
      await h.click(h.node.querySelector<HTMLButtonElement>('.sd-all-canvases')!)
      await h.click(h.button('管理画布'))
      const checks = () => [...h.node.querySelectorAll<HTMLInputElement>('.sd-card-check')]
      const all = h.node.querySelector<HTMLInputElement>('.sd-select-all input')!
      expect(h.button('删除所选').disabled).toBe(true)
      expect(checks().filter(c => c.disabled)).toHaveLength(1)
      expect(h.node.querySelector<HTMLInputElement>('[aria-label="选择画布「busy」"]')?.disabled).toBe(true)
      expect(h.node.querySelector<HTMLInputElement>('[aria-label="选择画布「layers」"]')?.disabled).toBe(false)
      await h.click(checks()[0]!)
      expect(all.indeterminate).toBe(true)
      await h.click(all)
      expect(checks().filter(c => c.checked)).toHaveLength(4)
      await h.click(all)
      expect(h.button('删除所选').disabled).toBe(true)
      await h.click(checks()[1]!)
      await h.click(checks()[2]!)
      await h.click(h.button('删除所选'))
      expect(h.node.querySelector('[role="dialog"]')?.textContent).toContain('确定删除选中的 2 个画布')
      await h.click(h.button('取消'))
      expect(h.deleted).toEqual([])
      await h.click(h.button('删除所选'))
      await h.click(h.button('确认删除'))
      expect(h.deleted).toEqual(['board-a', 'board-b'])
      expect(h.node.querySelector('[role="alert"]')?.textContent).toContain('「board-b」画布内容已更新')
      expect(checks().filter(c => c.checked)).toHaveLength(1)
      expect(h.node.querySelector('.sd-brand')?.textContent).toBe('4 个画布')
      expect(h.open).not.toHaveBeenCalled()
    } finally { await h.close() }
  })
})
