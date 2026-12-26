/** The lookups that need a server: how old a name is, and where a link leads. */
import { lookup } from 'node:dns/promises'
import http from 'node:http'
import https from 'node:https'
import ipaddr from 'ipaddr.js'

const AGENT = 'url-shield/2.0'
export interface Age { registered: string | null; days: number | null; registrar: string | null; note?: string }
let map: Promise<Map<string, string>> | null = null
const registries = () => (map ??= fetch('https://data.iana.org/rdap/dns.json', { signal: AbortSignal.timeout(6000) }).then(r => r.json()).then((d: { services: [string[], string[]][] }) => new Map(d.services.flatMap(([ends, urls]) => ends.map(e => [e, urls.find(u => u.startsWith('https:')) ?? urls[0]] as [string, string])))).catch(e => { map = null; throw e }))
/** Asks the registry, over RDAP, when a name was registered. */
export async function age(name: string): Promise<Age> {
  const none = (note: string): Age => ({ registered: null, days: null, registrar: null, note })
  try {
    const ascii = new URL('http://' + name).hostname, end = ascii.split('.').pop()!, base = (await registries()).get(end); if (!base) return none(`The .${end} registry does not publish dates.`)
    const r = await fetch(`${base.replace(/\/?$/, '/')}domain/${ascii}`, { headers: { accept: 'application/rdap+json', 'user-agent': AGENT }, signal: AbortSignal.timeout(7000) }); if (r.status === 404) return none('The registry has no record of this name.'); if (!r.ok) return none('The registry did not answer.')
    const d = (await r.json()) as { events?: { eventAction: string; eventDate: string }[]; entities?: { roles?: string[]; vcardArray?: [string, [string, unknown, string, unknown][]] }[] }, at = d.events?.find(e => e.eventAction === 'registration')?.eventDate, t = at ? Date.parse(at) : NaN, who = d.entities?.find(e => e.roles?.includes('registrar'))?.vcardArray?.[1]?.find(v => v[0] === 'fn')?.[3]
    return { registered: Number.isNaN(t) ? null : new Date(t).toISOString().slice(0, 10), days: Number.isNaN(t) ? null : Math.max(0, Math.floor((Date.now() - t) / 864e5)), registrar: typeof who === 'string' ? who : null, ...(Number.isNaN(t) && { note: 'The registry does not show a date.' }) }
  } catch { return none('The registry did not answer.') }
}
export interface Hop { url: string; status: number | null; note?: string }
export const isPublic = (ip: string) => { try { return ipaddr.process(ip).range() === 'unicast' } catch { return false } }
interface Step { status: number; next: string | null }
/** One HEAD request to an address that has already been checked, so the name cannot be pointed elsewhere in between. */
function head(u: URL, ip: string): Promise<Step> {
  return new Promise((ok, no) => {
    const v6 = ip.includes(':'), req = (u.protocol === 'https:' ? https : http).request(u, { method: 'HEAD', timeout: 6000, headers: { 'user-agent': AGENT, accept: '*/*' }, agent: false, lookup: ((_: string, o: { all?: boolean }, cb: (...a: unknown[]) => void) => (o?.all ? cb(null, [{ address: ip, family: v6 ? 6 : 4 }]) : cb(null, ip, v6 ? 6 : 4))) as never }, res => { res.resume(); ok({ status: res.statusCode ?? 0, next: res.headers.location ?? null }); req.destroy() })
    req.on('timeout', () => req.destroy(new Error('slow'))); req.on('error', no); req.end()
  })
}
/** Follows redirects without downloading any page. Private and unusual addresses are refused. */
export async function follow(start: string, step: (u: URL) => Promise<Step> = resolveAndHead): Promise<{ hops: Hop[]; end: string; done: boolean }> {
  const hops: Hop[] = [], seen = new Set<string>(); let at = start
  for (let i = 0; i < 8; i++) {
    let u: URL; try { u = new URL(at) } catch { return { hops, end: at, done: false } }
    if (!/^https?:$/.test(u.protocol)) { hops.push({ url: at, status: null, note: 'Opens an app instead of a site' }); return { hops, end: at, done: false } }
    if (seen.has(u.href)) { hops.push({ url: u.href, status: null, note: 'Loops back to itself' }); return { hops, end: u.href, done: false } }
    seen.add(u.href); u.username = u.password = ''
    try { const s = await step(u); hops.push({ url: u.href, status: s.status }); if (s.status < 300 || s.status >= 400 || !s.next) return { hops, end: u.href, done: true }; at = new URL(s.next, u).href } catch (e) { hops.push({ url: u.href, status: null, note: e instanceof Stop ? e.message : 'Did not answer' }); return { hops, end: u.href, done: false } }
  }
  hops.push({ url: at, status: null, note: 'Stopped after eight steps' }); return { hops, end: at, done: false }
}
export class Stop extends Error {}
async function resolveAndHead(u: URL) {
  if (u.port) throw new Stop('Not followed: unusual port')
  const bare = u.hostname.replace(/^\[|\]$/g, ''), all = ipaddr.isValid(bare) ? [{ address: bare }] : await lookup(bare, { all: true }).catch(() => { throw new Stop('This name leads nowhere') })
  if (!all.length || !all.every(a => isPublic(a.address))) throw new Stop('Not followed: private address')
  return head(u, all[0].address)
}
