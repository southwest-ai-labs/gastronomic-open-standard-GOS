# 📡 GOS public API

Open, keyless JSON over the Gastronomic Open Standard dataset. The site is
static (Astro `output: 'static'` + Cloudflare Pages), so every endpoint below is
a file generated at build time from `site/src/content` and `dishes/`.

> **Counts are not documented here on purpose.** They change with every content
> PR. The single source of truth is [`/api/index.json`](https://gos.swal.network/api/index.json)
> (`totalRecipes`, `counts`) plus [`/api/stats.json`](https://gos.swal.network/api/stats.json),
> both written by `site/scripts/generate-api.js` from the same scan that builds
> `/api/all.json`. A test (`site/tests/unit/api-contract.test.ts`) fails if any
> artifact disagrees. The corpus under `docs/stats.json` is measured by
> `python3 docs/corpus-stats.py --check` and must agree with the served counts.

- Generated reference: <https://gos.swal.network/api-docs>
- Base URL (site): `https://gos.swal.network/api`
- Gateway (same files + CORS): `https://api.gos.swal.network/api`
- License: AGPL-3.0-or-later

## Quick start

```bash
curl https://gos.swal.network/api/index.json          # counts + endpoints
curl https://gos.swal.network/api/all.json            # every served recipe
curl https://gos.swal.network/api/countries           # country aggregate
curl https://gos.swal.network/api/entities/ingredient # ingredient collection
curl https://gos.swal.network/api/health              # build snapshot
```

## Endpoints

### Index and collections

| Endpoint | What it returns |
|---|---|
| `/api/index.json` | Contract, `generatedAt`, `totalRecipes`, `counts`, languages, countries, endpoint map |
| `/api/all.json` | `{ count, recipes }` for every recipe the API serves |
| `/api/with-metadata.json` | Same, only recipes whose frontmatter parsed |
| `/api/without-metadata.json` | Same, only recipes without frontmatter |
| `/api/stats.json` | Counts computed at build (dishes, ingredients, substances, vitamins, conditions, diets, variants) |
| `/api/countries` | `{ total, source, countries: [{ country, count, endpoint }] }` |

Country slugs are canonical (`colombia`, `united-states`), never folder demonyms
(`colombian`, `american`). A country is listed only if its
`/api/by-country/<slug>.json` exists, and the sum of `count` equals
`index.totalRecipes` exactly. China is included with the three reviewed dishes
that the site publishes (`dishes/china/principales/{mapo-doufu,gongbao-jiding,huiguo-rou}.md`).

### Recipes by language / country

| Endpoint | What it returns |
|---|---|
| `/api/by-country/<slug>.json` | Recipes of one country |
| `/api/by-country/catalog.json` | Sample catalog from source folder names (not the slug-addressed country list above) |
| `/api/<language>/index.json` | Recipes grouped by detected language |
| `/api/<language>/<folder>.json` | Recipes of one language + source folder |

### Entity collections (pre-rendered)

| Endpoint | Collection |
|---|---|
| `/api/entities/dish` | Recipes served by `/api/all.json` |
| `/api/entities/recipe` | Alias of `dish` (legacy name, same data) |
| `/api/entities/ingredient` | Published ingredients (the 510 `pending_review` stubs are not served) |
| `/api/entities/substance` | Bioactive substances |
| `/api/entities/vitamin` | Vitamins |
| `/api/entities/condition` | Health conditions |
| `/api/entities/diet` | Diets |

Response:

```json
{
  "entity": "ingredient",
  "canonical": "ingredient",
  "count": 1,
  "records": [{ "id": "condiments/ajo", "name": "Ajo", "...": "..." }]
}
```

`dish` and `recipe` are aliases of the same pre-rendered collection. `dish`
excludes README/index navigation files (`recetas_*`) and unreviewed Chinese
dishes, matching the canonical dish set. These are
static files: query parameters are **not** evaluated in a static deployment, so
filter `records` in client code (the old `?id=` filter was advertised and
silently ignored). There is no `technique` collection: the route was retired
instead of answering an empty list.

### Scientific data

| Endpoint | What it returns |
|---|---|
| `/api/substances.json` | Substances with formula and `health_registry` |
| `/api/evidence.json` | Evidence index with resolvable DOIs |
| `/api/vectors/index.json` | Vector snapshot manifest (model, dim, counts, shards) |
| `/api/vectors/vectors-<n>.json` | Shards of `{ id, type, text, embedding }` |

### Translation / aliases (static catalog)

The old `?entity=` / `?locale=` API filtered nothing on a static deployment and
advertised 20 locales when only three carry aliases. The contract is now
explicit:

| Endpoint | What it returns |
|---|---|
| `/api/v1/translate` | Index: which entities exist, their counts and the locales that actually have data |
| `/api/v1/translate.dish.json` | Dishes with at least one alias |
| `/api/v1/translate.ingredient.json` | Ingredients with at least one alias |
| `/api/v1/translate.substance.json` | Substances with at least one alias |

Locales with data today: `en`, `es`, `zh` (availability varies by entity and is
published in the index). Only entries with at least one alias are listed; the
510 `pending_review` ingredient stubs declare no aliases. The per-entity files
are flat (`translate.<entity>.json`) because Astro cannot emit both a
`/api/v1/translate` file and a `/api/v1/translate/` directory in a static
build; the index publishes the exact URLs. Filter the file in client code by
`id`, `name` or any alias:

```js
const catalog = await fetch(
  'https://gos.swal.network/api/v1/translate.ingredient.json',
).then((r) => r.json())
const garlic = catalog.items.filter((i) =>
  Object.values(i.aliases).flat().includes('garlic'),
)
```

### Build metadata

| Endpoint | What it returns |
|---|---|
| `/api/health` | `{ status: "ok", generatedAt, counts: { dishes, ingredients, substances }, contract: "v1" }` |
| `/api/v1/manifest.json` | Dataset v1 manifest: version, `contentHash`, counts, license |
| `/api/agent/knowledge.json` | Discovery index for agents |

`/api/health` is a **build snapshot**, not a live probe: `generatedAt` is when
`generate-api.js` ran. There is no uptime and no database to check (the site has
neither).

### Ingredients

`/api/ingredients/by-origin.json` groups ingredients by origin.

`/api/ingredients/variants.json` exists (the URL is public and must not 404) but
**no ingredient declares a `variants` list yet**, so it publishes
`"with_variants": 0` and `"note": "no variants yet"`. It is not advertised as a
feature and is not part of `index.json`.

## Content-Type

Every `/api/**` and `/api/v1/**` response is `application/json`. Extensionless
routes (`/api/health`, `/api/countries`, `/api/entities/*`, `/api/v1/translate`)
get their type from `site/public/_headers` on Cloudflare Pages, because the
static host infers MIME from the extension and these files have none.

## Rate limits and availability

- **No API key, no tiers, no paid access, no daily quota.**
- The gateway (`api.gos.swal.network`) applies a **best-effort burst limiter**
  (Cloudflare Rate Limiting binding). It is approximate and per Cloudflare
  location; it can return `429` with `Retry-After` under abusive bursts, but
  **no requests-per-minute figure is guaranteed**. Back off on 429. A strict
  global quota would require a Durable Object counter, which GOS does not run.
- The static site (`gos.swal.network`) serves the same JSON without the gateway.
- The API is published on a best-effort basis; there is no SLA.

## Response schema (`/api/all.json`)

```json
{
  "recipes": [
    {
      "id": "colombian/nacionales/chuzo",
      "title": "Chuzo Colombiano (Brocheta Callejera)",
      "language": "spanish",
      "country": "colombia",
      "hasMetadata": true,
      "metadata": { "title": "...", "region": "Nacional" },
      "category": ["Snack"],
      "difficulty": "★★☆☆☆",
      "prepTime": "40 minutos",
      "cookTime": "30 minutos",
      "servings": 6,
      "mainIngredients": ["Carne de res", "Pollo", "Papa salada"],
      "tags": ["colombiano", "tradicional", "chuzo"],
      "filePath": "dishes/colombian/nacionales/chuzo.md"
    }
  ],
  "count": 1
}
```

## How it is generated

1. `site/scripts/copy-content.js` copies `dishes/` into `site/src/content/dishes`,
   skipping `dishes/china/` (except three reviewed dishes) and CJK file names.
2. `site/scripts/generate-api.js` scans the repository's `dishes/` directory
   (skipping `README.md`, `recetas_*` navigation files, CJK names and
   unreviewed `china/` files; the three reviewed China dishes are included),
   maps folder demonyms to country slugs, and writes `index.json`, `all.json`,
   `countries`, per-country files, `stats.json` and `entities/*.json`.
3. `site/scripts/generate-catalog.js` writes the sample catalog.
4. `site/scripts/enrich-ingredients.js` writes `ingredients/*.json`.
5. `scripts/export-v1.mjs` writes the versioned v1 dataset and manifest.
6. `site/scripts/generate-llms.mjs` writes `llms.txt`, `llms-full.txt` and
   `robots.txt`; `generate-sitemap.js` writes `sitemap.xml`.

`site/public/api/**` is a build artifact and is **not tracked in git**. Running
`pnpm --dir site run build` or `pnpm --dir site run generate` recreates it; the
test script does the same so unit tests never read a stale committed copy.

## Links

- Generated API reference: <https://gos.swal.network/api-docs>
- Main site: <https://gos.swal.network/>
- Repository: <https://github.com/iberi22/gastronomic-open-standard-GOS>
- License: [LICENSE](./LICENSE) (AGPL-3.0-or-later)
