#!/usr/bin/env node
/**
 * Prove that `nutritionFor` returns the same result on this branch and on
 * origin/develop for the ingredients the review named: pollo, leche, huevo,
 * aceite. Uses the compiled @swal/gos-client, with a fake fetch that serves
 * the branch data and the develop data separately.
 *
 *   pnpm --filter @swal/gos-client build
 *   node automation/compare_nutrition_for.mjs
 */
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createGosClient } from '../packages/gos-client/dist/index.js'

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const files = {
  'gos:ingredient/pollo': 'proteins/pollo.json',
  'gos:ingredient/leche': 'dairy/leche.json',
  'gos:ingredient/huevo': 'proteins/huevo.json',
  'gos:ingredient/aceite': 'oils/aceite.json',
}

function ingredient(id, relative, raw) {
  const data = JSON.parse(raw)
  return {
    id,
    slug: id.split('/').pop(),
    name: data.name,
    names: { es: data.name ?? id },
    group: data.group ?? '',
    nutrition_per_100g: data.nutrition_per_100g ?? null,
    micronutrients: data.micronutrients ?? null,
    allergens: data.allergens ?? [],
    aliases: data.aliases ?? {},
    tags: data.tags ?? [],
    portions: data.portions ?? null,
    health_registry: data.health_registry ?? [],
  }
}

function dataset(read) {
  return Object.entries(files).map(([id, relative]) =>
    ingredient(id, relative, read(relative)),
  )
}

function clientFor(ingredients) {
  const manifest = {
    schemaVersion: '1',
    version: '0.0.1',
    contentHash: '0'.repeat(64),
    generatedAt: '2026-12-07T00:00:00.000Z',
    counts: {
      ingredients: ingredients.length,
      dishes: 0,
      nutrition: { computed: 0, declared: 0, unknown: 0 },
    },
    license: 'AGPL-3.0-or-later',
    files: {
      ingredients: 'ingredients.json',
      dishes: 'dishes.json',
      ingredientsMin: 'ingredients.min.json',
    },
  }
  const fetch = async (url) => {
    const file = String(url).split('/').pop()
    if (file === 'manifest.json') return new Response(JSON.stringify(manifest))
    if (file === 'ingredients.json')
      return new Response(JSON.stringify(ingredients))
    return new Response(JSON.stringify([]))
  }
  return createGosClient({ baseUrl: 'https://fixture.local/api/v1', fetch })
}

const current = dataset((relative) =>
  readFileSync(
    path.join(repo, 'site/src/content/ingredients', relative),
    'utf8',
  ),
)
const develop = dataset((relative) =>
  execFileSync(
    'git',
    ['show', `origin/develop:site/src/content/ingredients/${relative}`],
    { cwd: repo, encoding: 'utf8' },
  ),
)

const items = [
  { ingredientId: 'gos:ingredient/pollo', grams: 100 },
  { ingredientId: 'gos:ingredient/leche', grams: 100 },
  { ingredientId: 'gos:ingredient/huevo', grams: 100 },
  { ingredientId: 'gos:ingredient/aceite', grams: 100 },
]
const mixed = [
  { ingredientId: 'gos:ingredient/pollo', grams: 180 },
  { ingredientId: 'gos:ingredient/leche', grams: 120 },
  { ingredientId: 'gos:ingredient/huevo', grams: 50 },
  { ingredientId: 'gos:ingredient/aceite', grams: 15 },
]

let failed = false
for (const [label, input] of [
  ['four ingredients x100g', items],
  ['mixed plate', mixed],
]) {
  const before = await clientFor(develop).nutritionFor(input)
  const after = await clientFor(current).nutritionFor(input)
  const same = JSON.stringify(before) === JSON.stringify(after)
  console.log(`${label}: ${same ? 'IDENTICAL' : 'DIFFERENT'}`)
  if (!same) {
    failed = true
    console.log('develop:', JSON.stringify(before, null, 2))
    console.log('branch :', JSON.stringify(after, null, 2))
  } else {
    console.log(JSON.stringify(after))
  }
}
process.exit(failed ? 1 : 0)
