import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'
/** Runs the API next to the page during development. */
const api = (): Plugin => ({ name: 'api', configureServer(s) { s.middlewares.use('/api/v1/scan', async (req, res) => {
  const body = await new Promise<string>(ok => { let d = ''; req.on('data', c => (d += c)); req.on('end', () => ok(d)) }), m = (await s.ssrLoadModule('/api/v1/scan.ts')) as Record<string, (r: Request) => Response | Promise<Response>>, f = m[req.method ?? 'GET']
  if (!f) { res.statusCode = 405; return res.end() }
  const r = await f(new Request('http://localhost' + (req.originalUrl ?? ''), { method: req.method, ...(req.method === 'POST' && { body }) })); res.statusCode = r.status; r.headers.forEach((v, k) => res.setHeader(k, v)); res.end(await r.text())
}) } })
export default defineConfig({ plugins: [react(), api()], build: { chunkSizeWarningLimit: 900 } })
