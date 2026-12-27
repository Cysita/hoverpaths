import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'

const html = await readFile(new URL('./transit.html', import.meta.url))
const server = createServer((req, res) => {
  if (req.url !== '/') return res.writeHead(404).end()
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(html)
})
server.listen(4173, '127.0.0.1', () => {
  console.log('Example at http://127.0.0.1:4173/ · Ctrl+C to stop')
})
