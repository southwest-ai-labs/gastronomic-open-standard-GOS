// site/src/pages/api/health.ts — honest health probe for a static API.
//
// GOS is a static site: there is no server, no uptime and no database to
// check. The previous response reported `uptime_ms` (always ~0) and a D1
// check that could only ever answer "not bound". Both were invented.
//
// This route reports what is actually verifiable: the build snapshot that is
// being served and the counts it was generated from (`public/api/stats.json`,
// written by generate-api.js from the same scan as `/api/all.json`).

import fs from 'node:fs'
import path from 'node:path'
import type { APIRoute } from 'astro'

const STATS_PATH = path.resolve(process.cwd(), 'public/api/stats.json')

interface Stats {
  generatedAt: string
  dishes: number
  ingredients: number
  substances: number
}

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data, null, 2), {
    status,
    headers: {
      'Content-Type': 'application/json',
      // A build snapshot must never be cached as if it were a live probe.
      'Cache-Control': 'no-store',
    },
  })
}

export const GET: APIRoute = async () => {
  if (!fs.existsSync(STATS_PATH)) {
    throw new Error(
      `stats missing: expected ${STATS_PATH}. Run site/scripts/generate-api.js before building.`,
    )
  }

  const stats = JSON.parse(fs.readFileSync(STATS_PATH, 'utf-8')) as Stats

  return json({
    status: 'ok',
    generatedAt: stats.generatedAt,
    counts: {
      dishes: stats.dishes,
      ingredients: stats.ingredients,
      substances: stats.substances,
    },
    contract: 'v1',
  })
}
