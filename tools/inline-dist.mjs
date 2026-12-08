/* Inline the built JS and CSS into dist/index.html so the reports open
   directly from disk, without a server. Run after `vite build`. */
import { readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'

const dist = path.resolve('dist')
const html = await readFile(path.join(dist, 'index.html'), 'utf8')

const scriptPattern = /<script type="module" crossorigin src="\.?([^"]+)"><\/script>/
const stylePattern = /<link rel="stylesheet" crossorigin href="\.?([^"]+)">/

const scriptMatch = html.match(scriptPattern)
const styleMatch = html.match(stylePattern)

if (!scriptMatch || !styleMatch) {
  throw new Error('Could not find the bundled script and stylesheet in dist/index.html')
}

const scriptPath = path.join(dist, scriptMatch[1].replace(/^\//, ''))
const stylePath = path.join(dist, styleMatch[1].replace(/^\//, ''))
const script = await readFile(scriptPath, 'utf8')
const style = await readFile(stylePath, 'utf8')

const inlined = html
  .replace(stylePattern, () => `<style>${style}</style>`)
  .replace(scriptPattern, () => `<script type="module">${script}</script>`)

await writeFile(path.join(dist, 'index.html'), inlined)
console.log(`inlined ${path.relative(process.cwd(), scriptPath)} and ${path.relative(process.cwd(), stylePath)} into dist/index.html`)
