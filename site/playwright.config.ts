import { defineConfig } from '@playwright/test'

const PROD_BASE = process.env.PRODUCTION_BASE || 'https://gos.swal.network'
const isProductionRun = process.env.RUN_AGAINST_PRODUCTION === '1'

// Public host is https://gos.swal.network. gos-site.pages.dev is the Pages hostname.
const LOCAL_BASE = 'http://localhost:4321'

// La ruta de NixOS solo existe en el escritorio SWAL. En CI hay que dejar que
// Playwright resuelva el Chromium que instala `playwright install`: clavar la
// ruta de NixOS hacia que todos los proyectos fallaran en GitHub Actions.
const CHROMIUM_PATH = process.env.CHROMIUM_PATH

export default defineConfig({
  testDir: './tests/e2e',
  timeout: 30_000,
  fullyParallel: false,
  workers: '50%',
  retries: 1,
  reporter: [['list']],
  use: {
    baseURL: isProductionRun ? PROD_BASE : LOCAL_BASE,
    launchOptions: {
      ...(CHROMIUM_PATH ? { executablePath: CHROMIUM_PATH } : {}),
      args: ['--no-sandbox', '--allow-loopback-in-peer-connection'],
    },
  },
  // webServer only when running mobile-antigravity project locally (needs preview server)
  ...(isProductionRun
    ? {}
    : {
        webServer: {
          command: 'npx astro preview --host 0.0.0.0 --port 4321',
          url: 'http://localhost:4321/',
          reuseExistingServer: !process.env.CI,
          timeout: 60_000,
        },
      }),
  projects: [
    {
      name: 'mobile-antigravity',
      testMatch: /theme-antigravity-mobile\.spec\.ts/,
    },
    { name: 'production-coverage', testMatch: /production-coverage\.spec\.ts/ },
    { name: 'graph-paper', testMatch: /graph-paper-style\.spec\.ts/ },
    { name: 'agent-grounding', testMatch: /agent-grounding\.spec\.ts/ },
    // Specs que existian sin project: no corrian en ninguna suite.
    { name: 'aui-render', testMatch: /aui-render\.spec\.ts/ },
    { name: 'catalog-top20', testMatch: /catalog-top20\.spec\.ts/ },
  ],
})
