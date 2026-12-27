import { createServer } from 'node:http'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'

// No CDN or generated files. Compile the optional example in memory on start.
const { outputFiles } = await build({
  entryPoints: [fileURLToPath(new URL('./menu.jsx', import.meta.url))],
  bundle: true, write: false, jsx: 'automatic', define: { 'process.env.NODE_ENV': '"production"' }
})
const page = `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Hoverpaths · Base UI example</title>
<link rel="icon" href="data:,">
<style>
  body{margin:10vh auto;width:min(620px,92%);background:#f6f7fa;color:#192338;font:16px/1.5 system-ui,sans-serif}
  h1{margin-bottom:0;letter-spacing:-.04em}p{color:#58667c;margin:8px 0 24px}
  button,[role=menuitem]{font:inherit;cursor:pointer;padding:0 14px;height:44px;border-radius:7px}
  button{background:#332a78;color:white;border:0}
  [role=menu]{background:white;padding:5px;border:1px solid #dde2ed;border-radius:12px;box-shadow:0 4px 18px #2339680f}
  [role=menuitem]{display:flex;align-items:center;justify-content:space-between;width:160px}
  [data-highlighted],[data-popup-open][role=menuitem]{background:#edeaff;color:#4930b8}
</style>
<h1>Artwork menu</h1>
<p>Open the menu. Move from Export as to PDF, then try switching to Copy as.</p>
<div id="app"></div>
<script src="/menu.js"></script>
</html>`

createServer((req, res) => {
  if (req.url === '/') return res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(page)
  if (req.url === '/menu.js') return res.writeHead(200, { 'Content-Type': 'text/javascript' }).end(outputFiles[0].contents)
  res.writeHead(404).end()
}).listen(4174, '127.0.0.1', () => console.log('Base UI example at http://127.0.0.1:4174/ · Ctrl+C to stop'))
