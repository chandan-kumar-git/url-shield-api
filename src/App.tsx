import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ageFinding, BadLink, check, grade, links, type Check, type Part } from './engine/check'
import type { Age, Hop } from './engine/probe'
import measured from './data/measured.json'

const FAKE = 'https://paypa1-login.example/verify'
const TRY = [[FAKE, 'A copied name'], ['https://paypal.com@account-check.example/signin', 'A hidden destination'], ['https://www.irctc.co.in/nget/train-search', 'A real site']]
const SAY = { none: 'No warning signs found', caution: 'Be careful with this link', danger: 'Do not open this link' }
const PART: Record<Part, string> = { scheme: 'Start', user: 'Before the @', sub: 'Before the name', name: 'Site name', port: 'Port', path: 'After the name' }
const day = (d: string) => new Date(d + 'T00:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
const old = (d: number) => (d >= 730 ? `${Math.floor(d / 365.25)} years old` : d >= 60 ? `${Math.round(d / 30.4)} months old` : d === 1 ? '1 day old' : `${d} days old`)
const pct = (n: number, of: number) => `${Math.round((n / of) * 100)}%`
interface Reply { error?: string; age?: Age | null; redirectChain?: Hop[] | null; destination?: { url: string; name: string; riskScore: number; verdict: Check['verdict']; reasons: Check['findings'] } | null }
async function ask(url: string, follow: boolean): Promise<Reply> { const r = await fetch('/api/v1/scan', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ url, follow }), signal: AbortSignal.timeout(55000) }), j = (await r.json().catch(() => ({ error: 'The check did not answer. Try again.' }))) as Reply; if (!r.ok) throw new Error(j.error ?? 'The check did not answer. Try again.'); return j }

export function App() {
  const [text, setText] = useState(''), [many, setMany] = useState<string[]>([]), [c, setC] = useState<Check>(() => check(FAKE)), [err, setErr] = useState(''), [age, setAge] = useState<Age | null | 'busy'>(null), [trail, setTrail] = useState<Reply | null | 'busy'>(null), [trailErr, setTrailErr] = useState(''), [hot, setHot] = useState<Part | null>(null)
  const turn = useRef(0)
  const read = useCallback((url: string) => {
    let n: Check; try { n = check(url) } catch (e) { return setErr(e instanceof BadLink ? e.message : 'That link could not be read.') }
    const id = ++turn.current; setErr(''); setC(n); setTrail(null); setTrailErr(''); setAge(null)
    if (n.ip || n.platform || n.shortener) return
    // Only the site's name leaves the browser here, never the full link.
    setAge('busy'); ask(`https://${n.name}/`, false).then(r => { if (turn.current === id) setAge(r.age ?? null) }, () => { if (turn.current === id) setAge({ registered: null, days: null, registrar: null, note: 'The age check did not answer.' }) })
  }, [])
  useEffect(() => read(FAKE), [read])
  const submit = (t: string) => { const l = links(t); if (!l.length) return setErr('No link found in that. Paste a web address or a message that contains one.'); setMany(l.length > 1 ? l : []); read(l[0]) }
  const go = async () => { const id = turn.current; setTrail('busy'); setTrailErr(''); try { const r = await ask(c.url, true); if (turn.current === id) setTrail(r) } catch (e) { if (turn.current === id) { setTrail(null); setTrailErr(e instanceof Error && e.name !== 'TimeoutError' ? e.message : 'The check did not answer. Try again.') } } }
  const known = age && age !== 'busy' ? age : null, young = c.popular ? null : ageFinding(known?.days ?? null), findings = useMemo(() => (young ? [...c.findings, young].sort((a, b) => b.points - a.points) : c.findings), [c, young?.points, young?.title]), g = grade(findings)
  const a = c.anatomy, parts: [Part, string][] = [['scheme', a.scheme], ['user', a.user], ['sub', a.sub], ['name', a.name], ['port', a.port], ['path', a.path]], bad = new Set(findings.map(f => f.part)), m = measured
  return (
    <>
      <section className="bench">
        <header><a className="brand" href="/"><img src="/icon.svg" width="32" height="32" alt="" />URL Shield</a><nav aria-label="Main"><a href="#right">Accuracy</a><a href="#api">API</a><a href="https://github.com/chandan-kumar-git/url-shield-api">Source code</a></nav></header>
        <div className="left">
          <form onSubmit={e => { e.preventDefault(); submit(text) }}>
            <h1><label htmlFor="q">Read a link before you open it.</label></h1>
            <div className="ask"><textarea id="q" rows={1} value={text} spellCheck={false} autoCapitalize="none" autoCorrect="off" placeholder="Paste a link or a whole message" aria-describedby="msg" onChange={e => setText(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); submit(text) } }} /><button>Check</button></div>
            <p id="msg" role="status" className={err ? 'msg bad' : 'msg'}>{err || <>Try {TRY.map(([u, n], i) => <span key={u}><button type="button" onClick={() => { setText(u); setMany([]); read(u) }}>{n[0].toLowerCase() + n.slice(1)}</button>{i < 2 ? ', ' : ''}</span>)}</>}</p>
            {many.length > 0 && <div className="many" role="group" aria-label="Links in your message">{many.map(u => { let cur = false; try { cur = check(u).url === c.url } catch { /* shown as is */ } return <button type="button" key={u} aria-pressed={cur} onClick={() => read(u)}>{u.replace(/^https?:\/\//, '').slice(0, 34)}</button> })}</div>}
          </form>
          <div className="verdict" data-v={g.verdict} aria-live="polite"><h2><Sign v={g.verdict} />{SAY[g.verdict]}</h2><p>{c.ip ? 'It goes to a bare number, ' : 'It would take you to '}<b>{c.name}</b>{c.brand ? `, which is not ${c.brand.name}.` : c.platform ? ', a page anyone could have made.' : c.shortener ? ', which then sends you somewhere else.' : '.'}{g.verdict === 'none' && ' That does not prove it is safe.'}</p></div>
          <p className="link" aria-label="The link, with the site name marked">{parts.map(([k, v]) => v && <span key={k} data-part={k} data-bad={bad.has(k)} data-hot={hot === k}>{v.length > 90 ? v.slice(0, 88) + '…' : v}</span>)}</p>
        </div>
        <Key c={c} score={g.score} />
      </section>
      <main>
        <section className="work">
          <div><h2>{findings.length ? `${findings.length} ${findings.length === 1 ? 'thing' : 'things'} to know` : 'Nothing stood out'}</h2>
            {findings.length ? <><ul className="finds">{findings.map(f => <li key={f.id} onPointerEnter={() => setHot(f.part)} onPointerLeave={() => setHot(null)}><div><h3>{f.title}</h3><p>{f.why}</p></div><p className="pts"><b>+{f.points}</b>{PART[f.part]}</p></li>)}</ul><p className="total">Total: <b>{g.score}</b> of 100 warning points. From 15 it says be careful, from 45 do not open.</p></> : <p className="lead">The name, its ending and the rest of the address all look ordinary. New scams can look ordinary too, so check who sent it.</p>}</div>
          <div className="side">
            <h2>About {c.name}</h2>
            {age === 'busy' ? <p className="lead">Asking the registry how old it is</p> : known?.registered ? <p className="lead"><b>{old(known.days!)}.</b> Registered on {day(known.registered)}{known.registrar && ` through ${known.registrar.replace(/\.$/, '')}`}.</p> : <p className="lead">{c.platform ? 'This is a page on a shared service, so the age of the name says nothing about the page.' : c.shortener ? 'This service only passes you on. Follow the link to see where it ends.' : c.ip ? 'A number has no registration date.' : `Its age is unknown. ${known?.note ?? ''}`}</p>}
            {c.popular && <p className="lead">It is one of the 10,000 most visited sites.</p>}
            <h2 className="gap">Where it leads</h2>
            {trail === 'busy' ? <p className="lead" role="status">Following it from our server</p> : trail ? <Trail r={trail} /> : <><p className="lead">Our server can follow the link and report each stop. It asks for headers only and downloads no page. Do not use this on password-reset or unsubscribe links, because following them may use them up.</p>{trailErr && <p className="err" role="alert">{trailErr}</p>}<button className="solid" onClick={go}>Follow the link</button></>}
          </div>
        </section>
        <section className="right" id="right"><div><h2>How often is it right?</h2><p>Tested on {day(m.date)} with {m.phish.n} links reported to OpenPhish that day and {m.pages.n} ordinary links people shared on Hacker News. The rules were adjusted on other links, not these.</p><p>It misses about one phishing link in {Math.round(m.phish.n / m.phish.none)}, so treat “no warning signs” as exactly that.</p></div>
          <table><thead><tr><th scope="col">What it says</th><th scope="col">Phishing links</th><th scope="col">Ordinary links</th></tr></thead><tbody>{([['Do not open', 'danger'], ['Be careful', 'caution'], ['No warning signs', 'none']] as const).map(([n, k]) => <tr key={k}><th scope="row">{n}</th>{[m.phish, m.pages].map((r, i) => <td key={i}><i style={{ width: `${(r[k] / r.n) * 100}%` }} /><b>{pct(r[k], r.n)}</b></td>)}</tr>)}</tbody></table></section>
        <section className="api" id="api"><div><h2>The same check as an API</h2><p>No key is needed. Each address gets 40 checks a minute. Add <code>"follow": true</code> to trace redirects.</p></div><pre tabIndex={0}><code>{`curl -X POST https://url-shield-api.vercel.app/v1/scan \\
  -H "content-type: application/json" \\
  -d '{"url": "${FAKE}"}'

{
  "domain": "paypa1-login.example",
  "riskScore": ${check(FAKE).score},
  "verdict": "${check(FAKE).verdict}",
  "imitates": { "name": "PayPal", "site": "paypal.com", … },
  "reasons": [ … ]
}`}</code></pre></section>
      </main>
      <footer>Links are read in your browser. Only the site’s name is sent to look up its age. The full link is sent only when you choose to follow it, and it is not stored. Brand names belong to their owners. Popular sites come from the Tranco list.</footer>
    </>
  )
}
const Sign = ({ v }: { v: Check['verdict'] }) => <svg viewBox="0 0 24 24" width="28" height="28" aria-hidden="true">{v === 'danger' ? <><path d="M7.8 2h8.400L22 7.800v8.400L16.2 22H7.800L2 16.200V7.800Z" fill="currentColor" /><path d="M8 12h8" stroke="var(--on)" strokeWidth="3" /></> : v === 'caution' ? <><path d="M12 2 23 21.500H1Z" fill="currentColor" /><path d="M12 9v6m0 2v2" stroke="var(--on)" strokeWidth="2.4" /></> : <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeWidth="3" />}</svg>
function Trail({ r }: { r: Reply }) {
  const h = r.redirectChain ?? [], d = r.destination
  return <div aria-live="polite"><ol className="hops">{h.map((x, i) => <li key={i}><span>{x.url.length > 110 ? x.url.slice(0, 108) + '…' : x.url}</span><em>{x.note ?? (x.status! >= 300 && x.status! < 400 ? 'Sends you on' : x.status! < 300 ? 'Stops here' : `Answers with error ${x.status}`)}</em></li>)}</ol>
    {d ? <p className="lead"><b>It ends at {d.name}.</b> {SAY[d.verdict]}{d.reasons[0] ? `: ${d.reasons[0].title.toLowerCase()}.` : '.'}</p> : h.length === 1 && !h[0].note && <p className="lead">It does not redirect.</p>}</div>
}
function Key({ c, score }: { c: Check; score: number }) {
  const box = useRef<HTMLDivElement>(null), api = useRef<{ set(k: import('./ui/key').KeySpec): void; stop(): void } | null>(null), [flat, setFlat] = useState(false), b = c.brand
  const spec = useMemo(() => ({ label: c.label, wrong: b ? b.wrong : [], genuine: b?.label ?? null, genuineSite: b?.site ?? null, tarnish: score / 100 }), [c, score]), last = useRef(spec); last.current = spec
  useEffect(() => { let off = false; Promise.all([import('./ui/key'), document.fonts.load('700 60px "Schibsted Grotesk Variable"').catch(() => {})]).then(([m]) => { if (off || !box.current) return; api.current = m.makeKey(box.current); api.current.set(last.current) }).catch(() => setFlat(true)); return () => { off = true; api.current?.stop(); api.current = null } }, [])
  useEffect(() => { api.current?.set(spec) }, [spec])
  return <figure className={flat ? 'key flat' : 'key'} data-two={!!b}><div ref={box} className="stage" /><figcaption>{b ? <><b>{c.name}</b> above, the real key for <b>{b.site}</b> below. {b.wrong.length ? `${b.wrong.length} ${b.wrong.length === 1 ? 'cut does' : 'cuts do'} not match.` : 'The word matches, but the site does not.'}</> : <>The key cut for <b>{c.name}</b>, one tooth for each letter.</>}</figcaption></figure>
}
