import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

// Resolve exclusively from the clean installation, never the development tree.
if (!process.argv[2]) throw new Error('Pass the isolated installation directory.')
const installed = createRequire(resolve(process.argv[2], 'package.json'))
const plugin = await import(pathToFileURL(installed.resolve('dsh-plotfig')).href)
assert.equal(plugin.name, 'seedream')
assert.equal(typeof plugin.apply, 'function')
assert.equal(plugin.Config().defaultSize, '2K')
assert.ok(installed.resolve('dsh-plotfig/client').endsWith('lib/client.js'))
const packageRoot = dirname(installed.resolve('dsh-plotfig/package.json'))
assert.deepEqual(readFileSync(resolve(packageRoot, 'source-build/pnpm-lock.yaml.txt')), readFileSync(new URL('../pnpm-lock.yaml', import.meta.url)))

// Exercise the prebuilt decoder with install scripts disabled, as in Harness.
const { Transformer } = installed('@napi-rs/image')
const { PNG } = installed('pngjs')
const webp = Buffer.from('UklGRh4AAABXRUJQVlA4TBEAAAAvE0ADEAdQpPJUq4CBiOh/AAA=', 'base64')
const png = PNG.sync.read(Buffer.from(await new Transformer(webp).png()))
assert.equal(png.width, 20)
assert.equal(png.height, 14)
assert.equal(png.data[3], 128)
console.log(`Installed PlotFig ${plugin.VERSION}: entry points and native WebP conversion passed on ${process.version}.`)
