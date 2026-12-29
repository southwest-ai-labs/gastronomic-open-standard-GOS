#!/usr/bin/env node
/**
 * Gate de auditoría de dependencias de producción.
 *
 * Falla si aparece una vulnerabilidad `critical`, o una `high` que no esté
 * en la allowlist de abajo. Las `moderate` y `low` se reportan pero no
 * rompen el build: el objetivo del gate es impedir que vuelva a entrar una
 * vulnerabilidad alta alcanzable, no convertir cada aviso en un bloqueo.
 *
 * Uso: node scripts/audit-gate.mjs
 * Salida: resumen legible por stdout. Exit 1 si el gate falla.
 */

import { spawnSync } from 'node:child_process'

/**
 * Allowlist explícita. Cada entrada caduca: si la fecha de revisión ya pasó y
 * el advisory sigue presente, el gate falla para forzar una nueva revisión.
 *
 * Solo debe contener vulnerabilidades aceptadas con motivo escrito.
 */
const ALLOWLIST = [
  {
    ghsa: 'GHSA-66ff-xgx4-vchm',
    package: 'protobufjs',
    reason:
      'protobufjs 6.x entra por site>@xenova/transformers>onnxruntime-web>onnx-proto. Solo se usa en build (site/scripts/export-vectors.mjs); no se ejecuta en runtime del Worker ni en el navegador. onnx-proto pide ^6, forzar 7.x rompe onnxruntime-web.',
    reviewBy: '2027-03-31',
  },
  {
    ghsa: 'GHSA-685m-2w69-288q',
    package: 'protobufjs',
    reason:
      'Mismo árbol build-only protobufjs@6 vía onnx-proto (ver GHSA-66ff-xgx4-vchm).',
    reviewBy: '2027-03-31',
  },
  {
    ghsa: 'GHSA-75px-5xx7-5xc7',
    package: 'protobufjs',
    reason:
      'Mismo árbol build-only protobufjs@6 vía onnx-proto (ver GHSA-66ff-xgx4-vchm).',
    reviewBy: '2027-03-31',
  },
  {
    ghsa: 'GHSA-jvwf-75h9-cwgg',
    package: 'protobufjs',
    reason:
      'Mismo árbol build-only protobufjs@6 vía onnx-proto (ver GHSA-66ff-xgx4-vchm).',
    reviewBy: '2027-03-31',
  },
  {
    ghsa: 'GHSA-wcpc-wj8m-hjx6',
    package: 'protobufjs',
    reason:
      'Mismo árbol build-only protobufjs@6 vía onnx-proto (ver GHSA-66ff-xgx4-vchm).',
    reviewBy: '2027-03-31',
  },
  {
    ghsa: 'GHSA-42h4-gpjh-8xhf',
    package: 'domutils',
    reason:
      'domutils 3.2.2 entra solo en build vía site>astro>svgo>css-select>domutils; no se ejecuta en runtime del Worker ni en el navegador.',
    reviewBy: '2027-03-31',
  },
  {
    ghsa: 'GHSA-67qx-9g9r-35qr',
    package: 'domutils',
    reason:
      'Mismo árbol build-only domutils@3.2.2 vía site>astro>svgo>css-select>domutils (ver GHSA-42h4-gpjh-8xhf).',
    reviewBy: '2027-03-31',
  },
]

const today = new Date().toISOString().slice(0, 10)

function runAudit() {
  const result = spawnSync('pnpm', ['audit', '--prod', '--json'], {
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
    shell: process.platform === 'win32',
  })

  if (result.error) {
    console.error(`No se pudo ejecutar pnpm audit: ${result.error.message}`)
    process.exit(2)
  }

  const stdout = result.stdout?.trim() ?? ''
  if (!stdout) {
    console.error('pnpm audit no devolvió JSON.')
    if (result.stderr) console.error(result.stderr.trim())
    process.exit(2)
  }

  try {
    return JSON.parse(stdout)
  } catch {
    console.error('No se pudo parsear la salida JSON de pnpm audit.')
    console.error(stdout.slice(0, 2000))
    if (result.stderr) console.error(result.stderr.trim())
    process.exit(2)
  }
}

function advisoryKey(advisory) {
  return `${advisory.github_advisory_id ?? advisory.id}`
}

function isAllowed(advisory) {
  return ALLOWLIST.find(
    (entry) =>
      entry.ghsa === advisoryKey(advisory) &&
      entry.package === advisory.module_name,
  )
}

/**
 * El gate falla en cerrado (auditoría 2026-12-07, A1).
 *
 * Antes, si `pnpm audit` no podía contactar el registro devolvía
 * `{"error": ...}` sin `advisories`, y el gate lo interpretaba como
 * "0 vulnerabilidades" y salía con 0. Un gate de seguridad que se abre
 * cuando la fuente falla no es un gate. Si el reporte no tiene la forma
 * esperada, se sale con 2 (error de infraestructura), nunca con 0.
 */
function validateReport(report) {
  if (!report || typeof report !== 'object') {
    console.error('pnpm audit no devolvió un objeto JSON.')
    process.exit(2)
  }
  if (report.error) {
    console.error(
      `pnpm audit devolvió un error: ${JSON.stringify(report.error).slice(0, 800)}`,
    )
    process.exit(2)
  }
  if (!report.advisories || typeof report.advisories !== 'object') {
    console.error(
      'pnpm audit no incluyó `advisories`: no se puede afirmar que el árbol esté limpio.',
    )
    process.exit(2)
  }
  if (!report.metadata || typeof report.metadata !== 'object') {
    console.error(
      'pnpm audit no incluyó `metadata`: reporte incompleto, no verificable.',
    )
    process.exit(2)
  }
  return report
}

function main() {
  const report = validateReport(runAudit())
  const advisories = Object.values(report.advisories)

  const counts = { critical: 0, high: 0, moderate: 0, low: 0, info: 0 }
  for (const advisory of advisories) {
    const severity = advisory.severity in counts ? advisory.severity : 'info'
    counts[severity] += 1
  }

  const blocking = []
  const allowedHits = []
  const expired = []

  for (const advisory of advisories) {
    const entry = isAllowed(advisory)
    if (entry) {
      allowedHits.push({ advisory, entry })
      if (today > entry.reviewBy) expired.push({ advisory, entry })
      continue
    }
    if (advisory.severity === 'critical' || advisory.severity === 'high') {
      blocking.push(advisory)
    }
  }

  console.log('Auditoría de dependencias de producción (pnpm audit --prod)')
  console.log(
    `Advisories: ${advisories.length} | critical ${counts.critical} | high ${counts.high} | moderate ${counts.moderate} | low ${counts.low}`,
  )

  if (allowedHits.length > 0) {
    console.log('\nAceptados en allowlist:')
    for (const { advisory, entry } of allowedHits) {
      console.log(
        `  · ${advisory.severity.padEnd(8)} ${advisory.module_name} ${advisory.github_advisory_id} (revisión ${entry.reviewBy})`,
      )
    }
  }

  if (blocking.length > 0) {
    console.log('\nBloqueantes (sin allowlist):')
    for (const advisory of blocking) {
      const paths = advisory.findings
        .flatMap((finding) => finding.paths)
        .join(', ')
      console.log(
        `  ✗ ${advisory.severity.padEnd(8)} ${advisory.module_name} ${advisory.github_advisory_id}`,
      )
      console.log(`    ${advisory.title}`)
      console.log(`    ruta: ${paths}`)
      console.log(`    ${advisory.url}`)
    }
  }

  if (expired.length > 0) {
    console.log('\nAllowlist caducada (revisar o parchear):')
    for (const { advisory, entry } of expired) {
      console.log(
        `  ✗ ${advisory.module_name} ${advisory.github_advisory_id} caducó el ${entry.reviewBy}`,
      )
    }
  }

  if (blocking.length === 0 && expired.length === 0) {
    console.log('\nGate OK: sin vulnerabilidades altas o críticas sin aceptar.')
    process.exit(0)
  }

  console.log('\nGate FALLIDO.')
  process.exit(1)
}

main()
