// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, expect, it, vi } from 'vitest'
import { CanvasView } from '../src/client/Canvas.js'
import { Controller } from '../src/client/controller.js'
import type { Fetcher } from '../src/client/controller.js'

const stage = vi.hoisted(() => ({ props: {} as Record<string, any> }))
vi.mock('react-konva', async () => {
  const { forwardRef } = await import('react')
  return { Stage: forwardRef((_props: Record<string, any>, _ref) => { stage.props = _props; return null }), Layer: () => null, Group: () => null, Image: () => null, Rect: () => null }
})
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals() })

it('keeps a newly arrived image framed as the assistant opens, and preserves manual zoom', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  let width = 1100
  const resize: (() => void)[] = []
  vi.stubGlobal('ResizeObserver', class {
    constructor(callback: () => void) { resize.push(callback) }
    observe() {} disconnect() {}
  })
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(() => width)
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(900)
  const canvas = { sessionId: 'board-resize', revision: 0, items: [] as any[], pending: [] }
  const fetcher = vi.fn(async () => ({ ok: true, value: { ...canvas, items: [...canvas.items] } })) as unknown as Fetcher
  const controller = new Controller(() => { throw new Error('No authentication needed') }, fetcher)
  const model = controller.canvas(canvas.sessionId)
  await model.refresh()
  const node = document.createElement('div'), root = createRoot(node)
  try {
    await act(async () => root.render(<CanvasView model={model} active={false}/>))
    canvas.items.push({ id: '123456abcdef', x: 0, y: 0, width: 2496, height: 1664, title: 'New image', prompt: 'diagram', refs: [] })
    canvas.revision++
    await act(async () => model.refresh())
    const firstScale = stage.props.scaleX
    for (const next of [950, 800, 700]) {
      width = next
      await act(async () => resize.forEach(callback => callback()))
      expect(stage.props.x).toBeGreaterThanOrEqual(47)
      expect(stage.props.x + 2496 * stage.props.scaleX).toBeLessThanOrEqual(width - 47)
    }
    expect(stage.props.scaleX).toBeLessThan(firstScale)
    await act(async () => stage.props.onWheel({ evt: { preventDefault() {}, ctrlKey: true, deltaY: -20 } }))
    const manual = { x: stage.props.x, y: stage.props.y, scale: stage.props.scaleX }
    width = 1100
    await act(async () => resize.forEach(callback => callback()))
    expect({ x: stage.props.x, y: stage.props.y, scale: stage.props.scaleX }).toEqual(manual)
  } finally { await act(async () => root.unmount()); controller.dispose() }
})
