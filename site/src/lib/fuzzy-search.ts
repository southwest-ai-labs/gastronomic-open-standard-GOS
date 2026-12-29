export interface FuzzySearchOptions<T> {
  keys: readonly (keyof T | string)[]
  threshold?: number
}

export interface FuzzySearchResult<T> {
  item: T
  score: number
}

function normalize(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
}

function trigrams(value: string): Set<string> {
  const padded = `  ${value} `
  const out = new Set<string>()
  for (let i = 0; i <= padded.length - 3; i++) {
    out.add(padded.slice(i, i + 3))
  }
  return out
}

function trigramDistance(query: string, target: string): number {
  const qSet = trigrams(query)
  const tSet = trigrams(target)
  if (qSet.size === 0 || tSet.size === 0) return 1
  let overlap = 0
  for (const gram of qSet) {
    if (tSet.has(gram)) overlap++
  }
  const dice = (2 * overlap) / (qSet.size + tSet.size)
  return 1 - dice
}

function scoreField(query: string, rawField: string): number {
  const target = normalize(rawField)
  if (!target) return 1
  if (target === query) return 0
  if (target.startsWith(query)) return 0.05
  const idx = target.indexOf(query)
  if (idx !== -1) {
    return 0.1 + Math.min(0.15, (idx / Math.max(target.length, 1)) * 0.15)
  }

  // Multi-word query: every token matches as substring
  const tokens = query.split(/\s+/).filter(Boolean)
  if (tokens.length > 1 && tokens.every((tok) => target.includes(tok))) {
    return 0.18
  }

  // Token-level trigram similarity for typo tolerance
  let best = trigramDistance(query, target)
  const words = target.split(/[^a-z0-9]+/).filter(Boolean)
  for (const word of words) {
    const dist = trigramDistance(query, word)
    if (dist < best) best = dist
  }
  return best
}

function readField<T extends Record<string, unknown>>(
  item: T,
  key: keyof T | string,
): string {
  const val = item[key as keyof T]
  if (val == null) return ''
  if (Array.isArray(val)) return val.map((v) => String(v ?? '')).join(' ')
  return String(val)
}

/**
 * Zero-dependency fuzzy search over static GOS catalogs (replaces fuse.js).
 * Returns matches sorted by ascending score (0 = exact match, 1 = no match).
 */
export function fuzzySearch<T extends Record<string, unknown>>(
  items: readonly T[],
  rawQuery: string,
  options: FuzzySearchOptions<T>,
): FuzzySearchResult<T>[] {
  const query = normalize(rawQuery)
  if (!query) {
    return items.map((item) => ({ item, score: 0 }))
  }

  const threshold = options.threshold ?? 0.35
  const results: FuzzySearchResult<T>[] = []

  for (const item of items) {
    let bestScore = 1
    for (const key of options.keys) {
      const field = readField(item, key)
      if (!field) continue
      const score = scoreField(query, field)
      if (score < bestScore) bestScore = score
      if (bestScore === 0) break
    }
    if (bestScore <= threshold) {
      results.push({ item, score: bestScore })
    }
  }

  results.sort((a, b) => a.score - b.score)
  return results
}
