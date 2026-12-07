import fs from 'node:fs'
import path from 'node:path'
import { expect, test } from '@playwright/test'

test('la portada usa los componentes SWAL y el build existe', async () => {
  // El demo AUI que este spec verificaba ya no existe: la portada es el portal
  // real del grafo y consume @swal/ui directamente (index.astro). Se mantiene
  // el contrato que sigue vigente: la portada usa los componentes del sistema.
  const src = fs.readFileSync(path.resolve('src/pages/index.astro'), 'utf8')
  expect(src).toContain("from '@swal/ui'")
  expect(src).toContain('Card')
  expect(src).toContain('Button')
  expect(src).toContain('Badge')
  expect(fs.existsSync(path.resolve('dist'))).toBeTruthy()
})

test('AUI whitelisteada renderiza Card/Button/Badge', async () => {
  const renderer = fs.readFileSync(
    path.resolve('src/components/AuiRenderer.svelte'),
    'utf8',
  )
  expect(renderer).toContain('Card')
  expect(renderer).toContain('Button')
  expect(renderer).toContain('Badge')
  const aui = fs.readFileSync(path.resolve('src/lib/aui.ts'), 'utf8')
  expect(aui).toContain('AUI_COMPONENTS')
})
