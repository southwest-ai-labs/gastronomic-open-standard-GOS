// @vitest-environment node

import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import matter from '../../scripts/lib/frontmatter.mjs'

const dishFile = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  '../content/dishes/china/principales/mapo-doufu.md',
)

describe('zero-dep frontmatter parser', () => {
  it('parsea correctamente la ficha real de mapo-doufu.md', () => {
    const raw = readFileSync(dishFile, 'utf8')
    const { data, content } = matter(raw)

    expect(data.title).toBe('Mapo Doufu (Mapo Tofu)')
    expect(data.region).toBe('China')
    expect(data.servings).toBe(4)
    expect(data.allergens).toEqual(['soybeans', 'unknown'])
    expect(data.source).toEqual({
      name: 'Xiachufang Food Recipes',
      url: 'https://www.xiachufang.com/recipe/1000182/',
      date_retrieved: '2026-09-03',
    })
    expect(data.main_ingredient_slugs).toEqual([null, null, null, null, null])
    expect(data.nutrition).toEqual({
      calories: 310,
      macros: {
        protein_g: 20,
        fat_g: 21,
        carbs_g: 10,
      },
    })
    expect(content).toContain('# 麻婆豆腐')
  })

  it('soporta stringify y round-trip de objetos anidados y listas', () => {
    const original = {
      title: 'Ajiaco Santafereño',
      servings: 6,
      source: {
        name: 'GOS',
        url: 'https://gos.swal.network/',
      },
      tags: ['colombia', 'sopas'],
    }
    const md = matter.stringify('# Ajiaco\n\nSopa tradicional.', original)
    const reparsed = matter(md)

    expect(reparsed.data).toEqual(original)
    expect(reparsed.content).toContain('# Ajiaco')
  })
})
