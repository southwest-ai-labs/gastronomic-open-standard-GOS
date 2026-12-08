// Builds the translation catalog from Astro content collections. Separated
// from `translateService.ts` because that module must stay importable in
// vitest (no `astro:content`). Only the API routes import this file.

import { getCollection } from 'astro:content'
import {
  aliasCatalog,
  aliasLocales,
  buildCatalog,
  type CatalogItem,
  localesOf,
} from './translateService'

export async function loadCatalog(): Promise<CatalogItem[]> {
  const [dishes, ingredients, substances] = await Promise.all([
    getCollection('dishes'),
    getCollection('ingredients'),
    getCollection('substances'),
  ])

  return buildCatalog({
    dishes: dishes.map((d) => ({
      id: d.id,
      data: d.data as Record<string, unknown>,
    })),
    ingredients: ingredients.map((i) => ({
      id: i.id,
      data: i.data as Record<string, unknown>,
    })),
    substances: substances.map((s) => ({
      id: s.id,
      data: s.data as Record<string, unknown>,
    })),
  })
}

/**
 * Response body for one pre-rendered translation catalog.
 *
 * Why flat files (`/api/v1/translate.dish.json`) instead of
 * `/api/v1/translate/dish.json`: Astro writes each prerendered endpoint to a
 * file named after its route. `/api/v1/translate` (the index) and a
 * `/api/v1/translate/` directory cannot coexist in a static output, and the
 * index URL is part of the contract. The per-entity files therefore sit next
 * to it.
 */
export async function translationCatalogResponse(
  entity: 'dish' | 'ingredient' | 'substance',
): Promise<Response> {
  const items = aliasCatalog(await loadCatalog(), entity)

  return new Response(
    JSON.stringify(
      {
        contract: 'static-catalog',
        entity,
        count: items.length,
        locales: localesOf(items),
        note: 'Only entries with at least one alias are listed. Query parameters are not evaluated on a static deployment.',
        items: items.map((item) => ({
          id: item.id,
          type: item.type,
          name: item.name,
          locales: aliasLocales(item),
          aliases: Object.fromEntries(
            Object.entries(item.aliases).filter(
              ([, list]) => Array.isArray(list) && list.length > 0,
            ),
          ),
        })),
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
