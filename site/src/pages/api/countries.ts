// site/src/pages/api/countries.ts — country aggregate for the public API.
//
// Source of truth: `public/api/index.json`, written by
// `site/scripts/generate-api.js` from the SAME scan that produces
// `/api/all.json`. That guarantees three things that the previous route (built
// from Astro collection ids) did not:
//
//   - slugs (`colombia`), not folder demonyms (`colombian`);
//   - the sum of `count` equals `index.totalRecipes` exactly;
//   - no phantom entry: a country is listed only if its
//     `/api/by-country/<slug>.json` file is actually generated.
//
// `public/api/**` is a build artifact (gitignored), so prebuild must run
// generate-api.js before astro build. If the file is missing, the route fails
// loudly at build time instead of inventing counts.

import fs from 'node:fs'
import path from 'node:path'
import type { APIRoute } from 'astro'

const INDEX_PATH = path.resolve(process.cwd(), 'public/api/index.json')

interface CountryEntry {
  country: string
  count: number
  endpoint: string
}

export const GET: APIRoute = async () => {
  if (!fs.existsSync(INDEX_PATH)) {
    throw new Error(
      `countries source missing: expected ${INDEX_PATH}. Run site/scripts/generate-api.js before building.`,
    )
  }

  const index = JSON.parse(fs.readFileSync(INDEX_PATH, 'utf-8')) as {
    totalRecipes: number
    countries: CountryEntry[]
  }
  const countries = index.countries
  const total = countries.reduce((sum, c) => sum + c.count, 0)

  // Fail the build if the two artifacts ever disagree. A silent mismatch here
  // is exactly the bug this route exists to prevent.
  if (total !== index.totalRecipes) {
    throw new Error(
      `countries total (${total}) != index.totalRecipes (${index.totalRecipes})`,
    )
  }

  return new Response(
    JSON.stringify(
      {
        total,
        source: '/api/all.json',
        countries,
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
