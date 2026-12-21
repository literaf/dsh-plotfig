import { ASSISTANT_OVERLAY_WIDTH } from './assistant-motion-styles.js'
import { AccountWallet, CreditHelp } from '../account/Wallet.js'
import { AccountPanel } from '../account/Panel.js'
import { useEffect, useId, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import { MARK_BODY, MARK_LEAF, MARK_TRANSFORM, MARK_VIEWBOX } from './mark.js'
import { ROUTE, BOARD_PREFIX, DEFAULT_WATERMARK, isBoard, SIZE_TIERS } from '../shared/types.js'
import { BackIcon, ChevronIcon, GearIcon, LockIcon, NewIcon, RefreshIcon, ShapesIcon, SparkIcon } from './icons.js'
import type { Controller, State } from './controller.js'
import { CanvasGallery } from './CanvasGallery.js'
import { CanvasView } from './Canvas.js'
import type { ConversationActions } from './handoff.js'
import { ResearchTools } from './ResearchTools.js'
import { ILLUSTRATION_PROMPT_HINT } from '../shared/research.js'
import type { ResearchToolId } from '../shared/research.js'
import { DiagramTemplates, TemplateButton } from './DiagramTemplates.js'
import { UpdateCheck } from './UpdateCheck.js'
import { AssistantDock } from './AssistantDock.js'


export function Icon({ size = 20 }: { size?: number }) {
  // The P follows the surrounding text color, so it reads on light and dark sidebars; the leaf is burnt orange on light themes and lime on dark ones.
  return <svg width={size} height={size} viewBox={MARK_VIEWBOX} aria-hidden="true">
    <path d={MARK_BODY} fill="currentColor" transform={MARK_TRANSFORM}/>
    <path className="sd-mark-leaf" d={MARK_LEAF} transform={MARK_TRANSFORM}/>
  </svg>
}
export function keyStatus(state: State): string {
  const c = state.catalog
  if (!c) return state.loading ? '读取中…' : '配置暂不可用'
  return c.keySource === 'account' ? state.auth?.view?.status === 'expired' ? '登录已过期' : `已登录 ${state.auth?.view?.account?.email ?? 'Ai4Scholar'}` : c.configured ? '已配置 API Key' : '未登录'
}
export function Settings({ controller }: { controller: Controller }) {
  const state = useSyncExternalStore(controller.subscribe, controller.getSnapshot)
  const [key, setKey] = useState('')
  const keyId = useId(), sizeId = useId()
  const c = state.catalog
  const usingAccount = state.auth?.view?.status !== undefined && state.auth.view.status !== 'signed_out'
  const showKey = !usingAccount && (c?.keySource === 'shared' || Boolean(state.auth?.error) || (!c && !state.loading))
  useEffect(() => { void controller.attach() }, [controller])
  return <section className="sd-settings" aria-label="PlotFig 设置">
    <div className="sd-settings-card sd-settings-account">
      <AccountPanel source="plotfig" state={state.auth} controller={controller.account}/>
      {c?.configured && <div className="sd-settings-actions sd-settings-connection">
        <span><span className="sd-status-dot" aria-hidden="true" data-ready={true}/>{c.keySource === 'shared' ? 'API Key 已配置' : '绘图服务'}</span>
        <button type="button" className="sd-button" disabled={state.checkBusy} onClick={() => void controller.checkConnection()}><RefreshIcon size={14}/>{state.checkBusy ? '测试中…' : '测试连接'}</button>
      </div>}
    </div>
    {state.error && <div className="sd-alert" role="alert">{state.error} <CreditHelp source="plotfig" error={state.error}/></div>}
    {state.message && <div className="sd-alert" role="status">{state.message}</div>}
    <section className="sd-settings-card sd-settings-preferences" aria-labelledby={sizeId + '-heading'}>
      <header className="sd-settings-card-heading"><span className="sd-settings-glyph"><ShapesIcon size={18}/></span><h2 id={sizeId + '-heading'}>绘图偏好</h2></header>
      <div className="sd-settings-row">
        <label htmlFor={sizeId}>默认尺寸</label>
        <span className="sd-settings-select"><select id={sizeId} disabled={!c || state.settingsBusy} value={c && (SIZE_TIERS as readonly string[]).includes(c.defaultSize) ? c.defaultSize : '2K'}
          onChange={e => void controller.saveSettings({ size: e.target.value })}>{SIZE_TIERS.map(s => <option key={s} value={s}>{s}</option>)}</select><ChevronIcon size={14}/></span>
      </div>
      <label className="sd-settings-row">
        <span>「AI 生成」水印<small>仅用于 Seedream</small></span>
        <input className="sd-settings-switch" type="checkbox" role="switch" disabled={!c || state.settingsBusy} checked={c?.watermark ?? DEFAULT_WATERMARK}
          onChange={e => void controller.saveSettings({ watermark: e.target.checked })}/>
      </label>
    </section>
    <details className="sd-settings-card sd-settings-advanced" open={showKey}><summary><span className="sd-settings-glyph"><LockIcon size={18}/></span><span>高级设置<small>API Key</small></span><ChevronIcon size={16}/></summary>
    <fieldset disabled={usingAccount}>
      <div className="sd-settings-heading">
        <div className="sd-key-heading">
          <h2><label htmlFor={keyId}>AI4Scholar API Key</label></h2>
          <div className="sd-key-status">
            <span aria-live="polite"><span className="sd-status-dot" aria-hidden="true" data-ready={c?.configured}/>{keyStatus(state)}</span>
            <button type="button" className="sd-icon-button" disabled={state.loading} aria-label="刷新状态" title="刷新状态" onClick={() => void controller.attach()}><RefreshIcon size={14}/></button>
          </div>
        </div>
        <a className="sd-button sd-button-primary" href="https://ai4scholar.net/?src=dsh_plotfig" target="_blank" rel="noopener noreferrer"
          title="前往 AI4Scholar 首页，登录后在「开放平台」创建密钥">获取密钥<span aria-hidden="true">↗</span></a>
      </div>
      <form className="sd-key-row" aria-busy={state.keyBusy} onSubmit={async e => {
        e.preventDefault()
        if (await controller.saveKey(key)) setKey('')
      }}>
        <input id={keyId} type="password" autoComplete="off" spellCheck={false} placeholder="sk-user-…" aria-describedby={keyId + '-note'}
          value={key} readOnly={state.keyBusy} onChange={e => setKey(e.target.value)}/>
        <button type="submit" className="sd-button" disabled={!key.trim() || state.keyBusy}>{state.keyBusy && key ? '保存中…' : '保存'}</button>
      </form>
      <p className="sd-settings-note" id={keyId + '-note'}>已有 API Key 可继续使用，无需网页登录。登录后优先使用账号；密钥与 Ai4Scholar 共享。</p>
      {c?.configured && <div className="sd-settings-actions">
        <button type="button" className="sd-button" disabled={state.keyBusy} onClick={() => void controller.removeKey()}>移除密钥</button>
      </div>}
    </fieldset></details>
    <footer className="sd-settings-footer">
      <details>
        <summary>积分说明<ChevronIcon size={13}/></summary>
        <p>生图和编辑使用 AI4Scholar 积分。分层先预留最高积分，再按实际交付的图片结算。</p>
      </details>
      {c?.version && <span>版本 {c.version}</span>}
    </footer>
  </section>
}
/** Main panel: gallery and settings; conversation canvases reopen their native Session. */
export function Workspace({ controller, openConversation, conversation, openPluginManager }: {
  controller: Controller; openConversation(id: string): boolean; conversation(id: string): ConversationActions
  openPluginManager?: (() => void) | undefined
}) {
  const state = useSyncExternalStore(controller.subscribe, controller.getSnapshot)
  const [open, setOpen] = useState<string | undefined>(), [settings, setSettings] = useState(false)
  const [assistantOpen, setAssistantOpen] = useState(true)
  const assistantPanel = useRef<HTMLElement>(null), assistantToggle = useRef<HTMLButtonElement>(null)
  const assistantPanelId = useId()
  const workspaceBody = useRef<HTMLDivElement>(null)
  const compactWorkspace = () => {
    const width = workspaceBody.current?.getBoundingClientRect().width
    return !!width && width <= ASSISTANT_OVERLAY_WIDTH
  }
  useLayoutEffect(() => {
    const body = workspaceBody.current
    if (!body || typeof ResizeObserver === 'undefined') return
    let compact = compactWorkspace()
    const observer = new ResizeObserver(() => {
      const next = compactWorkspace()
      // Only close on the transition. The user can still explicitly open the dock.
      if (next && !compact) setAssistantOpen(false)
      compact = next
    })
    observer.observe(body)
    return () => observer.disconnect()
  }, [])
  const [homeSession, setHomeSession] = useState(() => BOARD_PREFIX + crypto.randomUUID())
  const [library, setLibrary] = useState(false)
  const [launch, setLaunch] = useState<ResearchToolId>()
  const [templatePicker, setTemplatePicker] = useState(false), [templateComposition, setTemplateComposition] = useState<string>()
  const homeInput = useRef<HTMLDivElement>(null)
  const galleryScroll = useRef<HTMLDivElement>(null), scrollPositions = useRef({ recent: 0, all: 0 })
  useLayoutEffect(() => {
    if (galleryScroll.current) galleryScroll.current.scrollTop = scrollPositions.current[library ? 'all' : 'recent']
  }, [library, open, settings])
  useLayoutEffect(() => {
    const panel = assistantPanel.current
    if (!panel) return
    // Keep the dock mounted for the exit transition and preserve its draft,
    // scroll and model picker state, but remove hidden controls from keyboard use.
    if (!assistantOpen && panel.contains(document.activeElement)) assistantToggle.current?.focus()
    panel.inert = !assistantOpen
  }, [assistantOpen, open, settings])
  useEffect(() => { void controller.attach() }, [controller])
  // The list changes while conversations generate; refresh it while it is on screen.
  useEffect(() => {
    if (open || settings) return
    const timer = setInterval(() => { if (document.visibilityState !== 'hidden') void controller.attach() }, 3000)
    return () => clearInterval(timer)
  }, [controller, open, settings])
  const c = state.catalog, canvases = c?.canvases ?? []
  const current = canvases.find(x => x.sessionId === open)
  const openNew = (id: string, tool?: ResearchToolId, compositionId?: string) => {
    controller.assistant(id).setOptions(controller.assistant(homeSession).getSnapshot().options)
    setTemplateComposition(compositionId); setLaunch(tool); setSettings(false); setAssistantOpen(!compactWorkspace()); setOpen(id)
  }
  const start = (tool: ResearchToolId) => openNew(BOARD_PREFIX + crypto.randomUUID(), tool)
  const create = () => start('generate')
  const selectHomeTool = (tool: ResearchToolId) => {
    if (tool === 'generate') {
      homeInput.current?.querySelector('textarea')?.focus()
      controller.notify(ILLUSTRATION_PROMPT_HINT)
    } else start(tool)
  }
  const openCanvas = (id: string) => {
    setTemplateComposition(undefined); setLaunch(undefined); setAssistantOpen(!compactWorkspace())
    try { if (isBoard(id) || !openConversation(id)) setOpen(id) }
    catch (error) { controller.notify(error instanceof Error ? error.message : '无法打开原对话') }
  }
  const heading = settings ? 'PlotFig 设置' : open ? current?.title ?? (isBoard(open) ? '新画布' : '画布') : library ? '全部画布' : 'PlotFig'
  const backLabel = (open || settings) && library ? '返回全部画布' : '返回首页'
  const back = () => {
    if (open || settings) { setOpen(undefined); setSettings(false); setAssistantOpen(false) } else setLibrary(false)
    void controller.attach()
  }
  return <main className="sd sd-workspace">
    <div className="sd-workspace-body" ref={workspaceBody} onKeyDown={event => {
      if (event.key !== 'Escape' || !assistantOpen || !assistantPanel.current || !compactWorkspace()) return
      if (event.defaultPrevented || event.nativeEvent.isComposing || event.currentTarget.querySelector('[role="dialog"],[role="menu"]')) return
      event.preventDefault()
      setAssistantOpen(false)
      assistantToggle.current?.focus({ preventScroll: true })
    }}>
      <div className="sd-workspace-content">
        <header className="sd-head">
          <div className="sd-title">
            {open || settings || library ? <button className="sd-icon-button" onClick={back} aria-label={backLabel} title={backLabel}><BackIcon/></button> : <Icon size={22}/>}
            <div className="sd-title-text">
              <strong>{heading}</strong>
              {open && !settings && <span className="sd-brand">{isBoard(open) ? '独立画布' : '对话画布'}{current && ` · ${current.count} 张`}</span>}
              {!open && library && !settings && <span className="sd-brand">{canvases.length} 个画布</span>}
            </div>
          </div>
          <div className="sd-head-actions">
            {!state.keyBusy && c?.configured && <AccountWallet source="plotfig" path={ROUTE} kind={c.keySource} state={state.auth} controller={controller.account}/>}
            {!open && !settings && c?.configured ? <button className="sd-button sd-button-primary" onClick={create}><NewIcon size={14}/>新建画布</button> : null}
            {!open && !settings && <UpdateCheck controller={controller} currentVersion={c?.version} openPluginManager={openPluginManager}/>}
            {!settings ? <button className="sd-icon-button" onClick={() => setSettings(true)} aria-label="设置" title="设置"><GearIcon/></button> : null}
            {open && isBoard(open) && !settings ? <button ref={assistantToggle} type="button" className="sd-assistant-launch" aria-pressed={assistantOpen} aria-expanded={assistantOpen} aria-controls={assistantPanelId} onClick={() => setAssistantOpen(value => !value)}><SparkIcon size={15}/>助手</button> : null}
          </div>
        </header>
        {settings ? <div className="sd-scroll"><Settings controller={controller}/></div>
      : open ? <CanvasView key={open} model={controller.canvas(open)} defaultSize={c?.defaultSize} conversation={isBoard(open) ? undefined : conversation(open)} initialTool={launch} initialCompositionId={templateComposition} assistant={isBoard(open) ? controller.assistant(open) : undefined} onAssistantRequested={() => setAssistantOpen(true)}/>
      : <div className="sd-scroll" key={library ? 'all' : 'home'} ref={galleryScroll} onScroll={e => { scrollPositions.current[library ? 'all' : 'recent'] = e.currentTarget.scrollTop }}>
        {c && !c.configured ? <div className="sd-alert sd-account-hint" role="status">
          <span>{canvases.length ? '已保存的画布可继续编辑和导出。' : '可用模板或上传图片，在本地编辑和导出。'}生成或拆分图层需登录或配置 API Key。</span>
          <button className="sd-button" type="button" onClick={() => setSettings(true)}>账号设置</button>
        </div> : null}
        {state.error ? <div className="sd-alert" role="alert">{state.error} <CreditHelp source="plotfig" error={state.error}/></div> : null}
        {state.message ? <div className="sd-alert" role="status">{state.message}</div> : null}
        {!library ? <section className="sd-research-home">
          <div className="sd-home-input" ref={homeInput}>
            <h1>想画些什么？</h1>
            <AssistantDock key={homeSession} variant="home" composerTools={<TemplateButton open={templatePicker} disabled={!c} onClick={() => setTemplatePicker(true)}/>} controller={controller} sessionId={homeSession} canvas={controller.canvas(homeSession)} onSubmitted={() => {
              setTemplateComposition(undefined); setLaunch(undefined); setOpen(homeSession); setAssistantOpen(true); setHomeSession(BOARD_PREFIX + crypto.randomUUID())
            }}/>
          </div>
          <nav className="sd-home-shortcuts" aria-label="常用工具"><ResearchTools compact onSelect={selectHomeTool}/></nav>
        </section> : null}
        <CanvasGallery controller={controller} catalog={c} library={library} showAll={() => setLibrary(true)} openCanvas={openCanvas}/>
      </div>}
      </div>
      {open && isBoard(open) && !settings ? <aside ref={assistantPanel} id={assistantPanelId} className="sd-workspace-assistant" data-open={assistantOpen} aria-hidden={!assistantOpen} aria-label="PlotFig 助手">
        <AssistantDock key={open} controller={controller} sessionId={open} canvas={controller.canvas(open)} onClose={() => setAssistantOpen(false)}/>
      </aside> : null}
    </div>
    {templatePicker ? <DiagramTemplates onClose={() => setTemplatePicker(false)} onCreate={async (id, palette) => {
      const session = BOARD_PREFIX + crypto.randomUUID(), composition = await controller.canvas(session).createTemplate(id, palette)
      openNew(session, undefined, composition.id); setTemplatePicker(false)
    }}/> : null}

  </main>
}
