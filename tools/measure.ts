/** Counts hits and misses on lists of links. Nothing is opened. Usage: npm run measure -- <folder with phish.txt, hn.txt, top.txt> */
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { ageFinding, check, grade, type Check } from '../src/engine/check'
import { age } from '../src/engine/probe'
const dir = process.argv[2], show = process.argv.includes('--show'), read = (f: string) => [...new Set(readFileSync(`${dir}/${f}`, 'utf8').split(/\r?\n/).filter(Boolean))]
// Rules were adjusted on one half of each list and are reported on the other.
const held = (u: string) => createHash('sha1').update(u).digest()[0] % 2 === 1
const run = (f: string, keep: (u: string) => boolean) => { const r = read(f).filter(keep).flatMap(u => { try { return [check(u)] } catch { return [] } }), c = (v: string) => r.filter(x => x.verdict === v).length; return { rows: r, sum: { n: r.length, danger: c('danger'), caution: c('caution'), none: c('none') } } }
const tune = { phish: run('phish.txt', u => !held(u)), pages: run('hn.txt', u => !held(u)), top: run('top.txt', u => !held(u)) }; console.log('tuning half', Object.fromEntries(Object.entries(tune).map(([k, v]) => [k, v.sum])))
if (show) { const p = (r: Check[]) => r.forEach(x => console.log(x.score, x.url.replace(/\./g, '[.]').slice(0, 95), x.findings.map(f => f.id).join())); console.log('MISSED'); p(tune.phish.rows.filter(x => x.verdict === 'none').slice(0, 45)); console.log('FALSE'); p([...tune.pages.rows, ...tune.top.rows].filter(x => x.verdict === 'danger' || (x.verdict === 'caution' && !x.platform)).slice(0, 60)) }
else {
  // As on the site: names that are not hosting platforms or very popular also get an age check with the registry.
  const aged = async (rows: Check[]) => { const ages = new Map<string, Promise<number | null>>(), left = [...rows], c = { n: rows.length, danger: 0, caution: 0, none: 0, dated: 0 }
    await Promise.all(Array.from({ length: 5 }, async () => { for (let r = left.shift(); r; r = left.shift()) { let d: number | null = null; if (!r.ip && !r.platform && !r.popular) { if (!ages.has(r.name)) ages.set(r.name, age(r.name).then(a => a.days)); d = await ages.get(r.name)!; if (d !== null) c.dated++ } const f = ageFinding(d); c[grade(f ? [...r.findings, f] : r.findings).verdict]++ } })); return c }
  const phish = run('phish.txt', held), pages = run('hn.txt', held), few = pages.rows.filter((_, i) => i % 2 === 0)
  const out = { date: new Date().toISOString().slice(0, 10), textOnly: { phish: phish.sum, pages: pages.sum }, phish: await aged(phish.rows), pages: await aged(few) }; console.log('held-out half', out); writeFileSync('src/data/measured.json', JSON.stringify(out))
}
