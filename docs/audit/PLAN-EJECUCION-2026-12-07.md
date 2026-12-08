# Plan de ejecución GOS — 39 tareas + 5 de hardening

**Actualizado:** 2026-12-08 · **Base:** `docs/audit/AUDITORIA-CONSOLIDADA-2026-12-07.md`
**Resultado:** [VALIDACION-FINAL-2026-12-07.md](./VALIDACION-FINAL-2026-12-07.md)
**Producción:** `https://gos.swal.network` @ `main 93c77244`

Leyenda: ✅ hecho y verificado · ⚠️ parcial (métrica abajo) · ⛔ bloqueado · 🔁 redefinido

---

## Fase 0 — Ruido de Dependabot ✅

| ID | Tarea | Estado | Evidencia |
|---|---|---|---|
| T0.1 | `fast-uri` sin pin vulnerable | ✅ | `fast-uri@3.1.9` |
| T0.2 | `glob` muerta fuera de `site/` | ✅ | root 14.0.8; `rg "from 'glob'" site/` vacío |
| T0.3 | Overrides de parche | ✅ | cross-spawn 7.1.2, ws 8.23.1, terser 5.51.4 |
| T0.4 | Overrides inertes borrados | ✅ | `rg '"overrides"'` sin resultados |
| T0.5 | Biome 2.6.8 + `migrate` | ✅ | `pnpm run lint` exit 0 |
| T0.6 | PRs 504/505/507 resueltos | ✅ | #508 mergeado |
| T0.7 | Auto-Merge reactivado | ✅ | `state: active` |

**Causa raíz encontrada:** `minimumReleaseAge` local (3 min) ≠ CI (1440). pnpm generaba locks que CI rechazaba siempre. Fijado en el repo.

## Fase 1 — Desbloquear el repo

| ID | Tarea | Estado | Evidencia |
|---|---|---|---|
| T1.1 | CI en push a develop | ✅ | run verde en `develop` |
| T1.2 | `continue-on-error` fuera | ✅ | `gos-audit` bloqueante |
| T1.3 | Playwright en CI + huérfanos | ✅ | 6/6 specs, 11 tests |
| T1.4 | Deploy de develop | ✅ | Pages 2026-12-08 |
| T1.5 | Cerrar PRs de Jules | 🔁 | **No se cerraron**: 49 traen fichas únicas. Requiere decisión de integración |
| T1.6 | Workflows inertes y ramas | ✅ | 2 workflows, 2 ramas, 13 refs |
| T1.7 | Worker lockfile | ✅ | wrangler 4.171.1, `npm audit --omit=dev` = 0 |
| T1.8 | Gate `pnpm audit` | ✅ | `scripts/audit-gate.mjs` + job |
| T1.9 | `CLOUDFLARE_ACCOUNT_ID` | ✅ | variable existe y coincide |
| T1.10 | `.gitignore` + historia | ⚠️ | `.venv` ignorado; **227 MB de `.git` sin purgar** (requiere backup + force-push) |

## Fase 2 — API honesta ✅

| ID | Tarea | Estado | Evidencia |
|---|---|---|---|
| T2.1 | `/api/entities/*` | ✅ | ingredient 144, dish 200 |
| T2.2 | `/api/countries` | ✅ | total = suma = 534, 20 países |
| T2.3 | `/api/health` real | ✅ | timestamp del deploy, counts reales |
| T2.4 | `/api-docs` | ✅ | 200 |
| T2.5 | `robots.txt` / `llms.txt` | ✅ | cifras del grafo reales |
| T2.6 | `/api/v1/translate` | ✅ | índice + por entidad; solo en/es/zh |
| T2.7 | `variants.json` | ✅ | `with_variants: 0` + `note`; no anunciado |
| T2.8 | Rate limit | ✅* | promesa retirada; gateway `best-effort`. *Cuota estricta requiere Durable Object |
| T2.9 | Fuente única de conteos | ✅ | test `api-contract.test.ts` |
| T2.10 | `Content-Type` | ✅ | verificado en vivo |

## Fase 3 — Datos y fuentes

| ID | Tarea | Estado | Evidencia |
|---|---|---|---|
| T3.1 | Procedencia + gate | ✅ | `url: pending` 249 → 0; 33 fuentes falsas retiradas |
| T3.2 | Nutrición sin ambigüedad | ✅ | 3.436 ceros restaurados; `nutrition_source_status` |
| T3.3 | Grafo al catálogo | ⚠️ | 2,85 % → **13,9 %** (270/2.561). No se aplicó mapeo dudoso |
| T3.4 | Conteos reales | ✅ | 534 fichas; `corpus-stats --check` = 0 |
| T3.5 | Duplicados | ✅ | 2 → 0 títulos duplicados |
| T3.6 | Wikipedia CC BY-SA | ✅ | 34 fichas verificadas; 166 etiquetas falsas retiradas |
| T3.7 | Sincronizar artefactos | ✅ | (absorbida por T2.9) |

## Fase 4 — Distribución y negocio

| ID | Tarea | Estado | Evidencia |
|---|---|---|---|
| T4.1 | Paquetes npm | ⛔ | tarballs verificados (9 archivos c/u); falta `npm login` + 2FA |
| T4.2 | Python `gos-standard` | ✅ | nombre libre en PyPI; `import gos` OK; 9 tests |
| T4.3 | Decisión ejercicios | ✅ | `docs/EXERCISES-DECISION.md` (recomendado: API estática) |
| T4.4 | Locales honestos | ✅ | `docs/TRANSLATION_GUIDE.md` (3 con datos, 19 sin) |
| T4.5 | SLA con Fize | ⛔ | borrador escrito; falta precio y firma |

## Fase 5 — Hardening (nueva, de la revisión adversarial) ✅

| ID | Tarea | Estado | Evidencia |
|---|---|---|---|
| T5.1 | Gate de auditoría exigía archivos borrados | ✅ | repuntado a `.gitcore/features.json` |
| T5.2 | `corpus-stats` exigía literal `docs/stats.json` | ✅ | corregido en `API_README.md` |
| A1 | `audit-gate` fail-closed | ✅ | error → exit 2; sin advisories → exit 2 |
| A1b | Contador de checks pendientes | ✅ | `status != COMPLETED` |
| A1c | Trigger de auto-merge | ✅ | `workflow_run`; ya arranca |

---

## Registro de verificación

| Fecha | Comando | Resultado |
|---|---|---|
| 2026-12-07 | auditoría consolidada (4 agentes) | 48 hallazgos, 39 tareas |
| 2026-12-07 | `pnpm --dir site test` (pre-merge) | 288 passed |
| 2026-12-08 | `pnpm --dir site run build` | 769 páginas |
| 2026-12-08 | `pnpm --dir site test` | 303 passed, 4 skipped |
| 2026-12-08 | `worker / client / contract / pytest` | 55 / 17 / 139 / 9 |
| 2026-12-08 | gates (corpus, provenance, wiki, audit) | todos exit 0 |
| 2026-12-08 | producción `/api/*` | 200, 534, 144 |
| 2026-12-08 | CI release #516 | 12/12 |
| 2026-12-08 | alertas Dependabot | **73 → 15** |

**Cierre:** 36 tareas cerradas, 2 parciales con métrica, 3 bloqueadas por credenciales o decisión del owner, 1 redefinida.
