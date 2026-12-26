import { parse } from 'tldts'
import { BRANDS, type Brand } from './brands.js'
import { POPULAR } from '../data/popular.js'

export type Part = 'scheme' | 'user' | 'sub' | 'name' | 'port' | 'path'
export interface Finding { id: string; part: Part; points: number; title: string; why: string; bit?: string }
export interface Anatomy { scheme: string; user: string; sub: string; name: string; port: string; path: string }
export type Verdict = 'none' | 'caution' | 'danger'
export interface Check { url: string; host: string; name: string; label: string; anatomy: Anatomy; findings: Finding[]; score: number; verdict: Verdict; brand?: { name: string; site: string; label: string; wrong: number[] }; shortener: boolean; platform: boolean; popular: boolean; ip: boolean }
export class BadLink extends Error {}

const SHORT = new Set('bit.ly tinyurl.com t.co goo.gl ow.ly is.gd buff.ly adf.ly bitly.com rb.gy shorturl.at rebrand.ly cutt.ly short.io bl.ink lnkd.in t.ly s.id v.gd tiny.cc qrco.de shorter.me dub.sh urlz.fr surl.li tr.ee g5.lu l.ead.me me-qr.com'.split(' '))
const ENDINGS = new Set('tk ml ga cf gq xyz top icu cyou click link sbs cfd bond rest quest buzz monster lol skin shop vip win loan cam hair beauty autos boats motorcycles zip mov cc ss help ink'.split(' '))
const BAIT = 'login logon signin sign-in verify verification verificar confirm secure security account update password passcode credential authenticate validation unlock suspend suspended limited urgent wallet recover recovery claim airdrop reward bonus gift support helpdesk billing invoice payment refund appeal webmail banking 2fa mfa kyc'.split(' ')
const PLATFORM = /(^|\.)(pages\.dev|workers\.dev|vercel\.app|netlify\.app|github\.io|gitbook\.io|blogspot\.com|web\.app|firebaseapp\.com|weebly\.com|weeblysite\.com|wixsite\.com|wixstudio\.com|webflow\.io|framer\.(app|website|ai)|glitch\.me|herokuapp\.com|onrender\.com|surge\.sh|repl\.co|replit\.app|craftum\.io|godaddysites\.com|square\.site|r2\.dev|sslip\.io|nip\.io|trycloudflare\.com|ngrok(-free)?\.(app|io|dev)|duckdns\.org|amplifyapp\.com|azurewebsites\.net|windows\.net|cpanel\.site|carrd\.co|notion\.site|typedream\.app|teachable\.com|zapier\.app|lovable\.app|systeme\.io|wasmer\.app|amplify\.app|cloudapp\.azure\.com|mystrikingly\.com)$/
const RUNS = /\.(exe|scr|apk|msi|bat|cmd|js|vbs|jar|iso|lnk|hta|dmg)$/i
// Characters that pass for another at a glance.
const ALIKE: Record<string, string> = { '0': 'o', '1': 'l', '3': 'e', '4': 'a', '5': 's', '7': 't', '8': 'b', '9': 'g', а: 'a', е: 'e', о: 'o', р: 'p', с: 'c', х: 'x', у: 'y', і: 'i', ѕ: 's', ԁ: 'd', ɡ: 'g', ı: 'i', ο: 'o', α: 'a', ν: 'v', κ: 'k', τ: 't' }
const fold = (s: string) => [...s.normalize('NFD').replace(/[\u0300-\u036f]/g, '')].map(c => ALIKE[c] ?? c).join('').replace(/rn/g, 'm').replace(/vv/g, 'w')
const loose = (s: string) => fold(s).replace(/i/g, 'l')

/** Edits between two words, counting a swap of neighbours as one. */
export function edits(a: string, b: string) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)] as number[]); for (let j = 0; j <= b.length; j++) d[0][j] = j
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) { d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + +(a[i - 1] !== b[j - 1])); if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1) }
  return d[a.length][b.length]
}
/** Positions in `a` that do not line up with `b`. */
export function differs(a: string, b: string) {
  const L = Array.from({ length: a.length + 1 }, () => Array(b.length + 1).fill(0) as number[]); for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) L[i][j] = a[i] === b[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1])
  const out: number[] = []; let i = 0, j = 0; while (i < a.length) { if (j < b.length && a[i] === b[j] && L[i][j] === L[i + 1][j + 1] + 1) { i++; j++ } else if (j < b.length && L[i][j + 1] >= L[i + 1][j]) j++; else out.push(i++) }
  return out
}
/** Letters of a site name that do not belong to the brand it copies. */
export function mismatch(label: string, token: string, key: string) {
  const all = [...label].map((_, i) => i), at = label.indexOf(token); if (at < 0) return label === key ? [] : all
  const inner = token === key || !token.includes(key) ? differs(token, key).map(i => i + at) : all.filter(i => i < at + token.indexOf(key) || i >= at + token.indexOf(key) + key.length)
  return [...new Set([...all.filter(i => i < at || i >= at + token.length), ...inner])].sort((a, b) => a - b)
}
/** Decodes one punycode label (RFC 3492). */
function puny(l: string) {
  if (!l.startsWith('xn--')) return l
  const s = l.slice(4), cut = s.lastIndexOf('-'), out = cut > 0 ? [...s.slice(0, cut)].map(c => c.charCodeAt(0)) : []; let n = 128, i = 0, bias = 72, p = cut > 0 ? cut + 1 : 0
  while (p < s.length) {
    const old = i; let w = 1
    for (let k = 36; ; k += 36) { if (p >= s.length) return l; const c = s.charCodeAt(p++), d = c < 58 ? c - 22 : c - 97, t = k <= bias ? 1 : k >= bias + 26 ? 26 : k - bias; i += d * w; if (d < t) break; w *= 36 - t }
    const len = out.length + 1; let q = old ? (i - old) >> 1 : Math.floor((i - old) / 700); q += Math.floor(q / len); let k = 0; for (; q > 455; k += 36) q = Math.floor(q / 35); bias = k + Math.floor((36 * q) / (q + 38)); n += Math.floor(i / len); i %= len; if (n > 0x10ffff) return l; out.splice(i++, 0, n)
  }
  return String.fromCodePoint(...out)
}
export const readable = (host: string) => host.split('.').map(puny).join('.')

/** Every link in a pasted message, in order. */
export function links(text: string): string[] {
  const t = text.trim(); if (!t) return []
  const clean = (u: string) => u.replace(/[)\]}>.,;:!?'"”’]+$/, ''), m = t.match(/\bhttps?:\/\/[^\s<>"]+/gi) ?? (/\s/.test(t) ? t.match(/\b(?:[a-z0-9-]+\.)+[a-z]{2,}(?:\/[^\s<>"]*)?/gi)?.filter(x => parse(x).isIcann || parse(x).isPrivate) : [t]) ?? []
  return [...new Set(m.map(clean))].slice(0, 12)
}
interface Hit { brand: Brand; how: 'fake' | 'inside' | 'ending'; token: string }
function brandHit(name: string, label: string, host: string): Hit | null {
  if (BRANDS.some(b => b.own.includes(name))) return null
  const left = host.slice(0, -name.length || undefined).replace(/\.$/, ''), own = label.split('-').filter(Boolean), rest = left.split(/[.-]/).filter(Boolean)
  for (const b of BRANDS) if (label === b.key) return b.any ? null : { brand: b, how: 'ending', token: label }
  for (const b of BRANDS) for (const t of [label, ...own, ...rest]) {
    if (t === b.key) return { brand: b, how: 'inside', token: t }
    if (t.length >= 4 && t !== b.key && (fold(t) === b.key || (b.key.length >= 5 && loose(t) === loose(b.key)))) return { brand: b, how: 'fake', token: t }
  }
  for (const b of BRANDS) if (!b.exact && b.key.length >= 6) for (const t of [label, ...own, ...rest]) {
    if (Math.abs(t.length - b.key.length) <= 1 && t[0] === b.key[0] && edits(fold(t), b.key) === 1) return { brand: b, how: 'fake', token: t }
    if (t.length > b.key.length && (fold(t).includes(b.key))) return { brand: b, how: 'inside', token: t }
  }
  return null
}

/** Reads a link without opening it. Points add up to a score out of 100. */
export function check(raw: string): Check {
  let s = raw.trim().replace(/\bhxxp/i, 'http').replace(/\[\.\]/g, '.').replace(/[\u200b-\u200f\u2060\ufeff]/g, ''); if (!s) throw new BadLink('Paste a link first.')
  const typed = /^[a-z][a-z0-9+.-]*:/i.exec(s); if (typed && !/^https?:/i.test(s) && !/^[^:/]+\.[^:/]+:\d+/.test(s)) throw new BadLink(`This checks web links that start with http or https, not “${typed[0]}”.`)
  if (!/^https?:/i.test(s)) s = 'https://' + s
  let u: URL; try { u = new URL(s) } catch { throw new BadLink('That does not read as a link. Check for missing or extra characters.') }
  const bare = u.hostname.replace(/^\[|\]$/g, '').replace(/\.$/, ''), p = parse(bare, { allowPrivateDomains: true }), ip = !!p.isIp
  if (!ip && !bare.includes('.')) throw new BadLink('That has no site name in it. Links look like example.com.')
  const host = readable(bare), name = ip ? host : readable(p.domain ?? bare), icann = readable(parse(bare).domain ?? bare), label = ip ? host : name.split('.')[0], sub = host === name ? '' : host.slice(0, -name.length - 1), platform = !ip && (PLATFORM.test(icann) || PLATFORM.test(host)), shortener = SHORT.has(name)
  const path = u.pathname + u.search + u.hash, f: Finding[] = [], add = (id: string, part: Part, points: number, title: string, why: string, bit?: string) => f.push({ id, part, points, title, why, bit })
  if (u.username || u.password) add('user', 'user', 45, 'Text before an @ sign', `Browsers ignore everything before the @. The real site is ${name}.`, u.username)
  if (ip) add('ip', 'name', 35, 'A number instead of a name', 'Real services almost never send links to a bare IP address.', host)
  // On a very well-known site only a misspelling of a brand is still worth a warning.
  const popular = !ip && !platform && !shortener && POPULAR.has(name), found = ip ? null : brandHit(name, label, host), hit = popular && found?.how !== 'fake' ? null : found; let brand: Check['brand']
  if (hit) {
    const { brand: b, how, token } = hit, inName = label.includes(token); brand = { name: b.name, site: b.own[0], label: b.key, wrong: mismatch(label, token, b.key) }
    if (how === 'fake') add('fake', inName ? 'name' : 'sub', 50, `Misspelled ${b.name}`, `“${token}” is made to pass for ${b.name}, whose site is ${b.own[0]}.`, token)
    else if (how === 'inside') add('brand', inName ? 'name' : 'sub', 40, `Uses the name ${b.name}`, `Anyone can put “${b.key}” in an address. ${b.name}’s site is ${b.own[0]}, and this is ${name}.`, token)
    else add('ending', 'name', 25, `${b.name} with a different ending`, `The known site is ${b.own[0]}. This is ${name}, which may belong to someone else.`, name)
  }
  if (!ip && /[^\x00-\x7f]/.test(host)) { const mixed = host.split('.').some(l => /[a-z]/.test(l) && /[^\x00-\x7f]/.test(l) && /\p{Script=Cyrillic}|\p{Script=Greek}/u.test(l)); add('script', 'name', mixed ? 40 : 10, mixed ? 'Letters from two alphabets' : 'Letters outside plain English', mixed ? 'Some letters look English but are not. This is a known way to copy a name.' : 'This is normal for many languages, but some letters can pass for English ones.', host) }
  if (platform) add('platform', 'name', 15, 'Page on a free hosting service', `Anyone can publish on ${icann} within minutes, so the ${icann.split('.')[0]} name says nothing about who made this page.`, icann)
  if (shortener) add('short', 'name', 20, 'Short link', 'The real destination is hidden. Follow it below to see where it ends.', name)
  const end = name.split('.').pop()!; if (!ip && !platform && !shortener && !popular && ENDINGS.has(end)) add('tld', 'name', 15, `Ends in .${end}`, 'This ending turns up in scams more often than most.', '.' + end)
  const baitIn = (x: string) => { const t = x.toLowerCase().split(/[^a-z0-9]+/); return BAIT.filter(w => t.includes(w) || (w.length > 6 && x.toLowerCase().includes(w))) }
  const known = popular || BRANDS.some(b => b.own.includes(name)), h1 = ip || known ? [] : baitIn(platform || sub ? host.slice(0, -end.length - 1) : label), h2 = baitIn(u.pathname)
  if (h1.length) add('bait', baitIn(label).length ? 'name' : 'sub', 20, 'Pressure words in the site name', `Real sites rarely put ${h1.slice(0, 2).map(w => `“${w}”`).join(' or ')} in their own name.`, h1[0])
  if (h2.length && !known) add('ask', 'path', platform || f.length ? 10 : 5, 'Asks you to act', `The address mentions ${h2.slice(0, 2).map(w => `“${w}”`).join(' and ')}. Reach the site another way before you type anything.`, h2[0])
  if (!ip && !popular && (label.match(/-/g)?.length ?? 0) >= 2) add('hyphens', 'name', 10, 'Several hyphens in the name', 'Long hyphenated names are cheap to register and common in throwaway sites.', label)
  if (sub.split('.').filter(x => x && x !== 'www').length >= 3) add('deep', 'sub', 10, 'Many parts before the name', `Only the last part, ${name}, says who owns the site.`, sub)
  if (/\d{4,}/.test(label) && !ip && !popular) add('digits', 'name', 10, 'A long number in the name', 'Generated names often carry numbers like this.', /\d{4,}/.exec(label)![0])
  if (u.protocol === 'http:' && typed) add('http', 'scheme', 10, 'Not encrypted', 'Anything you type could be read on the way.', 'http')
  if (u.port) add('port', 'port', 15, `Unusual port ${u.port}`, 'Public sites rarely need one.', ':' + u.port)
  if (RUNS.test(u.pathname)) add('file', 'path', 25, 'Downloads a program', 'Opening this kind of file runs code on your device.', RUNS.exec(u.pathname)![0])
  if (/=https?(:|%3a)/i.test(u.search)) add('nested', 'path', 5, 'A second link inside', 'It may send you on to another site.', 'http')
  return { url: u.href, host, name, label, anatomy: { scheme: u.protocol + '//', user: u.username ? decodeURIComponent(u.username) + (u.password ? ':…' : '') + '@' : '', sub: sub && sub + '.', name, port: u.port && ':' + u.port, path: path === '/' ? '' : path }, findings: f.sort((a, b) => b.points - a.points), ...grade(f), brand, shortener, platform, popular, ip }
}
export function grade(f: Finding[]): { score: number; verdict: Verdict } { const score = Math.min(100, f.reduce((a, x) => a + x.points, 0)); return { score, verdict: score >= 45 ? 'danger' : score >= 15 ? 'caution' : 'none' } }
/** A finding from the age of the name, once the registry has answered. */
export function ageFinding(days: number | null): Finding | null {
  if (days === null || days >= 180) return null
  return days < 30 ? { id: 'age', part: 'name', points: 30, title: `Registered ${days < 1 ? 'today' : `${days} day${days === 1 ? '' : 's'} ago`}`, why: 'Most scam sites are only days or weeks old.' } : { id: 'age', part: 'name', points: 15, title: `Registered ${Math.round(days / 30)} month${Math.round(days / 30) === 1 ? '' : 's'} ago`, why: 'This name is fairly new. Established services are usually years old.' }
}
