import { metric } from '@vercel/functions'
import { ageFinding, BadLink, check, grade } from '../../src/engine/check.js'
import { age, follow } from '../../src/engine/probe.js'

const hits = new Map<string, { n: number; at: number }>()
/** Forty checks a minute for each address, counted separately by each running server. */
function tooMany(req: Request) {
  const ip = req.headers.get('x-forwarded-for')?.split(',')[0].trim() ?? 'local', now = Date.now(), h = hits.get(ip); if (hits.size > 5000) hits.clear()
  if (!h || now - h.at > 60000) { hits.set(ip, { n: 1, at: now }); return false } return ++h.n > 40
}
const HEAD = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'content-type', 'access-control-allow-methods': 'GET, POST, OPTIONS', 'cache-control': 'no-store' }
const send = (body: unknown, status = 200) => Response.json(body, { status, headers: HEAD })

async function scan(url: unknown, wantFollow: boolean) {
  if (typeof url !== 'string' || url.length > 4000) return send({ error: 'Send a link of up to 4,000 characters as "url".' }, 400)
  try {
    const t = Date.now(), c = check(url), [a, trail] = await Promise.all([c.ip || c.platform ? null : age(c.name), wantFollow || c.shortener ? follow(c.url) : null]), young = c.popular ? null : ageFinding(a?.days ?? null), findings = young ? [...c.findings, young].sort((x, y) => y.points - x.points) : c.findings
    const end = trail?.done && trail.hops.length > 1 ? (() => { try { const e = check(trail.end); return { url: e.url, name: e.name, riskScore: e.score, verdict: e.verdict, reasons: e.findings } } catch { return null } })() : null, g = grade(findings)
    metric('url_shield.scan_ms', Date.now() - t, { verdict: g.verdict, followed: trail ? 'yes' : 'no' })
    return send({ url: c.url, domain: c.name, riskScore: g.score, verdict: g.verdict, reasons: findings, imitates: c.brand ?? null, age: a, redirectChain: trail?.hops ?? null, destination: end })
  } catch (e) { if (e instanceof BadLink) return send({ error: e.message }, 400); console.error('scan failed', e instanceof Error ? e.message : e); return send({ error: 'The check failed. Try again.' }, 500) }
}
export async function POST(req: Request) { if (tooMany(req)) return send({ error: 'Too many checks. Wait a minute.' }, 429); const b = (await req.json().catch(() => null)) as { url?: unknown; follow?: unknown } | null; return scan(b?.url, b?.follow === true) }
export async function GET(req: Request) { if (tooMany(req)) return send({ error: 'Too many checks. Wait a minute.' }, 429); const q = new URL(req.url, 'http://x').searchParams; return scan(q.get('url'), q.get('follow') === 'true') }
export function OPTIONS() { return new Response(null, { status: 204, headers: HEAD }) }
