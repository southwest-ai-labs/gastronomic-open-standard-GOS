import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import matter from './lib/frontmatter.mjs'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)

const ORIGIN = process.env.SITE_ORIGIN || 'https://gos.swal.network'

const repoRoot = path.resolve(__dirname, '../../')
const dishesDir = path.join(repoRoot, 'dishes')
const contentDir = path.join(__dirname, '../src/content')
const apiDir = path.join(__dirname, '../public/api')

// Language detection patterns
const LANGUAGE_PATTERNS = {
  spanish: /[áéíóúñ¿¡]/i,
  english: /^[a-zA-Z0-9\s\-_.,!?'"()]+$/,
}

// Country/region detection
// Folder under dishes/ (demonym) -> country slug. Folders not listed here
// fall back to the folder name itself, never to 'unknown'.
const COUNTRY_MAPPING = {
  american: 'united-states',
  argentinian: 'argentina',
  bangladeshi: 'bangladesh',
  brazilian: 'brazil',
  chilean: 'chile',
  china: 'china',
  colombian: 'colombia',
  cuban: 'cuba',
  dominican: 'dominican-republic',
  french: 'france',
  greek: 'greece',
  indian: 'india',
  italian: 'italy',
  japanese: 'japan',
  mexican: 'mexico',
  moroccan: 'morocco',
  peruvian: 'peru',
  'puerto-rican': 'puerto-rico',
  spanish: 'spain',
  thai: 'thailand',
}

/**
 * Detect language from text content
 */
function detectLanguage(text) {
  if (LANGUAGE_PATTERNS.spanish.test(text)) return 'spanish'
  return 'english'
}

/**
 * Extract country from file path
 */
function extractCountry(filePath) {
  const parts = filePath.split(path.sep)
  const dishesIndex = parts.indexOf('dishes')
  if (dishesIndex === -1) return 'unknown'

  // Only a folder directly containing recipes/subfolders counts, not a file
  // sitting at the root of dishes/.
  if (parts.length <= dishesIndex + 2) return 'unknown'
  const category = parts[dishesIndex + 1]
  return COUNTRY_MAPPING[category] || category
}

/**
 * Parse markdown file and extract metadata
 */
function parseRecipe(filePath) {
  const content = fs.readFileSync(filePath, 'utf-8')
  const parsed = matter(content)

  // Detect language from content
  const language = detectLanguage(parsed.content)
  const country = extractCountry(filePath)

  // Extract title
  let title = parsed.data.title
  if (!title) {
    // Try to extract from first heading
    const match = parsed.content.match(/^#\s+(.+)$/m)
    title = match ? match[1] : path.basename(filePath, '.md')
  }

  // Build recipe object
  const recipe = {
    id: path
      .relative(dishesDir, filePath)
      .replace(/\\/g, '/')
      .replace('.md', ''),
    title: title,
    language: language,
    country: country,
    hasMetadata: Object.keys(parsed.data).length > 0,
    metadata: parsed.data,
    category: parsed.data.categories || [],
    difficulty: parsed.data.difficulty || null,
    prepTime: parsed.data.prep_time || null,
    cookTime: parsed.data.cook_time || null,
    servings: parsed.data.servings || null,
    mainIngredients: parsed.data.main_ingredients || [],
    tags: parsed.data.tags || [],
    filePath: path.relative(repoRoot, filePath).replace(/\\/g, '/'),
  }

  return recipe
}

/**
 * Reviewed Chinese dishes. `copy-content.js` publishes exactly these three into
 * the site, so the API must serve them too; the rest of `dishes/china/` stays
 * out (unreviewed, mostly CJK). Keep this list in sync with copy-content.js.
 */
const REVIEWED_CHINA_DISHES = new Set([
  'china/principales/mapo-doufu.md',
  'china/principales/gongbao-jiding.md',
  'china/principales/huiguo-rou.md',
])

/** Canonical dish exclusion rule (mirrors the Phase 3 set): no README and no
 * regional `recetas_*` index files, which are navigation, not recipes. */
function isExcludedDish(relativePath) {
  const name = path.basename(relativePath)
  if (name === 'README.md') return true
  if (/^recetas_.*\.md$/i.test(name)) return true
  return false
}

/**
 * Scan all recipe files
 */
function scanRecipes() {
  const recipes = []

  function scanDir(dir) {
    const entries = fs.readdirSync(dir, { withFileTypes: true })

    for (const entry of entries) {
      const fullPath = path.join(dir, entry.name)
      const relativePath = path
        .relative(dishesDir, fullPath)
        .replace(/\\/g, '/')

      if (entry.isDirectory()) {
        if (/[\u4e00-\u9fa5]/.test(entry.name)) continue
        scanDir(fullPath)
      } else if (
        entry.isFile() &&
        entry.name.endsWith('.md') &&
        !isExcludedDish(relativePath)
      ) {
        if (/[\u4e00-\u9fa5]/.test(entry.name)) continue
        if (
          relativePath.startsWith('china/') &&
          !REVIEWED_CHINA_DISHES.has(relativePath)
        ) {
          continue
        }
        try {
          const recipe = parseRecipe(fullPath)
          // Las fichas alias (`canonical_id`) apuntan a un plato ya servido:
          // publicarlas como receta infla el conteo y duplica el dato.
          // `docs/stats.json` cuenta 534 fichas reales, no 536.
          if (recipe.metadata?.canonical_id) continue
          recipes.push(recipe)
        } catch (error) {
          console.error(`Error parsing ${fullPath}:`, error.message)
        }
      }
    }
  }

  scanDir(dishesDir)
  return recipes
}

/**
 * Group recipes by language and country
 */
function groupRecipes(recipes) {
  const grouped = {
    byLanguage: {},
    byCountry: {},
    byLanguageAndCountry: {},
    withMetadata: recipes.filter((r) => r.hasMetadata),
    withoutMetadata: recipes.filter((r) => !r.hasMetadata),
  }

  recipes.forEach((recipe) => {
    // By language
    if (!grouped.byLanguage[recipe.language]) {
      grouped.byLanguage[recipe.language] = []
    }
    grouped.byLanguage[recipe.language].push(recipe)

    // By country
    if (!grouped.byCountry[recipe.country]) {
      grouped.byCountry[recipe.country] = []
    }
    grouped.byCountry[recipe.country].push(recipe)

    // By language and country
    const key = `${recipe.language}/${recipe.country}`
    if (!grouped.byLanguageAndCountry[key]) {
      grouped.byLanguageAndCountry[key] = []
    }
    grouped.byLanguageAndCountry[key].push(recipe)
  })

  return grouped
}

/**
 * Read a JSON content collection from site/src/content/<name>.
 * Ids are the file path relative to the collection root, without extension,
 * so they match the slugs used by /api/v1 and the vector snapshot.
 */
function readJsonCollection(name) {
  const base = path.join(contentDir, name)
  const records = []
  if (!fs.existsSync(base)) return records

  function walk(dir, rel) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name)
      const next = rel ? `${rel}/${entry.name}` : entry.name
      if (entry.isDirectory()) {
        walk(full, next)
      } else if (entry.name.endsWith('.json')) {
        try {
          const data = JSON.parse(fs.readFileSync(full, 'utf-8'))
          const id = next.replace(/\.json$/, '')
          records.push({ id, ...data })
        } catch (error) {
          console.error(`Error parsing ${full}:`, error.message)
        }
      }
    }
  }

  walk(base, '')
  records.sort((a, b) => String(a.id).localeCompare(String(b.id)))
  return records
}

/**
 * Counts computed once from the same inputs that feed the public API. Every
 * derived artifact (index, health, countries, llms, robots, /api-docs) reads
 * this instead of hardcoding a number.
 */
function computeStats(recipes) {
  const ingredientRecords = readJsonCollection('ingredients')
  // `pending_review/` stubs are staging records: the Astro collection excludes
  // them and the site never publishes them. No public count or entity may
  // include them (they carry placeholder zero nutrition).
  const pendingIngredients = ingredientRecords.filter((i) =>
    String(i.id).startsWith('pending_review/'),
  )
  const ingredients = ingredientRecords.filter(
    (i) => !String(i.id).startsWith('pending_review/'),
  )
  const substances = readJsonCollection('substances')
  const vitamins = readJsonCollection('vitamins')
  const conditions = readJsonCollection('conditions')
  const diets = readJsonCollection('diets')
  const withVariants = ingredients.filter(
    (i) => Array.isArray(i.variants) && i.variants.length > 0,
  ).length

  return {
    generatedAt: new Date().toISOString(),
    source:
      'site/src/content (ingredients, substances, vitamins, conditions, diets) + root dishes/ scan',
    dishes: recipes.length,
    ingredients: ingredients.length,
    ingredientsPendingReview: pendingIngredients.length,
    ingredientsTotal: ingredientRecords.length,
    substances: substances.length,
    vitamins: vitamins.length,
    conditions: conditions.length,
    diets: diets.length,
    variants: {
      ingredients: ingredients.length,
      withVariants,
      note:
        withVariants === 0
          ? 'no variants yet: no ingredient record declares a non-empty variants list'
          : 'variants are copied from each ingredient record',
    },
  }
}

/**
 * Generate API files
 */
function generateAPI() {
  console.log('🔍 Scanning recipes...')
  const recipes = scanRecipes()
  console.log(`✅ Found ${recipes.length} recipes`)

  console.log('📊 Grouping recipes...')
  const grouped = groupRecipes(recipes)

  console.log(`   - With metadata: ${grouped.withMetadata.length}`)
  console.log(`   - Without metadata: ${grouped.withoutMetadata.length}`)

  const stats = computeStats(recipes)
  console.log(
    `   - Ingredients: ${stats.ingredients}, substances: ${stats.substances}`,
  )

  // Clean only what this script owns. Other generators (catalog, vectors,
  // ingredients) write into the same directory and must survive a re-run.
  fs.mkdirSync(apiDir, { recursive: true })
  for (const f of [
    'index.json',
    'all.json',
    'with-metadata.json',
    'without-metadata.json',
    'stats.json',
  ]) {
    fs.rmSync(path.join(apiDir, f), { force: true })
  }
  const entitiesDir = path.join(apiDir, 'entities')
  fs.rmSync(entitiesDir, { recursive: true, force: true })
  fs.mkdirSync(entitiesDir, { recursive: true })
  for (const lang of Object.keys(LANGUAGE_PATTERNS)) {
    fs.rmSync(path.join(apiDir, lang), { recursive: true, force: true })
  }
  const byCountryDir = path.join(apiDir, 'by-country')
  if (fs.existsSync(byCountryDir)) {
    for (const f of fs.readdirSync(byCountryDir)) {
      if (f !== 'catalog.json')
        fs.rmSync(path.join(byCountryDir, f), { force: true })
    }
  }

  console.log('\n📝 Generating API endpoints...')

  // 1. Create index with all available endpoints. `totalRecipes` stays the
  // canonical dish count; `counts` exposes the other totals so consumers do
  // not have to guess. Every number comes from the scan above (stats.json).
  const index = {
    contract: 'v1',
    generatedAt: stats.generatedAt,
    totalRecipes: recipes.length,
    counts: {
      dishes: stats.dishes,
      ingredients: stats.ingredients,
      ingredientsPendingReview: stats.ingredientsPendingReview,
      ingredientsTotal: stats.ingredientsTotal,
      substances: stats.substances,
      vitamins: stats.vitamins,
      conditions: stats.conditions,
      diets: stats.diets,
    },
    languages: Object.keys(grouped.byLanguage).map((lang) => ({
      language: lang,
      count: grouped.byLanguage[lang].length,
      endpoint: `/api/${lang}/index.json`,
    })),
    countries: Object.keys(grouped.byCountry).map((country) => ({
      country: country,
      count: grouped.byCountry[country].length,
      endpoint: `/api/by-country/${country}.json`,
    })),
    endpoints: {
      all: '/api/all.json',
      withMetadata: '/api/with-metadata.json',
      withoutMetadata: '/api/without-metadata.json',
      countries: '/api/countries',
      health: '/api/health',
      entities: '/api/entities/{entity}',
      translate: '/api/v1/translate',
      manifest: '/api/v1/manifest.json',
      stats: '/api/stats.json',
      docs: '/api-docs',
    },
  }

  fs.writeFileSync(
    path.join(apiDir, 'index.json'),
    JSON.stringify(index, null, 2),
  )
  console.log('   ✓ /api/index.json')

  // 1b. Single source of truth for every count in the public artifacts.
  fs.writeFileSync(
    path.join(apiDir, 'stats.json'),
    JSON.stringify(stats, null, 2),
  )
  console.log('   ✓ /api/stats.json')

  // 1c. Entity collections, pre-rendered from the content that the site
  // serves. /api/entities/* reads these files instead of an empty in-memory
  // adapter, so a static deployment never answers count:0.
  const entitySources = {
    dish: recipes,
    // Published ingredients only: `pending_review/` stubs are staging data.
    ingredient: readJsonCollection('ingredients').filter(
      (i) => !String(i.id).startsWith('pending_review/'),
    ),
    substance: readJsonCollection('substances'),
    vitamin: readJsonCollection('vitamins'),
    condition: readJsonCollection('conditions'),
    diet: readJsonCollection('diets'),
  }
  for (const [entity, records] of Object.entries(entitySources)) {
    fs.writeFileSync(
      path.join(entitiesDir, `${entity}.json`),
      JSON.stringify({ entity, count: records.length, records }, null, 2),
    )
    console.log(`   ✓ /api/entities/${entity} (${records.length})`)
  }

  // 2. All recipes
  fs.writeFileSync(
    path.join(apiDir, 'all.json'),
    JSON.stringify({ recipes, count: recipes.length }, null, 2),
  )
  console.log('   ✓ /api/all.json')

  // 3. With/without metadata
  fs.writeFileSync(
    path.join(apiDir, 'with-metadata.json'),
    JSON.stringify(
      { recipes: grouped.withMetadata, count: grouped.withMetadata.length },
      null,
      2,
    ),
  )
  console.log('   ✓ /api/with-metadata.json')

  fs.writeFileSync(
    path.join(apiDir, 'without-metadata.json'),
    JSON.stringify(
      {
        recipes: grouped.withoutMetadata,
        count: grouped.withoutMetadata.length,
      },
      null,
      2,
    ),
  )
  console.log('   ✓ /api/without-metadata.json')

  // 4. By language/country structure
  Object.entries(grouped.byLanguageAndCountry).forEach(([key, recipesList]) => {
    const [language, country] = key.split('/')
    const langDir = path.join(apiDir, language)

    if (!fs.existsSync(langDir)) {
      fs.mkdirSync(langDir, { recursive: true })
    }

    fs.writeFileSync(
      path.join(langDir, `${country}.json`),
      JSON.stringify(
        { recipes: recipesList, count: recipesList.length },
        null,
        2,
      ),
    )
    console.log(
      `   ✓ /api/${language}/${country}.json (${recipesList.length} recipes)`,
    )
  })

  // 5. Language index files
  Object.entries(grouped.byLanguage).forEach(([language, recipesList]) => {
    const langDir = path.join(apiDir, language)

    if (!fs.existsSync(langDir)) {
      fs.mkdirSync(langDir, { recursive: true })
    }

    fs.writeFileSync(
      path.join(langDir, 'index.json'),
      JSON.stringify(
        { recipes: recipesList, count: recipesList.length },
        null,
        2,
      ),
    )
    console.log(
      `   ✓ /api/${language}/index.json (${recipesList.length} recipes)`,
    )
  })

  // 6. Countries directory
  const countriesDir = path.join(apiDir, 'by-country')
  fs.mkdirSync(countriesDir, { recursive: true })

  Object.entries(grouped.byCountry).forEach(([country, recipesList]) => {
    fs.writeFileSync(
      path.join(countriesDir, `${country}.json`),
      JSON.stringify(
        { recipes: recipesList, count: recipesList.length },
        null,
        2,
      ),
    )
    console.log(
      `   ✓ /api/by-country/${country}.json (${recipesList.length} recipes)`,
    )
  })

  console.log('\n✅ API generation complete!')
  console.log(`\n📍 Access your API at:`)
  console.log(`   ${ORIGIN}/api/index.json`)
  console.log(`   ${ORIGIN}/api/spanish/colombia.json`)
}

// Run
generateAPI()
