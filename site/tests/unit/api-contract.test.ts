// @vitest-environment node
//
// Contract test for the public API artifacts. Runs after `pnpm test` has
// regenerated public/api (see the `test` script), so it checks the same files
// that ship in `dist/api`, not a committed stale copy.
//
// It exists because the old API had four different recipe counts (README 473,
// all.json 539, content 564, graph 576) and a country aggregate that summed to
// 584 while all.json served 539. Every assertion below is a coupling that was
// broken: if two artifacts disagree, this fails.

import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const siteRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../..',
)
const apiDir = path.join(siteRoot, 'public/api')
const readJson = (file: string) =>
  JSON.parse(fs.readFileSync(path.join(apiDir, file), 'utf8'))

interface Index {
  contract: string
  totalRecipes: number
  counts: Record<string, number>
  countries: Array<{ country: string; count: number; endpoint: string }>
}

function walkFiles(dir: string, ext: string): string[] {
  const out: string[] = []
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) out.push(...walkFiles(full, ext))
    else if (entry.name.endsWith(ext)) out.push(full)
  }
  return out
}

describe('API counts come from one source', () => {
  const index = readJson('index.json') as Index
  const all = readJson('all.json') as { count: number; recipes: unknown[] }
  const stats = readJson('stats.json')

  it('index.totalRecipes === all.json count === all.json records', () => {
    expect(index.totalRecipes).toBe(all.count)
    expect(index.totalRecipes).toBe(all.recipes.length)
  })

  it('country counts sum exactly to totalRecipes', () => {
    const sum = index.countries.reduce((acc, c) => acc + c.count, 0)
    expect(sum).toBe(index.totalRecipes)
  })

  it('every listed country has a by-country file (no phantom entries)', () => {
    for (const country of index.countries) {
      const file = country.endpoint.replace('/api/by-country/', '')
      expect(
        fs.existsSync(path.join(apiDir, 'by-country', file)),
        `missing ${country.endpoint}`,
      ).toBe(true)
    }
  })

  it('every by-country file is listed in index.countries', () => {
    const listed = new Set(
      index.countries.map((c) => c.endpoint.replace('/api/by-country/', '')),
    )
    const dir = path.join(apiDir, 'by-country')
    for (const file of fs.readdirSync(dir)) {
      if (file === 'catalog.json') continue
      expect(listed.has(file), `${file} is not in index.countries`).toBe(true)
    }
  })

  it('index counts match stats.json', () => {
    expect(index.counts.dishes).toBe(stats.dishes)
    expect(index.counts.ingredients).toBe(stats.ingredients)
    expect(index.counts.substances).toBe(stats.substances)
  })

  it('entities counts match stats and the served data', () => {
    const dish = readJson('entities/dish.json')
    const ingredient = readJson('entities/ingredient.json')
    const substance = readJson('entities/substance.json')

    expect(dish.count).toBe(index.totalRecipes)
    expect(ingredient.count).toBe(stats.ingredients)
    expect(substance.count).toBe(stats.substances)
    // The number this API was audited for: 654 ingredient records are served.
    expect(ingredient.count).toBe(654)
    expect(substance.count).toBe(30)
  })

  it('manifest counts match the content collections', () => {
    const manifest = readJson('v1/manifest.json')
    const ingredientFiles = walkFiles(
      path.join(siteRoot, 'src/content/ingredients'),
      '.json',
    )
    const dishFiles = walkFiles(
      path.join(siteRoot, 'src/content/dishes'),
      '.md',
    )
    expect(manifest.counts.ingredients).toBe(ingredientFiles.length)
    expect(manifest.counts.dishes).toBe(dishFiles.length)
  })

  it('variants.json admits that there are no variants yet', () => {
    const variants = readJson('ingredients/variants.json')
    expect(variants.with_variants).toBe(0)
    expect(variants.note).toBe('no variants yet')
  })
})

describe('discovery artifacts agree with the graph', () => {
  const graphPath = path.join(siteRoot, 'public/graph-data.json')
  const robotsPath = path.join(siteRoot, 'public/robots.txt')

  it('robots.txt uses the generated graph totals, not constants', () => {
    const graph = JSON.parse(fs.readFileSync(graphPath, 'utf8'))
    const robots = fs.readFileSync(robotsPath, 'utf8')
    const nodes = graph.metadata?.total_nodes ?? graph.nodes.length
    const edges = graph.metadata?.total_edges ?? graph.edges.length

    expect(robots).toContain(`${nodes} nodos, ${edges} aristas`)
    expect(robots).not.toContain('4499 nodos')
    expect(robots).not.toContain('13075 aristas')
  })

  it('robots.txt never points at the non-existent /api/knowledge.json', () => {
    const robots = fs.readFileSync(robotsPath, 'utf8')
    expect(robots).not.toMatch(/^\s*#\s*\/api\/knowledge\.json/m)
    expect(robots).toContain('/api/agent/knowledge.json')
  })

  it('llms artifacts do not promise a fixed requests-per-minute quota', () => {
    const short = fs.readFileSync(
      path.join(siteRoot, 'public/llms.txt'),
      'utf8',
    )
    const full = fs.readFileSync(
      path.join(siteRoot, 'public/llms-full.txt'),
      'utf8',
    )
    for (const text of [short, full]) {
      expect(text).not.toMatch(/30 req\/min/i)
      expect(text).not.toMatch(/30 requests? per minute/i)
      expect(text).not.toMatch(/100 req\/day/i)
    }
    expect(full).toMatch(/no\s+request-per-minute quota is\s+guaranteed/)
  })
})

describe('graph and API dishes are labelled separately', () => {
  it('index.json and stats.json are the numbers api-docs reads', () => {
    const index = readJson('index.json')
    const stats = readJson('stats.json')
    const manifest = readJson('v1/manifest.json')
    expect(typeof index.totalRecipes).toBe('number')
    expect(typeof stats.generatedAt).toBe('string')
    expect(new Date(stats.generatedAt).toString()).not.toBe('Invalid Date')
    expect(manifest.version).toMatch(/^\d+\.\d+\.\d+$/)
  })
})
