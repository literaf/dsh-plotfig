// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import { AccountWallet, CreditHelp } from '../src/account/Wallet.js'
import { AccountPanel } from '../src/account/Panel.js'
import type { AccountController, AccountUI } from '../src/account/client.js'

const source = 'plotfig'
it('uses the active account once, keeps links credential-free and handles shortages without an automatic retry', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const node = document.createElement('div'), root = createRoot(node)
  const credits = vi.fn()
  const controller = { credits } as unknown as AccountController
  const state: AccountUI = { busy: false, view: { available: true, status: 'signed_in', account: { id: 'private-id', email: 'reader@test.invalid' }, credits: 0 } }
  const draw = (error: string) => act(async () => root.render(<>
    <AccountWallet source={source} path="/unused" controller={controller} state={{ ...state }} kind="account"/>
    <AccountPanel source={source} state={state} controller={controller}/>
    <div role="alert"><CreditHelp source={source} error={error}/></div>
  </>))
  try {
    await draw('连接失败')
    expect(node.querySelector('[role="alert"] a')).toBeNull()
    await draw('积分不足')
    expect(credits).toHaveBeenCalledOnce()
    expect(node.querySelector('.ai4s-wallet')?.textContent).toContain('0.00 积分')
    expect(node.textContent).toContain('可用积分：0.00')
    const status = () => node.querySelector('.ai4s-wallet [role="status"]')?.textContent
    expect(status()).toBe('积分已用完')
    state.view!.credits = 9.99
    await draw('')
    expect(status()).toBe('余额较低')
    expect(node.querySelector('.ai4s-wallet a[href*="/pricing?"]')?.textContent).toBe('购买积分')
    expect(node.querySelector('.ai4s-wallet a[href*="apiTab=redeem"]')?.textContent).toBe('兑换积分')
    state.view!.credits = 10
    await draw('')
    expect(status()).toBeUndefined()
    expect(node.querySelectorAll('.ai4s-wallet a')).toHaveLength(1)
    delete state.view!.credits
    await draw('')
    expect(status()).toBeUndefined()
    expect(credits).toHaveBeenCalledOnce()
    state.view!.credits = 75634.76760202
    await draw('积分不足')
    expect(node.querySelector('.ai4s-wallet')?.textContent).toContain('75,634.77 积分')
    expect(node.textContent).toContain('可用积分：75,634.77')
    expect(state.view!.credits).toBe(75634.76760202)
    expect(node.querySelectorAll('[role="alert"] a')).toHaveLength(2)
    const links = Array.from(node.querySelectorAll('a'), a => a.href)
    expect(new Set(links)).toEqual(new Set([
      'https://ai4scholar.net/pricing?src=dsh_' + source,
      'https://ai4scholar.net/research?view=api&apiTab=redeem&src=dsh_' + source,
      'https://ai4scholar.net/community?src=dsh_' + source,
    ]))
    expect(node.textContent).not.toContain('100 积分')
    await act(async () => node.querySelector<HTMLButtonElement>('.ai4s-wallet button')!.click())
    expect(credits).toHaveBeenCalledTimes(2)
  } finally { await act(async () => root.unmount()); vi.unstubAllGlobals() }
})
