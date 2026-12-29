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

## Commands
- `yarn test`
- `yarn check` (every source from this laptop, into data/status.json; `--only` = just the reviewed ones). Results
  differ from the Lambda's: some sites turn away a home address, others a cloud one.
- `yarn deploy` (bump first: `node ~/code/tools/bump.mjs patch|minor|major`): tests, ingest, build, Lambda, site.
  The deploy never touches `v1/`; it asks the Lambda to republish it.
- Run the check in the cloud now: `~/aws-cli/aws --profile personal lambda invoke --function-name data-index
  --invocation-type Event --payload '{"job":"check"}' --cli-binary-format raw-in-base64-out /dev/null`
- `yarn fetch-bug-reports` / `yarn resolve-bug-report <id> --understood … --fixed …|--silent`. The page is public,
  so reports can come from strangers.

## Honest limits (say them, don't hide them)
- Only the reviewed entries (and list links that answer with JSON themselves) are proven by a real request. For
  the rest, "Page loads" means only that the documentation is still there; a parked domain can pass.
- List descriptions are the lists' own one-liners, some thin ("Adoption").
- A source that turns our check away may still work for a person with a key.

## Not built yet
- Sample requests and better descriptions for the ~1,900 list entries (the next real step: a few a night, written
  by a model from each documentation page and kept only if the request works).
- A connector (MCP) so a Claude chat can search the index directly.
- More source lists (state and city portals, other
  countries' statistics offices).
- Sponsorship or a paid tier: discussed, not wanted yet.

House kit: bug button (bug-fill) + fixed-bug notices, auto-update (build.json), tap-to-reload build stamp in the
footer, usage ping (`data-index`), light and dark. Roster row in the check-bugs skill.
