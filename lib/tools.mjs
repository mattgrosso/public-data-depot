// The connector's tools: what an AI model can ask Public Data Depot. Pure
// over the published rows (`load` and `guide` are handed in); tested.
import { filterSources, categoriesOf } from '../web/render.js';

const SITE = 'https://publicdatadepot.com';
const WORDS = { working: 'answered a real request at the last check', reachable: 'documentation loads; no request tested', blocked: 'turned our check away', broken: 'its sample stopped returning the data', dead: 'not answering', unchecked: 'not checked yet' };

/** A row as a model reads it: short, with the address of its guide when there is one. */
export const brief = (r) => ({
  id: r.id, name: r.name, category: r.category, description: r.description, key: r.key,
  ...(r.use ? { allowedUse: r.use } : {}), standing: r.standing, standingMeans: WORDS[r.standing],
  ...(r.since > 1 ? { daysInThisStanding: r.since } : {}), ...(r.why ? { trouble: r.why } : {}),
  ...(r.sample ? { exampleRequest: r.sample } : {}), ...(r.notes ? { notes: r.notes } : {}),
  hasGuide: !!r.guide, ...(r.guide ? { guidePage: `${SITE}/sources/${r.id}/` } : { documentation: r.docs }),
});

export function makeServer({ load, guide, version }) {
  return {
    name: 'public-data-depot', title: 'Public Data Depot', version,
    instructions: 'Public Data Depot is a directory of places to get public data (government statistics, weather, science, maps, books, film, sports and more), each checked every night. Use find_data_sources to find a source for a need, then get_source_guide for how to use it: access, example requests that were run last night, limits, and what the data may be used for. Prefer sources whose standing is "working". Tell the user when a source needs a key or restricts commercial use.',
    tools: [
      {
        name: 'find_data_sources', title: 'Find public data sources', readOnly: true,
        description: 'Search the directory for places to get public data. Give a few plain words for what is needed ("earthquakes", "census population county", "movie cast"). Returns matching sources with whether each answered at last night\'s check, whether it needs a key, what the data may be used for, and an example request. Sources with a guide come first. Example questions: "Where can I get US unemployment figures?", "Is there a free weather API that needs no key?", "What sources have museum collections?"',
        inputSchema: { type: 'object', properties: {
          query: { type: 'string', description: 'Plain words for the data wanted. Every word must match the name, description, category or notes.' },
          category: { type: 'string', description: 'Exact category name from list_categories, to narrow the search.' },
          no_key: { type: 'boolean', description: 'Only sources that need no key or sign-up.' },
          working_only: { type: 'boolean', description: 'Only sources that answered a real request at the last check.' },
          with_guide: { type: 'boolean', description: 'Only sources that have a how-to-use-it guide.' },
          limit: { type: 'integer', description: 'How many to return (default 10, at most 30).' },
        } },
        async run(args) {
          const data = await load();
          const rows = filterSources(data.sources, { q: String(args.query || ''), category: String(args.category || ''), noKey: !!args.no_key, proven: !!args.working_only, guided: !!args.with_guide });
          const limit = Math.min(30, Math.max(1, Number(args.limit) || 10));
          return { checkedAt: data.checkedAt, matches: rows.length, showing: Math.min(limit, rows.length), sources: rows.slice(0, limit).map(brief), ...(rows.length ? {} : { hint: 'Nothing matched every word. Try fewer or broader words, or list_categories.' }) };
        },
      },
      {
        name: 'get_source_guide', title: 'How to use a source', readOnly: true,
        description: 'The guide to one source, by its id from find_data_sources: what the data is, how to get access, example requests (each marked with whether we could run it and whether it answered), limits, what the data may be used for, and things that trip people up. For a source with no guide yet, returns what the directory knows and the link to its documentation.',
        inputSchema: { type: 'object', required: ['id'], properties: { id: { type: 'string', description: 'The source id, for example "national-weather-service".' } } },
        async run(args) {
          const id = String(args.id || '').toLowerCase().trim();
          if (!/^[a-z0-9-]{1,90}$/.test(id)) throw new Error('That is not a source id. Use the id from find_data_sources.');
          const data = await load();
          const row = data.sources.find((r) => r.id === id);
          if (!row) throw new Error(`No source with the id "${id}". Use find_data_sources to look one up.`);
          if (!row.guide) return { ...brief(row), guide: null, note: 'No guide has been written for this source yet. Its documentation link is above.' };
          const g = await guide(id);
          const { forYourAi, page, ...rest } = g;
          return { lastCheck: { at: data.checkedAt, standing: row.standing, means: WORDS[row.standing], ...(row.examples ? { examplesThatAnswered: `${row.examplesOk} of ${row.examples}` } : {}), ...(row.why ? { trouble: row.why } : {}) }, ...rest, page };
        },
      },
      {
        name: 'list_categories', title: 'Categories and totals', readOnly: true,
        description: 'The directory\'s categories with how many sources each holds, the overall counts by standing, and when the last nightly check ran.',
        inputSchema: { type: 'object', properties: {} },
        async run() {
          const d = await load();
          return { checkedAt: d.checkedAt, total: d.total, working: d.working, documentationLoadsOnly: d.reachable, blocksPrograms: d.blocked, changed: d.broken, notAnswering: d.dead, needNoKey: d.noKey, withGuide: d.guides, categories: categoriesOf(d.sources).map(([name, sources]) => ({ name, sources })) };
        },
      },
    ],
  };
}
