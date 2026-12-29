import { describe, expect, it } from 'vitest'
import { fuzzySearch } from './fuzzy-search'

interface SampleItem extends Record<string, unknown> {
  id: string
  name: string
  scientific_name?: string
  region?: string
}

const catalog: SampleItem[] = [
  {
    id: 'ajo',
    name: 'Ajo',
    scientific_name: 'Allium sativum',
    region: 'Global',
  },
  {
    id: 'platano',
    name: 'Plátano maduro',
    scientific_name: 'Musa paradisiaca',
    region: 'Colombia',
  },
  { id: 'bandeja', name: 'Bandeja Paisa', region: 'Antioquia' },
  {
    id: 'aguacate',
    name: 'Aguacate',
    scientific_name: 'Persea americana',
    region: 'Andina',
  },
]

describe('fuzzySearch', () => {
  it('normaliza tildes y prioriza coincidencia exacta', () => {
    const res = fuzzySearch(catalog, 'platano maduro', { keys: ['name'] })
    expect(res.length).toBeGreaterThan(0)
    expect(res[0].item.id).toBe('platano')
    expect(res[0].score).toBe(0)
  })

  it('busca en múltiples campos como nombre científico', () => {
    const res = fuzzySearch(catalog, 'Allium', {
      keys: ['name', 'scientific_name'],
    })
    expect(res[0]?.item.id).toBe('ajo')
  })

  it('tolera errores tipográficos leves', () => {
    const res = fuzzySearch(catalog, 'aguacte', {
      keys: ['name'],
      threshold: 0.4,
    })
    expect(res.some((r) => r.item.id === 'aguacate')).toBe(true)
  })

  it('devuelve todos los elementos cuando la consulta está vacía', () => {
    const res = fuzzySearch(catalog, '   ', { keys: ['name'] })
    expect(res).toHaveLength(catalog.length)
  })
})
