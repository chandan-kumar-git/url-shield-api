import { describe, expect, it } from 'vitest'
import { ageFinding, BadLink, check, differs, edits, links, mismatch, readable } from '../src/engine/check'
import { follow, isPublic } from '../src/engine/probe'
import { GET, POST } from '../api/v1/scan'
const ids = (u: string) => check(u).findings.map(f => f.id)

describe('reading a link', () => {
  it('finds the name that owns the site', () => { expect(check('https://paypal.com.secure.evil.co.uk/x').name).toBe('evil.co.uk'); expect(check('https://a.b.irctc.co.in').name).toBe('irctc.co.in'); expect(check('https://shop.github.io').name).toBe('shop.github.io') })
  it('is not fooled by text before an @', () => { const c = check('https://paypal.com@evil.example/'); expect(c.name).toBe('evil.example'); expect(c.findings[0].id).toBe('user') })
  it('stays quiet on real sites', () => { for (const u of ['https://www.paypal.com/signin', 'https://www.amazon.in/gp/css', 'https://accounts.google.co.uk/login', 'https://login.microsoftonline.com', 'https://www.irctc.co.in/nget/train-search', 'https://en.wikipedia.org/wiki/Phishing']) expect(check(u).verdict, u).toBe('none') })
  it.each([['https://paypa1.example', 'fake'], ['https://rnicrosoft.example', 'fake'], ['https://facebok.example', 'fake'], ['https://instagram-login.example', 'brand'], ['https://paypal.com.evil.example', 'brand'], ['https://roblox.zz', 'ending'], ['http://192.168.4.4/x', 'ip'], ['https://bit.ly/abc', 'short'], ['https://free-gift.top', 'tld'], ['https://x.example:8443', 'port'], ['https://x.example/setup.exe', 'file'], ['https://a.pages.dev', 'platform']])('flags %s as %s', (u, id) => expect(ids(u)).toContain(id))
  it('spots letters from two alphabets', () => { const c = check('https://xn--pypal-4ve.example'); expect(c.host).toBe('pаypal.example'); expect(c.findings.map(f => f.id)).toEqual(expect.arrayContaining(['fake', 'script'])); expect(readable('xn--mnchen-3ya.de')).toBe('münchen.de') })
  it('marks exactly the letters that do not fit', () => { expect(differs('paypa1', 'paypal')).toEqual([5]); expect(mismatch('paypa1-login', 'paypa1', 'paypal')).toEqual([5, 6, 7, 8, 9, 10, 11]); expect(mismatch('mypaypal', 'mypaypal', 'paypal')).toEqual([0, 1]); expect(mismatch('evil', 'paypal', 'paypal')).toEqual([0, 1, 2, 3]) })
  it('counts swapped neighbours as one edit', () => { expect(edits('payapl', 'paypal')).toBe(1); expect(edits('google', 'google')).toBe(0) })
  it('accepts defanged links and refuses other kinds', () => { expect(check('hxxps://evil[.]example/a').name).toBe('evil.example'); for (const u of ['', 'javascript:alert(1)', 'mailto:a@b.co', 'hello', 'http://']) expect(() => check(u), u).toThrow(BadLink) })
  it('pulls every link out of a message', () => { expect(links('Your parcel: https://a.example/x. Or visit http://b.example/y!')).toEqual(['https://a.example/x', 'http://b.example/y']); expect(links('pay at evil-shop.com/now today')).toEqual(['evil-shop.com/now']); expect(links('no links here')).toEqual([]) })
  it('weighs the age of a name', () => { expect(ageFinding(3)!.points).toBe(30); expect(ageFinding(90)!.points).toBe(15); expect(ageFinding(900)).toBeNull(); expect(ageFinding(null)).toBeNull() })
})
describe('following a link', () => {
  const map: Record<string, string | null> = { 'https://a.test/': '/b', 'https://a.test/b': 'https://c.test/', 'https://c.test/': null, 'https://l.test/': 'https://l.test/' }, step = async (u: URL) => ({ status: map[u.href] ? 302 : 200, next: map[u.href] })
  it('reports each stop', async () => { const r = await follow('https://a.test/', step); expect(r.hops.map(h => h.url)).toEqual(['https://a.test/', 'https://a.test/b', 'https://c.test/']); expect(r.done).toBe(true) })
  it('stops on loops and after eight steps', async () => { expect((await follow('https://l.test/', step)).hops.at(-1)!.note).toContain('Loops'); let n = 0; expect((await follow('https://x.test/', async () => ({ status: 302, next: `/${n++}` }))).hops).toHaveLength(9) })
  it.each(['127.0.0.1', '10.1.2.3', '169.254.169.254', '::1', '::ffff:192.168.0.1', 'fd00::1', '0.0.0.0', '100.64.0.1'])('treats %s as private', ip => expect(isPublic(ip)).toBe(false))
  it.each(['http://127.0.0.1/', 'http://2130706433/', 'http://[::1]/', 'http://0x7f.1/', 'http://localhost/'])('never connects to %s', async u => { const r = await follow(u); expect(r.done).toBe(false); expect(r.hops[0].status).toBeNull(); expect(r.hops[0].note).toContain('private') })
})
describe('API', () => {
  const post = (b: unknown) => POST(new Request('http://x/v1/scan', { method: 'POST', body: JSON.stringify(b) }))
  it('answers with a verdict and reasons', async () => { const r = await post({ url: 'http://192.0.2.7/login' }), j = await r.json(); expect(r.status).toBe(200); expect(j.verdict).toBe('danger'); expect(j.reasons[0].id).toBe('ip'); expect(j.redirectChain).toBeNull() })
  it('explains bad requests', async () => { expect((await post({})).status).toBe(400); expect((await post({ url: 'ftp://x.example' })).status).toBe(400); expect((await GET(new Request('http://x/v1/scan'))).status).toBe(400) })
  it('limits each address', async () => { let last = 200; for (let i = 0; i < 45; i++) last = (await POST(new Request('http://x/', { method: 'POST', headers: { 'x-forwarded-for': '203.0.113.9' }, body: '{}' }))).status; expect(last).toBe(429) })
})
