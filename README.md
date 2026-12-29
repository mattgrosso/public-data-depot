# Public Data Depot

**https://publicdatadepot.com**

A directory of places to get public data (government statistics, weather, science, maps, books, film, sports and more) where every source is asked, every night, whether it still answers.

Lists of free APIs already exist. They are kept by hand and go stale. This one is kept by a program:

- **Checked nightly.** Each source gets a standing: *working* (a real request for data answered), *page loads* (documentation is there; no request tested yet), *blocks scripts*, *changed*, or *not answering*.
- **A guide per source.** What the data is, how to get in, example requests that are run every night, limits, what you are allowed to do with the data, and what trips people up. Guides are written by Claude from each source's own documentation; an example is only kept if it returned data when we ran it.
- **Made for AI as much as for people.** Everything is plain JSON, and there is a connector.

Data only: facts you can look up. Services that do things (send messages, take payments) are left out.

## Use it

| | |
|---|---|
| The site | https://publicdatadepot.com |
| What last night's check found | https://publicdatadepot.com/report/ |
| Sources that answered last night | https://publicdatadepot.com/v1/working.json |
| Every source with its standing | https://publicdatadepot.com/v1/sources.json |
| One source's guide | `https://publicdatadepot.com/guides/<id>.json` |
| For a model to read | https://publicdatadepot.com/llms.txt |
| Connector (MCP, no key) | `https://publicdatadepot.com/mcp` |

The connector has three read-only tools: `find_data_sources`, `get_source_guide` and `list_categories`. Add the address to Claude (Settings → Connectors → Add custom connector) or to any app that takes a remote MCP server.

## Suggest a source, or report a wrong one

Open an issue, or use the bug button on the site. To add a source yourself, add one line to [`data/curated.txt`](data/curated.txt):

```
Name | documentation URL | Category | none, key or oauth | a request that returns data | a word the answer contains | what it is | notes
```

## How it works

- `data/curated.txt`: entries written and tested by hand. `data/found.txt`: sources the nightly scout found. `raw/`: the community lists the rest come from.
- `yarn ingest` builds the catalog (`data/sources.json`), folding in the guides in `guides/`.
- `lib/check.mjs` asks every source: its example requests if it has any, and its documentation page. It only ever calls addresses on the public internet.
- A small AWS Lambda (`lambda/`) runs the check each night and publishes the results; the same Lambda is the connector.
- A nightly job (`worker/`) has Claude look for new sources and write guides for the next batch, tests what it wrote, and publishes.

`yarn test` runs the tests. No dependencies beyond Node.

## Credits

Most entries began in [public-apis](https://github.com/public-apis/public-apis) and [public-api-lists](https://github.com/public-api-lists/public-api-lists) (both MIT) and [APIs.guru](https://apis.guru/) (CC0). Their one-line descriptions are used where no guide has been written yet. Each source's data belongs to its publisher and comes with its own terms, which the guides summarise.

## Licence

The code, the hand-written entries and the guides are under the [MIT licence](LICENSE).
