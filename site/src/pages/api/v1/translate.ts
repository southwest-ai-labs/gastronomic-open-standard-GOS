// site/src/pages/api/v1/translate.ts
//
// HONEST CONTRACT: GOS is `output: 'static'` with no SSR adapter, so this
// endpoint is a pre-rendered catalog, not a search API. The previous version
// read `?entity=` and `?locale=` and silently ignored them, while advertising
// 20 locales when only three carry aliases. A consumer could not tell.
//
// Now the base route is an index of what exists, and each entity has its own
// file (`/api/v1/translate.<entity>.json`). Consumers fetch the file and filter
// client-side. Query parameters are not evaluated and are not advertised.

import type { APIRoute } from 'astro'
import { loadCatalog } from '../../../lib/translate-catalog'
import {
  aliasCatalog,
  type CatalogItem,
  localesOf,
} from '../../../lib/translateService'

const ENTITY_TYPES = ['dish', 'ingredient', 'substance'] as const
type EntityType = (typeof ENTITY_TYPES)[number]

export const GET: APIRoute = async () => {
  const items: CatalogItem[] = await loadCatalog()
  const entities: Record<
    EntityType,
    { count: number; locales: string[]; endpoint: string }
  > = {} as never

  for (const type of ENTITY_TYPES) {
    const subset = aliasCatalog(items, type)
    entities[type] = {
      count: subset.length,
      locales: localesOf(subset),
      endpoint: `/api/v1/translate.${type}.json`,
    }
  }

  return new Response(
    JSON.stringify(
      {
        contract: 'static-catalog',
        description:
          'Pre-rendered translation/alias catalog. Filter the per-entity file client-side by id, name or alias; query parameters are not evaluated on a static deployment.',
        locales: localesOf(items),
        entities,
        note: 'Only entries with at least one alias are published. `ingredient` covers published ingredients; the 510 pending_review stubs declare no aliases.',
      },
      null,
      2,
    ),
    {
      status: 200,
      headers: {
        'Content-Type': 'application/json',
        'Cache-Control': 'public, max-age=3600',
      },
    },
  )
}
