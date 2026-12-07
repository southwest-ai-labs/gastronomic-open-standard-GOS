import fs from 'node:fs'
import path from 'node:path'
import { expect, test } from '@playwright/test'

// El catálogo por país dejó de ser un "top 20 exacto" en el PR #234: hoy
// /api/by-country/catalog.json lista todas las recetas publicadas de cada
// país. El assert viejo (count === 20) quedó obsoleto y por eso el spec nunca
// pudo entrar en CI. Lo que sigue importando: cada cocina requerida está en el
// catálogo, trae al menos 20 recetas y count coincide con recipes.length.
test.describe('Catálogo mundial por país', () => {
  test('cada país requerido trae al menos 20 recetas y cuenta consistente', async () => {
    const catalogPath = path.resolve(
      process.cwd(),
      'public/api/by-country/catalog.json',
    )
    expect(fs.existsSync(catalogPath)).toBe(true)

    const content = JSON.parse(fs.readFileSync(catalogPath, 'utf8'))
    expect(Array.isArray(content)).toBe(true)

    const requiredCountries = [
      'mexican',
      'japanese',
      'italian',
      'indian',
      'french',
      'thai',
      'spanish',
      'american',
      'moroccan',
      'greek',
    ]

    for (const country of requiredCountries) {
      const entry = content.find(
        (c: { country: string; count: number; recipes: unknown[] }) =>
          c.country === country,
      )
      expect(entry, `${country} no aparece en el catálogo`).toBeDefined()
      expect(entry.recipes.length, `${country}: count no coincide`).toBe(
        entry.count,
      )
      expect(
        entry.count,
        `${country} no llega al top 20`,
      ).toBeGreaterThanOrEqual(20)
    }
  })
})
