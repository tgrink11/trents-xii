// Local preview only. Vercel serves the static files and api/ itself.
//   node dev-server.mjs            page works, the form answers "can't send email"
//   DRY_RUN=1 node dev-server.mjs  form succeeds; no lead is saved, no email is sent
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('.', import.meta.url))
const port = Number(process.env.PORT) || 3210
const types = { '.html': 'text/html; charset=utf-8', '.png': 'image/png', '.webp': 'image/webp', '.pdf': 'application/pdf', '.js': 'text/javascript' }

if (process.env.DRY_RUN) {
  process.env.RESEND_API_KEY ||= 're_dry_run'
  process.env.EMAIL_FROM ||= 'Dry Run <dry-run@example.com>'
  process.env.SITE_URL ||= `http://localhost:${port}`
  globalThis.fetch = async (url, init) => {
    console.log('[dry run] would call', String(url), '\n', init?.body)
    return new Response('{}', { status: 200 })
  }
}

const { default: handler } = await import('./api/request-report.js')

createServer(async (req, res) => {
  const path = new URL(req.url, 'http://localhost').pathname
  if (path === '/api/request-report') {
    let raw = ''
    for await (const chunk of req) raw += chunk
    const shim = {
      setHeader: (k, v) => res.setHeader(k, v),
      status(code) { res.statusCode = code; return this },
      json(body) { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(body)) },
    }
    return handler({ method: req.method, headers: req.headers, body: raw }, shim)
  }
  const file = normalize(join(root, path === '/' ? 'index.html' : path))
  if (!file.startsWith(root) || /dev-server|\.env|[\\/]api[\\/]/.test(file)) { res.statusCode = 404; return res.end('Not found') }
  try {
    const data = await readFile(file)
    res.setHeader('Content-Type', types[extname(file)] || 'application/octet-stream')
    res.end(data)
  } catch { res.statusCode = 404; res.end('Not found') }
}).listen(port, () => console.log(`http://localhost:${port}`))
