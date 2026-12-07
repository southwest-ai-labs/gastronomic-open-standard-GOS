// site/src/pages/api/entities/[entity].ts
//
// Entity collections pre-rendered from the same content the site serves.
//
// Why this exists: the previous implementation read through `lib/domain.ts`,
// whose default adapter is an in-memory map. On a static deployment that map
// is always empty, so `/api/entities/ingredient` answered `count: 0` with 654
// ingredients published, and `/api/entities/dish` 404'd because `dish` was
// never in the allow-list. Both were contract bugs, not data bugs.
//
// `generate-api.js` now writes one file per entity into `public/api/entities/`
// and this route serves it. `dish` and `recipe` are aliases of the same
// collection. Only entities with real content are served: no route here can
// return an empty collection.

import fs from 'node:fs'
import path from 'node:path'
import type { APIRoute } from 'astro'

const ENTITIES = {
  recipe: 'dish',
  dish: 'dish',
  ingredient: 'ingredient',
  substance: 'substance',
  vitamin: 'vitamin',
  condition: 'condition',
  diet: 'diet',
} as const

type PublicEntity = keyof typeof ENTITIES

const ENTITIES_DIR = path.resolve(process.cwd(), 'public/api/entities')

export function getStaticPaths() {
  return (Object.keys(ENTITIES) as PublicEntity[]).map((entity) => ({
    params: { entity },
  }))
}

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data, null, 2), {
    status,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'public, max-age=3600',
    },
  })
}

interface EntityFile {
  entity: string
  count: number
  records: Array<{ id?: string }>
}

export const GET: APIRoute = async ({ params }) => {
  const requested = params.entity as PublicEntity
  const canonical = ENTITIES[requested]

  if (!canonical) {
    return json({ error: `Unknown entity '${requested}'` }, 404)
  }

  const file = path.join(ENTITIES_DIR, `${canonical}.json`)
  if (!fs.existsSync(file)) {
    // A missing artifact means prebuild did not run. Fail the build instead of
    // publishing a 200 with an error body, which is how the old route shipped
    // `count: 0`.
    throw new Error(
      `entity source missing: expected ${file}. Run site/scripts/generate-api.js before building.`,
    )
  }

  const data = JSON.parse(fs.readFileSync(file, 'utf-8')) as EntityFile

  // No `?id=` filter: these endpoints are pre-rendered static files, so query
  // parameters are never evaluated. Filter the `records` array client-side
  // (the old route advertised the filter and silently ignored it).
  return json({
    entity: requested,
    canonical,
    count: data.count,
    records: data.records,
  })
}
