import { build } from 'esbuild'
import { mkdir, readFile, writeFile } from 'node:fs/promises'

const { name } = JSON.parse(await readFile(new URL('./package.json', import.meta.url)))
await mkdir('dist', { recursive: true })
const { outputFiles } = await build({
  entryPoints: ['src/client.jsx'],
  bundle: true,
  external: ['react'],
  format: 'cjs',
  target: 'chrome130',
  write: false,
})
await writeFile('dist/client.js', 'window.__ModuleLoader__.load({id:' + JSON.stringify(name) +
  ',factory(require){const module={exports:{}};\n' + outputFiles[0].text + '\nreturn module.exports;}});\n')

await build({
  entryPoints: { demo: 'upstream/src/main.tsx' },
  outdir: 'dist',
  bundle: true,
  format: 'iife',
  jsx: 'automatic',
  minify: true,
  target: 'chrome130',
  define: { 'process.env.NODE_ENV': '"production"' },
  loader: { '.module.css': 'local-css', '.woff2': 'dataurl', '.woff': 'dataurl', '.ttf': 'dataurl' },
})
const html = await readFile('upstream/src/index.html', 'utf8')
await writeFile('dist/demo.html', html.replace('</head>', '<link rel="stylesheet" href="./demo.css"><script defer src="./demo.js"></script></head>'))
