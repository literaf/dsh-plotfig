import { AccountWallet } from '../account/Wallet.js'
import { AccountController, createAccountRequest } from '../account/client.js'
import { ROUTE } from '../shared/types.js'
import type { ComponentType } from 'react'
import { useEffect, useSyncExternalStore } from 'react'
import type { ClientContext, SessionId } from '@deepseek-ai/dsh-client-runtime/client'
import type { CommandResult } from '@deepseek-ai/dsh-commands/types'
import { Controller } from './controller.js'
import type { PluginUpdateManager } from './plugin-update.js'
import { resolveCredentialsPort } from './credentials-port.js'
import { Workspace, Settings, Icon, keyStatus } from './Workspace.js'
import { CanvasView } from './Canvas.js'
import { installStyles } from './styles.js'
import { conversationActions } from './handoff.js'
import { registerImageReferenceSource } from './native-references.js'
import type { ReferenceService } from './native-references.js'
import { ConversationReferences } from './ConversationReferences.js'
import type { ConversationReferenceProps } from './ConversationReferences.js'
import { CanvasNavigation, showCanvas } from './navigation.js'
import type { SidebarRight } from './navigation.js'
import { PANEL, TAB_ID, TAB_KIND } from '../shared/types.js'

declare module '@deepseek-ai/cordis' {
  interface Events {
    'command/executed'(sessionId: SessionId, name: string, result: CommandResult): void
  }
}

export const inject = ['slots']
interface Slots {
  inject(name: string, callback: () => () => void): () => void
  register<P extends object>(options: { name: string; key?: string; id?: string; order?: number; label?(): string }, component: ComponentType<P>): () => void
}
/** The 0.2.2 right Sidebar faces, typed locally so older hosts need nothing from them. */
interface TabRegistry { register(definition: { id: string; kind: string; keepMounted?: boolean; priority?: 'extension'; title(address: string): string; guide?: Array<{ id: string; order: number; title(): string; description?(): string; icon?: ComponentType<object> }> }): () => void }
interface TabBodyProps { sessionId: string; useTabInfo(): { tab: { visible: boolean } } }
export function apply(ctx: ClientContext): void {
  const controller = new Controller(() => resolveCredentialsPort({ connection: ctx.get('connection'), remoteCredentials: ctx.get('remote.credentials') }))
  const account = new AccountController(state => controller.setAccount(state), createAccountRequest(`${ROUTE}/account`), () => { void controller.attach() })
  controller.account = account
  account.watch()
  ctx.effect(() => () => account.dispose(), 'ai4scholar: shared login state')
  ctx.inject(['remote.pluginManager', 'remoteAccess'], child => {
    const manager = child.get('remote.pluginManager' as never) as PluginUpdateManager | undefined
    const access = child.get('remoteAccess' as never) as { whenAccess(action: string, setup: () => () => void): void } | undefined
    if (typeof manager?.updateBundle === 'function' && typeof manager.listBundles === 'function') {
      access?.whenAccess('pluginManager/updateBundle', () => {
        controller.updateManager = manager
        return () => { delete controller.updateManager }
      })
    }
  })
  ctx.effect(() => installStyles(), 'seedream: styles')
  ctx.effect(() => () => controller.dispose(), 'seedream: state')
  const slots = ctx.slots as unknown as Slots
  ctx.inject(['inputTriggers'], child => {
    const service = child.get('inputTriggers' as never) as ReferenceService | undefined
    if (typeof service?.registerSource !== 'function') return
    child.effect(() => registerImageReferenceSource(ctx, service), 'seedream: image references')
    child.effect(() => slots.inject('conversation.input.dock', () => slots.register({ name: 'conversation.input.dock', id: 'plotfig-image-references', order: 40 },
      (props: ConversationReferenceProps) => <ConversationReferences {...props} ctx={ctx}/>)), 'seedream: image reference cards')
  })
  const navigation = new CanvasNavigation(ctx)
  ctx.effect(() => () => navigation.dispose(), 'seedream: navigation')
  const Root = () => {
    const manager = ctx.get('pluginNavigation' as never) as { openBundle(name: string): void } | undefined
    return <Workspace controller={controller} openConversation={id => navigation.open(id)} conversation={id => conversationActions(ctx, id)}
      openPluginManager={manager?.openBundle ? () => manager.openBundle('dsh-plotfig') : undefined}/>
  }
  slots.inject('main', () => slots.register({ name: 'main', key: PANEL }, Root))
  slots.inject('sidebar.panellist', () => slots.register({ name: 'sidebar.panellist', id: PANEL, order: 67, label: () => 'PlotFig' }, ({ size }: { size?: number }) => <Icon size={size ?? 16}/>))
  const Config = ({ view = 'page' }: { view?: 'summary' | 'page' }) => {
    const state = useSyncExternalStore(controller.subscribe, controller.getSnapshot)
    return <div className="sd" style={{ height: 'auto', overflow: 'visible' }}>{view === 'summary'
      ? <p style={{ margin: 0, color: 'var(--sd-muted)', fontSize: 12 }}>Ai4Scholar · {keyStatus(state)}</p>
      : <Settings controller={controller}/>}</div>
  }
  slots.inject('plugins.bundle.config', () => slots.register({ name: 'plugins.bundle.config', key: 'dsh-plotfig' }, Config))
  slots.inject('plugins.row.config', () => slots.register({ name: 'plugins.row.config', key: 'dsh-plotfig#seedream' }, Config))
  slots.inject('settings.section', () => slots.register({ name: 'settings.section', id: PANEL, order: 192, label: () => 'PlotFig' }, Config))
  // Per-conversation canvas as a right Sidebar tab, where the host provides one (Harness ≥ 0.2.2).
  ctx.inject(['sidebarRightTabs', 'sidebarRight'], child => {
    const tabs = child.get('sidebarRightTabs' as never) as unknown as TabRegistry
    const right = child.get('sidebarRight' as never) as unknown as SidebarRight
    child.effect(() => tabs.register({ id: TAB_ID, kind: TAB_KIND, keepMounted: true, priority: 'extension', title: () => 'PlotFig 画布',
      guide: [{ id: 'canvas', order: 60, title: () => 'PlotFig 画布', description: () => '在这个对话里生成和编辑图片', icon: () => <Icon size={16}/> }] }), 'seedream: tab type')
    const Body = ({ sessionId, useTabInfo }: TabBodyProps) => {
      const { tab } = useTabInfo()
      const state = useSyncExternalStore(controller.subscribe, controller.getSnapshot)
      return <div className="sd" style={{ height: '100%' }}>
        {tab.visible && !state.keyBusy && state.catalog?.configured && <div style={{ display: 'flex', justifyContent: 'flex-end', padding: '4px 14px' }}>
          <AccountWallet source="plotfig" path={ROUTE} kind={state.catalog.keySource} state={state.auth} controller={controller.account}/>
        </div>}
        <CanvasView key={sessionId} model={controller.canvas(sessionId)} active={tab.visible} defaultSize={state.catalog?.defaultSize} conversation={conversationActions(ctx, sessionId)}/>
      </div>
    }
    slots.inject('sidebar.right.pane.tab', () => slots.register({ name: 'sidebar.right.pane.tab', key: TAB_ID }, Body))
    /** Open the canvas tab in this Session and make sure the column is showing it. */
    const show = (sessionId: string) => showCanvas(right, sessionId)
    child.on('command/executed', (sessionId, name, result) => {
      if (name === 'plotfig' && result.kind === 'success') show(sessionId)
    })
    // Mounted in each conversation header: opens the canvas when that conversation starts a generation.
    const Open = ({ sessionId }: { sessionId: string }) => {
      const active = useSyncExternalStore(controller.subscribeActive, controller.getActive)
      const mounted = useSyncExternalStore(right.mounted.subscribe, right.mounted.getSnapshot)
      const running = active[sessionId] ?? []
      useEffect(() => controller.watchActive(), [])
      useEffect(() => {
        const fresh = running.filter(p => !controller.announced.has(p.key))
        if (!fresh.length || mounted !== sessionId) return
        try { if (show(sessionId)) fresh.forEach(p => controller.announced.add(p.key)) } catch { /* the host may not have adopted this Session yet */ }
        void controller.canvas(sessionId).refresh()
      }, [running, sessionId, mounted])
      return <button className="sd-header-button" data-running={running.length > 0 || undefined} title={running.length ? 'PlotFig 生成中，打开画布' : '打开 PlotFig 画布'} aria-label="打开 PlotFig 画布"
        onClick={() => { try { show(sessionId) } catch (error) { controller.notify(error instanceof Error ? error.message : '无法打开画布。') } }}><Icon size={16}/></button>
    }
    slots.inject('conversation.session.header.actions', () => slots.register({ name: 'conversation.session.header.actions', id: PANEL, order: 60 }, Open))
  })
  void controller.attach()
}
