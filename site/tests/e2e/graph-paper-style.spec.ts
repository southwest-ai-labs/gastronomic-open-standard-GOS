import { expect, test } from '@playwright/test'

// Verifica el contrato visual del grafo "paper & ink":
//  - un solo marco (hairline SWAL) y una sola tinta
//  - 2 tonos: el color de nodo es tinta con alfa (sin colores por tipo)
//  - encuadrado al viewport (cobertura > 0.85)
//  - filtros y ficha funcionan, consola limpia

interface GeDebug {
  visible: number
  coverage: { x: number; y: number; fill: number }
}

type GeWindow = Window & { __geDebug?: () => GeDebug }

test('grafo paper-ink: sin bordes, encuadrado, filtros y ficha', async ({
  page,
}) => {
  const errors: string[] = []
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  page.on('pageerror', (e) => errors.push(String(e)))

  await page.goto('/graph', { waitUntil: 'domcontentloaded', timeout: 60000 })
  await page.waitForSelector('#ge-canvas canvas', { timeout: 30000 })
  await page.waitForFunction(() => Boolean((window as GeWindow).__geDebug), {
    timeout: 30000,
  })
  await page.waitForTimeout(1500)

  // 1. lienzo sin bordes ni radio, con fondo propio (papel)
  const style = await page.evaluate(() => {
    const el = document.getElementById('ge-wrapper')
    if (!el) return null
    const cs = getComputedStyle(el)
    return {
      border: cs.borderTopWidth,
      radius: cs.borderRadius,
      bg: cs.backgroundColor,
    }
  })
  expect(style).not.toBeNull()
  // El contrato "lienzo desnudo" (border 0, radius 0) era de la fase paper-ink
  // previa a integrar el tema SWAL. GraphExplorer.astro hoy enmarca el lienzo
  // con 1px de --swal-border y el radio de la escala. Se verifica el marco
  // deliberado, no la ausencia de marco.
  expect(style?.border).toBe('1px')
  expect(Number.parseFloat(style?.radius ?? '0')).toBeGreaterThan(0)
  expect(style?.bg).not.toBe('rgba(0, 0, 0, 0)')

  // 2. monocromo: todos los nodos comparten una misma tinta (sin color por tipo).
  //    La tinta del tema es un negro cálido (28,25,23 en claro, 245,245,244 en
  //    oscuro), así que los canales no son idénticos: se exige una tinta neutra
  //    (spread <= 8) y, sobre todo, UNA sola tinta para todos los tipos.
  const colors = await page.evaluate(() => {
    const w = window as GeWindow & {
      __ge?: {
        graph: {
          forEachNode: (cb: (id: string, a: { color: string }) => void) => void
        }
      }
    }
    const out: string[] = []
    w.__ge?.graph.forEachNode((_id, a) => {
      if (out.length < 40) out.push(a.color)
    })
    return out
  })
  expect(colors.length).toBeGreaterThan(0)
  const tints = colors.map((c) => {
    const m = c.match(/rgba?\((\d+)\s*,\s*(\d+)\s*,\s*(\d+)/)
    expect(m, `color no-rgba: ${c}`).not.toBeNull()
    const r = Number(m?.[1])
    const g = Number(m?.[2])
    const b = Number(m?.[3])
    expect(
      Math.max(r, g, b) - Math.min(r, g, b),
      `tinta no neutra: ${c}`,
    ).toBeLessThanOrEqual(8)
    return `${r},${g},${b}`
  })
  expect(new Set(tints).size, `tintas distintas: ${[...new Set(tints)]}`).toBe(
    1,
  )

  // 3. encuadre: el grafo llena el lienzo
  const dbg = await page.evaluate(() => (window as GeWindow).__geDebug?.())
  expect(dbg?.visible ?? 0).toBeGreaterThan(300)
  expect(dbg?.coverage.fill ?? 0).toBeGreaterThan(0.85)

  // 4. filtros por tipo cambian la capa visible
  const before = await page.textContent('#ge-visible-count')
  await page.click('.ge-filter-btn[data-type="condition"]')
  await page.waitForTimeout(700)
  const after = await page.textContent('#ge-visible-count')
  expect(after).not.toBe(before)

  // 5. búsqueda → ficha lateral
  await page.fill('#ge-search-input', 'ajo')
  await page.waitForTimeout(500)
  const results = page.locator('.ge-search-item')
  await expect(results.first()).toBeVisible()
  await results.first().click()
  await page.waitForTimeout(1200)
  await expect(page.locator('#ge-detail')).toHaveClass(/open/)
  await expect(page.locator('#ge-detail-title')).not.toBeEmpty()

  expect(errors).toEqual([])
})

test('grafo paper-ink: móvil 390 sin overflow horizontal', async ({
  browser,
}) => {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
  })
  const page = await context.newPage()
  const errors: string[] = []
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  await page.goto('/graph', { waitUntil: 'domcontentloaded', timeout: 60000 })
  await page.waitForSelector('#ge-canvas canvas', { timeout: 30000 })
  await page.waitForFunction(() => Boolean((window as GeWindow).__geDebug), {
    timeout: 30000,
  })
  await page.waitForTimeout(1500)
  const dbg = await page.evaluate(() => (window as GeWindow).__geDebug?.())
  expect(dbg?.coverage.fill ?? 0).toBeGreaterThan(0.85)
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth + 1,
  )
  expect(overflow).toBe(false)
  expect(errors).toEqual([])
  await context.close()
})
