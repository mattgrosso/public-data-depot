# Public Data Depot (repo `data-index`)

Started 2026-12-29 from the tracker idea "Central repository of public data". Matt: "as more and more people are
making apps with AI … there seems like an opening … for somebody to put together all the different places that AI
could pull data from … in an organized and clear fashion"; then "as broad a survey as you can of APIs that exist …
for each of them, we'll need a description. And I love your idea that we need to test each of them on a regular
basis." Profit is "not important", only worth a mention. Lives at **https://publicdatadepot.com** (bought 2026-12-29,
$11.81 a year at Porkbun; Matt chose the name over publicdataguide.com and a dozen others: "public data" because
not everything listed is legally open, and nothing flowery). It spent its first morning at mattgrosso.com/data, which
now redirects. The repo, Lambda and buckets keep the first name, data-index.

**The point is the nightly test.** Lists of APIs already exist (public-apis has ~490k stars) and go stale. What this
adds is knowing, each morning, which sources still answer. On day one the checks found: the Census API now turns
keyless requests away, REST Countries switched off the versions every tutorial uses, data.gov's catalog no longer
answers at the address its own documentation gives, NREL's developer site moved with the lab's new name, Discogs
needs a token. Those findings go in the entry's `notes`.

**Data only.** Facts you can look up. Services that do things (send mail, take payments, shorten links) are left
out: `DATA_CATEGORIES` in lib/catalog.mjs is the list of the community lists' sections that count.

## Shape (Somewhere's)
- **Catalog** `data/sources.json`, built by `yarn ingest` from:
  - `data/curated.txt`: our own entries, one line each, written and tested by hand, most with a **sample request**
    and a word the answer must contain. These are the ones marked Reviewed. Add to this file to grow the good part.
  - `raw/public-apis.md`, `raw/public-api-lists.md` (MIT), `raw/apis-guru.json` (CC0, open-data entries only,
    gitignored for size): `yarn fetch-lists` refreshes them. A curated entry wins over a list entry for the same site.
- **The check** (`lib/check.mjs`, no dependencies): for each source, the sample request if it has one, and its
  documentation page. One request at a time per host, one retry for a dead answer. `judge` and `standing` in
  lib/catalog.mjs turn answers into a standing:
  - `working`: a real request for data answered as expected (or a list's link itself answered with JSON)
  - `reachable`: the documentation page loads; no request has been tested
  - `blocked`: the site is there but turned the check away (401/403/429, a Cloudflare wall)
  - `broken`: there is a sample and it no longer returns the data
  - `dead`: no answer, 404, or a server error
- **Lambda `data-index`** (function URL, role `data-index-role`, EventBridge rule `data-index-nightly` at 08:00 UTC):
  runs the check, keeps `state/status.json` and `state/history.json` (90 days) in the private bucket
  `data-index-mjg`, and publishes `v1/sources.json`, `v1/working.json`, `v1/summary.json` into the site's bucket
  (`publicdatadepot-com`, under `v1/`). Also the house bug button (`bugs/` in the private bucket).
- **Hosting:** bucket `publicdatadepot-com` (private, OAC) behind CloudFront `E2I957LL36JT5Q`, cert
  `c0b04241-…`, Route 53 zone `Z09198933TDYPDP7CI4MG`. Every response carries `Access-Control-Allow-Origin: *`
  (SimpleCORS + the Origin-keyed cache policy), so any web app can read the JSON. Missing pages are a real 404.
- **The site** (`web/`, plain modules, no build tool; `scripts/build.mjs` stamps it into `dist/`): one page that
  reads `v1/sources.json`. `web/render.js` is the pure half. `web/llms.txt` explains the files to a model.
- Settings in `~/.config/data-index/config.json` (`workerToken` is secret; `apiBase` is the function URL).

## Guides (0.3.0): the service
Matt, 2026-12-29: "our service is kind of that we go in, make sure it's working, find the documentation, and tell
the person at our site how to approach the API." So every source gets a **guide**: what's in it, how to get in,
two to four example requests, limits, what you may do with the data (`terms.use`: anything / credit /
noncommercial / unclear, a line Matt asked for because it's what people get wrong), gotchas, and a "Give this to
your AI" paste (`aiPaste`, built from the guide by template, not written by the model).
- `worker/guides.mjs` asks headless Claude (`worker/claude.mjs`: Sonnet, **WebFetch and WebSearch only**, an
  empty folder as its working directory) to read the documentation and answer in `GUIDE_SCHEMA`. `cleanGuide`
  trims it and drops any address that isn't on the public internet (`publicUrl`: a web page must never be able to
  aim our checker at a private machine). Every example without `YOUR_KEY` in it is then run from the laptop.
  `gradeGuide` keeps only examples that answered; a keyless source with none proven gets no guide (and isn't
  retried for two weeks: `data/guide-tries.json`). Keyed sources publish with their examples marked "needs your
  key, so we can't run it". About 50 seconds and $0.15 list price each (allowance, not a charge).
- A guide lives in `guides/<id>.json` (committed). `yarn ingest` folds it into the catalog: the tested examples
  become the source's `samples`, which the nightly cloud check runs, every one, every night. Any that answers
  keeps the source Working; the guide page shows each example's own result from `v1/standings.json`.
- `scripts/build.mjs` writes a page per guide (`/sources/<id>/`, `lib/pages.mjs`), `/guides/<id>.json`, a sitemap
  and robots.txt. Everything from a guide is escaped; backticks become `<code>`.
- "Something wrong on this page?" on a guide opens the front page's bug sheet with the source named (`?report=`).

## The nightly loop (`worker/nightly.mjs`, launchd `com.mattgrosso.data-index`, 1:15am or next wake)
Matt: "a loop that will run to check all the ones we have and also constantly look for new ones."
1. Refreshes the community lists weekly. 2. **The scout** (`worker/scout.mjs`, `lib/scout.mjs`): Claude searches
the web for one category a night (each in turn) for sources we don't list; a find is kept only if its
documentation answers, its sample only if it returns data; kept in `data/found.txt` (curated.txt's shape, not
marked Reviewed). 3. Guides for the next `guidesPerNight` (config.json, default 25): reviewed first, then sources
already Working, then ones whose page loads. 4. Tests, commit, push, deploy (no version bump for a night's
content). The 3am cloud check then tests it all. It runs once a day, skips itself when the repo has uncommitted
work that isn't its own, and stops if `paused: true` is in config.json. Log `~/Library/Logs/data-index.log`.

## The connector and the report (0.4.0), for getting the word out
- **Connector:** `https://publicdatadepot.com/mcp` (CloudFront behaviour `/mcp` to this Lambda's function URL,
  nothing cached, any origin). Open to anyone, read-only, no key. `lib/mcp.mjs` is apps-mcp's hand-written
  protocol module; `lib/tools.mjs` has the three tools (`find_data_sources`, `get_source_guide`,
  `list_categories`), which read the site's own published files (kept five minutes). Proven with a real headless
  Claude session given the address by `--mcp-config` (it found the USGS river service, quoted a tested request,
  and warned about its shutdown). Not yet listed in any connector directory: that is posting in Matt's name.
- **Report:** `/report/`, "The state of public data sources". `lib/report.mjs` renders the whole page; the
  Lambda rewrites it after every check, so the numbers are always last night's. `data/findings.json` is the
  hand-kept list of changes we caught (verify each on the source's own page before adding one; guides' gotchas
  are a good place to find them). This page is the story for a launch post.
- **Usage, in Workbench's Visitors tab under `data-index`** (Matt: "I'd like to be able to keep track of how much
  this stuff is getting used ... tracked in Workbench"). Visits from every page (front, guides, report) by the
  house ping; Actions: `guide-opened`, `searched`, `sample-copied`, `ai-paste-copied`, `for-ai-opened`,
  `report-opened`, `report-sent`, and from the Lambda `connector-connected`, `connector-search`,
  `connector-guide-read`, `connector-categories` (posted to the same counter with the agent
  `PublicDataDepot-Connector/<version>`; `HIT_URL` is read from web/usage.js at deploy). **Not counted yet:**
  programs that fetch the JSON files directly (they never run the page's script); that needs the CDN's logs.
  Pages are grouped by first folder, so Workbench says "/sources", not which guide. When testing with a
  headless browser, add `?nousage` to every address, guide pages included (2026-12-29's numbers have Claude's
  own test visits in them).
- **Public since 2026-12-29** (Matt: "you can go ahead and do 2 and 3"): the GitHub repo is public and renamed
  `mattgrosso/public-data-depot` (MIT; the folder, Lambda and buckets are still `data-index`). **Everything
  committed here is public, these notes included.** Keep secrets in `~/.config/data-index/` as before.
  The connector is listed in the official MCP registry as `com.publicdatadepot/public-data-depot`
  (`server.json`; `node scripts/publish-registry.mjs` after a version bump that changes the connector; ownership
  is the TXT record on the domain, private key `~/.config/data-index/registry-key.pem`). The community list
  awesome-remote-mcp-servers wants a Glama listing first, which needs Matt signed in at glama.ai: not done.
- **Google Search Console** (2026-12-29): Matt verified the domain and submitted `sitemap.xml` (129 pages read).
  The domain's apex TXT record holds two values, Google's and the MCP registry's: an UPSERT must send both.
- Launch plan agreed 2026-12-29: quiet groundwork now (search engines, connector, public repo), a public post in
  about two weeks when there are ~475 guides and a fortnight of nightly history. Matt posts; Claude drafts.

## Commands
- `yarn test`
- `yarn check` (every source from this laptop, into data/status.json; `--only` = just the reviewed ones). Results
  differ from the Lambda's: some sites turn away a home address, others a cloud one.
- `yarn deploy` (bump first: `node ~/code/tools/bump.mjs patch|minor|major`): tests, ingest, build, Lambda, site.
  The deploy never touches `v1/`; it asks the Lambda to republish it.
- Run the check in the cloud now: `~/aws-cli/aws --profile personal lambda invoke --function-name data-index
  --invocation-type Event --payload '{"job":"check"}' --cli-binary-format raw-in-base64-out /dev/null`
- `yarn guides --n 10` (or `--ids a,b --redo`), `yarn scout [--category "Health"]`, `yarn nightly --force`,
  `yarn install-worker`.
- `yarn fetch-bug-reports` / `yarn resolve-bug-report <id> --understood … --fixed …|--silent`. The page is public,
  so reports can come from strangers.

## Honest limits (say them, don't hide them)
- Only sources with a guide or a hand-written entry (and list links that answer with JSON themselves) are proven
  by a real request. For the rest, "Page loads" means only that the documentation is still there; a parked domain can pass.
- List descriptions are the lists' own one-liners, some thin ("Adoption").
- A source that turns our check away may still work for a person with a key.

## Not built yet
- Guides for everything (the nightly loop is working through the list).
- Keys of our own, so keyed sources' examples can be run too.
- A connector (MCP) so a Claude chat can search the index directly.
- More source lists (state and city portals, other
  countries' statistics offices).
- Sponsorship or a paid tier: discussed, not wanted yet.

House kit: bug button (bug-fill) + fixed-bug notices, auto-update (build.json), tap-to-reload build stamp in the
footer, usage ping (`data-index`), light and dark. Roster row in the check-bugs skill.
