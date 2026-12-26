<div align="center">

<img src="docs/brand/wordmark.webp" alt="URL Shield" width="100%">

**Paste a link to see where it really goes, what is wrong with it and how old the site is, before you open it.**

[**url-shield-api.vercel.app**](https://url-shield-api.vercel.app)

<img src="docs/screenshots/keys.webp" alt="A rusted key cut for paypa1-login next to the genuine paypal key, with the wrong letters marked" width="100%">

</div>

## What it does

Every link becomes a **3D key** with one tooth for each letter of the site's name. If the name copies a known brand, the brand's genuine key slides in beside it and the wrong letters are marked. Rust on the metal is the warning score.

- **Shows the part that matters.** The name that decides where you go is picked out from everything around it.
- **Explains each warning** with its points: misspelled brands, letters from other alphabets, text before an `@`, free hosting pages, short links, odd ports, program downloads and more.
- **Looks up the site's age** with the domain registry (RDAP).
- **Follows redirects** on request, from the server, using headers only.
- **Reads whole messages** and lists every link in them.

<img src="docs/screenshots/hidden.webp" alt="A link that hides its real destination behind an @ sign" width="100%">

## How often is it right?

Measured on 26 December 2026. The rules were adjusted on half of each list and these figures come from the other half.

| It says | 156 phishing links (OpenPhish) | 237 ordinary links (Hacker News) |
|---|---|---|
| Do not open | 26% | 0% |
| Be careful | 58% | 12% |
| No warning signs | 15% | 88% |

So it misses about one phishing link in seven. Hacked but long-standing sites are the hardest to spot. "No warning signs" does not mean safe. Run `npm run measure -- <folder>` to repeat this with your own lists.

## Privacy and safety

- Links are read in the browser. Only the site's name is sent for the age lookup. The full link is sent only when you press **Follow the link**, and it is not stored.
- When following, the server refuses private, local and reserved addresses, connects only to the address it checked, and stops after eight steps.

## API

```bash
curl -X POST https://url-shield-api.vercel.app/v1/scan \
  -H "content-type: application/json" \
  -d '{"url": "https://paypa1-login.example/verify", "follow": false}'
```

Returns `domain`, `riskScore`, `verdict` (`none`, `caution` or `danger`), `reasons`, `imitates`, `age`, `redirectChain` and `destination`. `GET /v1/scan?url=…` works too. The limit is 40 checks a minute per address, counted by each running server.

## Run it

```bash
npm install
npm run dev      # http://localhost:9005, page and API together
npm test
```

## Layout

```
src/engine/   the rules, brand list, age lookup and redirect follower
src/ui/       the 3D key (three.js)
api/v1/       the API
tools/        accuracy measurement
v1/           the first version: Express and MongoDB, with history, reputation and feedback
```

The new version keeps no database, so shared history, domain reputation and feedback stayed in `v1/`. Popular sites come from the [Tranco list](https://tranco-list.eu).
