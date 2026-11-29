import { mkdir, readFile, writeFile, rename, rm } from 'node:fs/promises'
import { dirname } from 'node:path'
import { randomUUID } from 'node:crypto'
import { isRecord, parseSize } from './shared/types.js'
export interface AssistantSelection { provider: string; model: string }
export interface Prefs { size: string; watermark: boolean; assistant?: AssistantSelection }
/** Workspace preferences changed from the settings card; plugin config supplies the initial values. */
export class Preferences {
  constructor(private readonly path: string, private readonly defaults: Prefs) {}
  async get(): Promise<Prefs> {
    try {
      const raw: unknown = JSON.parse(await readFile(this.path, 'utf8'))
      if (!isRecord(raw)) return { ...this.defaults }
      let size = this.defaults.size
      try { size = parseSize(raw.size, this.defaults.size) } catch { /* keep default */ }
      const assistant = normalizeAssistant(raw.assistant)
      return { size, watermark: typeof raw.watermark === 'boolean' ? raw.watermark : this.defaults.watermark, ...(assistant ? { assistant } : {}) }
    } catch { return { ...this.defaults } }
  }
  async set(patch: Partial<Prefs>): Promise<Prefs> {
    const current = await this.get()
    const next: Prefs = { ...current }
    if (patch.size !== undefined) next.size = patch.size
    if (patch.watermark !== undefined) next.watermark = patch.watermark
    if (patch.assistant !== undefined) {
      const assistant = normalizeAssistant(patch.assistant)
      if (!assistant) throw new Error('助手模型的提供方和模型要一起填。')
      next.assistant = assistant
    }
    const temp = `${this.path}.${randomUUID()}.tmp`
    await mkdir(dirname(this.path), { recursive: true, mode: 0o700 })
    try { await writeFile(temp, JSON.stringify(next, null, 2) + '\n', { mode: 0o600, flag: 'wx' }); await rename(temp, this.path) }
    finally { await rm(temp, { force: true }) }
    return next
  }
}

function normalizeAssistant(value: unknown): AssistantSelection | undefined {
  if (!isRecord(value) || typeof value.provider !== 'string' || typeof value.model !== 'string') return undefined
  const provider = value.provider.trim().slice(0, 200), model = value.model.trim().slice(0, 200)
  if (Boolean(provider) !== Boolean(model)) return undefined
  return { provider, model }
}
