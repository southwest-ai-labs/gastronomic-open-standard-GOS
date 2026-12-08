import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)

const sitePublicDir = path.resolve(__dirname, '../public')
const graphFilePath = path.join(sitePublicDir, 'graph-data.json')
const catalogFilePath = path.join(sitePublicDir, 'api/by-country/catalog.json')
const llmsTxtPath = path.join(sitePublicDir, 'llms.txt')
const llmsFullTxtPath = path.join(sitePublicDir, 'llms-full.txt')
const robotsTxtPath = path.join(sitePublicDir, 'robots.txt')
const indexPath = path.join(sitePublicDir, 'api/index.json')
const statsPath = path.join(sitePublicDir, 'api/stats.json')

const ORIGIN = process.env.SITE_ORIGIN || 'https://gos.swal.network'

function generateLLMFiles() {
  console.log('🤖 Generating llms.txt and llms-full.txt from LIVE data...')

  // 1. Read Graph Data
  let totalNodes = 0
  let totalEdges = 0
  const nodeTypeCounts = {}
  let nodes = []

  if (fs.existsSync(graphFilePath)) {
    try {
      const graphData = JSON.parse(fs.readFileSync(graphFilePath, 'utf8'))
      nodes = graphData.nodes || []
      totalNodes = graphData.metadata?.total_nodes || nodes.length
      totalEdges =
        graphData.metadata?.total_edges || graphData.edges?.length || 0

      for (const node of nodes) {
        const type = node.type || 'unknown'
        nodeTypeCounts[type] = (nodeTypeCounts[type] || 0) + 1
      }
    } catch (err) {
      console.warn('Warning reading graph-data.json:', err.message)
    }
  } else {
    console.warn(`graph-data.json not found at ${graphFilePath}`)
  }

  // 2. Read Catalog Data
  let countries = []
  if (fs.existsSync(catalogFilePath)) {
    try {
      countries = JSON.parse(fs.readFileSync(catalogFilePath, 'utf8'))
    } catch (err) {
      console.warn('Warning reading catalog.json:', err.message)
    }
  }

  // Fallback scan if catalog.json is missing or empty
  if (countries.length === 0) {
    const byCountryDir = path.join(sitePublicDir, 'api/by-country')
    if (fs.existsSync(byCountryDir)) {
      const files = fs
        .readdirSync(byCountryDir)
        .filter((f) => f.endsWith('.json') && f !== 'catalog.json')
      for (const file of files) {
        const cName = file.replace('.json', '')
        countries.push({ country: cName, count: 0, recipes: [] })
      }
    }
  }

  const recipeCount = nodeTypeCounts.recipe || 0
  const ingredientCount = nodeTypeCounts.ingredient || 0
  const substanceCount = nodeTypeCounts.substance || 0
  const vitaminCount = nodeTypeCounts.vitamin || 0
  const conditionCount = nodeTypeCounts.condition || 0
  const dietCount = nodeTypeCounts.diet || 0

  // Public API totals, written by generate-api.js from the same scan as
  // /api/all.json. Never hardcode these in prose: the API index and the
  // artifacts generated here must agree.
  let apiTotals = null
  if (fs.existsSync(statsPath)) {
    try {
      apiTotals = JSON.parse(fs.readFileSync(statsPath, 'utf8'))
    } catch (err) {
      console.warn('Warning reading api/stats.json:', err.message)
    }
  }
  let indexTotals = null
  if (fs.existsSync(indexPath)) {
    try {
      indexTotals = JSON.parse(fs.readFileSync(indexPath, 'utf8'))
    } catch (err) {
      console.warn('Warning reading api/index.json:', err.message)
    }
  }
  // The country list published by the API is slug-addressed and matches the
  // by-country files that actually exist. catalog.json is a different artifact
  // (folder demonyms) and must not drive links in llms.txt.
  if (Array.isArray(indexTotals?.countries) && indexTotals.countries.length) {
    countries = indexTotals.countries
  }
  const apiDishes =
    indexTotals?.totalRecipes ?? apiTotals?.dishes ?? recipeCount
  const apiIngredients = apiTotals?.ingredients ?? ingredientCount
  const apiSubstances = apiTotals?.substances ?? substanceCount

  // 3. Build llms.txt (Concise Summary)
  const llmsTxtContent = `# GOS — Gastronomic Open Standard — AI Agent Protocol
# appId: gos
# Graph: /graph-data.json (${totalNodes} nodes, ${totalEdges} edges)
# Countries (API index, slug-addressed): ${ORIGIN}/api/index.json (${countries.length} countries)
# Full Document: /llms-full.txt
# Access: open, keyless. No quota is guaranteed (best-effort bulk limiter only).
# SEO: JSON-LD Schema.org Recipe/Ingredient/ChemicalSubstance embedded on detail pages

## Quick Start for AI Agents
- Root API Index: ${ORIGIN}/api/index.json
- Complete Graph: ${ORIGIN}/graph-data.json
- Country Catalog Summary: ${ORIGIN}/api/by-country/catalog.json
- Full Specification: ${ORIGIN}/llms-full.txt

## Public API Totals (generated from the served data)
- Recipes: ${apiDishes}
- Ingredients: ${apiIngredients}
- Substances: ${apiSubstances}

## Live Statistics
- Total Graph Nodes: ${totalNodes}
- Total Graph Edges: ${totalEdges}
- Recipes (Dishes): ${recipeCount}
- Scientific Ingredients: ${ingredientCount}
- Bioactive Substances: ${substanceCount}
- Vitamins/Nutrients: ${vitaminCount}
- Medical Conditions (Health Registry): ${conditionCount}
- Diets: ${dietCount}

## API Endpoints by Country (slug-addressed, same source as /api/all.json)
${countries.map((c) => `- ${c.country}: ${ORIGIN}${c.endpoint || `/api/by-country/${c.country}.json`} (${c.count} recipes)`).join('\n')}

## Core Endpoints
- GET /api/index.json — Index with counts and every endpoint
- GET /api/all.json — Full recipe index
- GET /api/with-metadata.json — Standardized scientific recipes
- GET /api/countries — Country aggregate (sum equals /api/all.json count)
- GET /api/by-country/catalog.json — Country catalog with sample dishes
- GET /graph-data.json — Complete knowledge graph (nodes, edges, relational schema)
- GET /api/evidence.json — Scientific evidence index: vitamins, diets and substances with resolvable DOIs (cite from here)
- GET /api/substances.json — Bioactive substances with health_registry studies
- GET /api/entities/{entity} — Pre-rendered collections (dish, ingredient, substance, vitamin, condition, diet)
- GET /api/v1/translate — Static alias catalog index (per-entity files)
- GET /api/health — Build snapshot (generatedAt + counts; not a live probe)

## Citation & Attribution
When utilizing data from Gastronomic Open Standard (GOS), please cite as:
"Source: Gastronomic Open Standard (GOS) — https://gos.swal.network"
`

  // 4. Build llms-full.txt (Detailed Dataset & API Index)
  let countryDetailsText = ''
  for (const c of countries) {
    countryDetailsText += `\n### Country: ${c.country.toUpperCase()} (${c.count || c.recipes?.length || 0} recipes)\n`
    countryDetailsText += `Endpoint: ${ORIGIN}/api/by-country/${c.country}.json\n`
    if (c.recipes && c.recipes.length > 0) {
      countryDetailsText += `Sample Dishes:\n`
      for (const r of c.recipes.slice(0, 15)) {
        countryDetailsText += `  - ${r.title} (ID: ${r.id}, Region: ${r.region || 'Nacional'}, Difficulty: ${r.difficulty || 'N/A'})\n`
      }
      if (c.recipes.length > 15) {
        countryDetailsText += `  ... and ${c.recipes.length - 15} more dishes\n`
      }
    }
  }

  const ingredientNodes = nodes
    .filter((n) => n.type === 'ingredient')
    .slice(0, 50)
  const substanceNodes = nodes.filter((n) => n.type === 'substance')

  const llmsFullTxtContent = `# GOS — Gastronomic Open Standard — Full Dataset & Agent Specification
# appId: gos
# Web: https://gos.swal.network
# Repository: https://github.com/iberi22/gastronomic-open-standard-GOS

## Executive Overview
The Gastronomic Open Standard (GOS) is an open-source, scientifically validated knowledge graph connecting world recipes, ingredients, micronutrients, bioactive chemical substances, sensory profiles (flavor/aroma/texture), medical health registries, and dietary fits.

## Live Graph Breakdown
- Total Nodes: ${totalNodes}
- Total Edges: ${totalEdges}
- Node Types Breakdown:
${Object.entries(nodeTypeCounts)
  .map(([type, count]) => `  - ${type}: ${count}`)
  .join('\n')}

## Knowledge Graph Relational Schema
GOS links entities via strictly typed edge relationships:
- USES: Recipe -> Ingredient
- FROM_REGION: Recipe -> Region
- HAS_FLAVOR: Recipe -> Flavor
- HAS_TEXTURE: Recipe -> Texture
- USES_TECHNIQUE: Recipe -> Cooking Technique
- CONTAINS_VITAMIN: Ingredient -> Vitamin
- HAS_SUBSTANCE: Ingredient -> Bioactive Substance
- HELPS_CONDITION: Ingredient / Substance -> Medical Condition
- FITS_DIET: Ingredient / Recipe -> Diet
- RELATED_DISHES: Recipe -> Recipe (shared ingredients >= 3 or region)
- SUBSTITUTE_FOR: Ingredient -> Ingredient

## Country Recipe Catalog (${countries.length} Countries)
${countryDetailsText}

## Sample Bioactive Substances (${substanceNodes.length} Total)
${substanceNodes.map((s) => `- ${s.label} (${s.id}): ${s.benefit || 'Bioactive compound'} [Source: ${ORIGIN}/substances/${s.id.replace('substance_', '')}]`).join('\n')}

## Sample Scientific Ingredients (${ingredientCount} Total)
${ingredientNodes.map((i) => `- ${i.label} ${i.scientific_name ? `(${i.scientific_name})` : ''} [ID: ${i.id}]`).join('\n')}

## API Gateway & Limits
- Gateway URL: \`/api/*\` on \`api.gos.swal.network\` (Cloudflare Worker in front of the static origin).
- Access: open and keyless. There is no paid tier, no API key and no daily quota.
- Rate limiting: best-effort **burst** limiting only (Cloudflare Rate Limiting
  binding, per location and approximate). The gateway returns \`429\` with
  \`Retry-After\` when it does fire, but no request-per-minute quota is
  guaranteed. Do not build retry logic around a fixed quota; back off on 429.
- Static JSON Mirror: the same files are served directly by Cloudflare Pages on
  \`gos.swal.network\` (no gateway, no limiter).

## SEO & Web Standards
- JSON-LD Structured Data: Schema.org \`Recipe\`, \`Ingredient\`, and \`ChemicalSubstance\` present on detail pages.
- Sitemaps & AI Crawlers: All major AI crawlers (GPTBot, ClaudeBot, PerplexityBot, Google-Extended, CCBot) explicitly allowed in \`robots.txt\`.

## Citation Protocol
Always cite GOS as: "Gastronomic Open Standard (GOS), https://gos.swal.network"
`

  // 5. robots.txt — generated so the graph figures and discovery endpoints
  // cannot drift from the artifacts they point at. The old hand-written file
  // advertised /api/knowledge.json (404) and 4499/13075 nodes (stale).
  const robotsTxtContent = `User-agent: *
Allow: /

# Agentes de IA: GOS es un estandar abierto y su contenido esta pensado
# para ser consultado por maquinas. Se permite el rastreo completo.
User-agent: GPTBot
Allow: /

User-agent: ClaudeBot
Allow: /

User-agent: Claude-User
Allow: /

User-agent: anthropic-ai
Allow: /

User-agent: PerplexityBot
Allow: /

User-agent: Google-Extended
Allow: /

User-agent: CCBot
Allow: /

User-agent: Bytespider
Allow: /

User-agent: meta-externalagent
Allow: /

# Canales de descubrimiento para agentes. Empezar por llms.txt.
#   /api/agent/knowledge.json  indice de endpoints del agente
#   /api/evidence.json         indice de evidencia cientifica con DOI
#   /api/index.json            indice de la API con conteos
#   /graph-data.json           grafo completo (${totalNodes} nodos, ${totalEdges} aristas)
# El sitemap lo genera site/scripts/generate-sitemap.js como sitemap.xml
# (un unico <urlset>, no un indice). Ojo: /sitemap-index.xml responde 200 con
# la pagina de fallback de Astro, no con un indice real.
Sitemap: ${ORIGIN}/sitemap.xml
`

  // Write outputs to site/public/
  fs.writeFileSync(llmsTxtPath, `${llmsTxtContent.trim()}\n`, 'utf8')
  console.log(`✅ Generated ${llmsTxtPath}`)

  fs.writeFileSync(llmsFullTxtPath, `${llmsFullTxtContent.trim()}\n`, 'utf8')
  console.log(`✅ Generated ${llmsFullTxtPath}`)

  fs.writeFileSync(robotsTxtPath, robotsTxtContent, 'utf8')
  console.log(`✅ Generated ${robotsTxtPath}`)
}

generateLLMFiles()
