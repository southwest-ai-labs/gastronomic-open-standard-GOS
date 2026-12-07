# Plan de ejecución GOS — 39 tareas / 5 fases

**Creado:** 2026-12-07
**Base:** `docs/audit/AUDITORIA-CONSOLIDADA-2026-12-07.md` (48 hallazgos → 39 tareas)
**Rama de trabajo:** `develop` · **Producción:** `https://gos.swal.network`

Leyenda: ⬜ pendiente · 🔄 en curso · ✅ hecho y verificado · ⛔ bloqueado (con motivo)

> Regla de cierre: una tarea solo pasa a ✅ cuando su comando de verificación sale con éxito **y** la salida queda registrada abajo, en la sección "Registro de verificación".

---

## Fase 0 — Parar el ruido de Dependabot

| ID | Tarea | Verificación | Estado |
|---|---|---|---|
| T0.1 | Quitar pin vulnerable `fast-uri: 3.1.6` | `pnpm why fast-uri` → ≥3.1.9 | ⬜ |
| T0.2 | Borrar dep. muerta `glob` de `site/package.json`; root a `^14.0.6` | `rg "from 'glob'" site/` vacío; `pnpm run lint` rc=0 | ⬜ |
| T0.3 | Overrides de parche (`cross-spawn`, `ws`, `terser`, `serialize-javascript`, `brace-expansion`) | `pnpm ls cross-spawn -r` → 7.1.x | ⬜ |
| T0.4 | Borrar `overrides` inertes de `package.json` y `site/package.json` | `rg '"overrides"'` sin resultados | ⬜ |
| T0.5 | `biome migrate --write` y alinear esquema | `pnpm exec biome ci .` rc=0 | ⬜ |
| T0.6 | Mergear PRs 504, 505; regenerar lock de 507 y mergear | `gh pr checks 507` todo `pass` | ⬜ |
| T0.7 | Reactivar Auto-Merge; desactivar Guardian duplicado | `gh api .../workflows` → `active` | ⬜ |

## Fase 1 — Desbloquear el repo

| ID | Tarea | Verificación | Estado |
|---|---|---|---|
| T1.1 | CI también en `push: develop` | run verde en push a `develop` | ⬜ |
| T1.2 | Quitar `continue-on-error` de `gos-audit` | un fallo de audit rompe CI | ⬜ |
| T1.3 | Playwright en CI + los 2 specs huérfanos | 6/6 specs en `projects` | ⬜ |
| T1.4 | Merge `develop`→`main` y deploy | deploy verde; `/api/health` con fecha nueva | ⬜ |
| T1.5 | Cerrar los 61 PRs de Jules obsoletos | `gh pr list --state open` < 15 | ⬜ |
| T1.6 | Borrar workflows inertes y ramas con remoto muerto | `git branch -vv` sin "desaparecido" | ⬜ |
| T1.7 | Unificar lockfiles del worker | 1 lockfile por ecosistema | ⬜ |
| T1.8 | Gate `pnpm audit --prod --audit-level=high` en CI | job nuevo, rojo si hay high en prod | ⬜ |
| T1.9 | Verificar `vars.CLOUDFLARE_ACCOUNT_ID` | deploy sin fallback hardcodeado | ⬜ |
| T1.10 | `.venv/` a `.gitignore`; limpiar historia (227 MB) | `git check-ignore .venv`; `.git` < 60 MB | ⬜ |

## Fase 2 — API honesta

| ID | Tarea | Verificación | Estado |
|---|---|---|---|
| T2.1 | Arreglar o retirar `/api/entities/*` | `dish` 200; `ingredient` count = 654 | ⬜ |
| T2.2 | Regenerar `/api/countries` desde la fuente de `index.json` | suma = 539; sin `china: 3` fantasma | ⬜ |
| T2.3 | `/api/health` real (o quitar `status/uptime`) | timestamp = último build | ⬜ |
| T2.4 | Generar `/api-docs` desde el manifest | 200 | ⬜ |
| T2.5 | `/api/knowledge.json` o quitarlo de `robots.txt` | 200 o ausencia total | ⬜ |
| T2.6 | `/api/v1/translate` filtrado por `entity`/`locale` o contrato honesto | `?entity=ajo&locale=en` → 1 resultado | ⬜ |
| T2.7 | `variants.json` con variantes o retirado | 0 endpoints que prometen y no dan | ⬜ |
| T2.8 | **Rate limit**: arreglar el binding del worker o retirar la promesa | 40 GET → 429, o doc sin la cifra | ⬜ |
| T2.9 | Fuente única de conteos + regenerar `llms.txt`, `robots.txt`, sitemap, README | test comparativo contra `stats.json` | ⬜ |
| T2.10 | `Content-Type: application/json` en todas las rutas | `curl -I` | ⬜ |

## Fase 3 — Datos y fuentes

| ID | Tarea | Verificación | Estado |
|---|---|---|---|
| T3.1 | Gate: ninguna ficha publicada con `url: pending` | build falla si aparece | ⬜ |
| T3.2 | Nutrición: `null` en vez de `0` sin fuente | 0 publicados con `calories: 0` sin fuente | ⬜ |
| T3.3 | Enlazar grafo al catálogo de ingredientes | ≥90 % de `USES` resuelven a `ingredientId` | ⬜ |
| T3.4 | Excluir README e índices regionales de "recetas" | 536 platos, no 564 | ⬜ |
| T3.5 | Deduplicar "Tamal Tolimense" y "Mote de Queso" | 0 títulos duplicados | ⬜ |
| T3.6 | `NOTICE.md` con CC BY-SA de Wikipedia + atribución por ficha | gate que falle sin atribución | ⬜ |
| T3.7 | Sincronizar `llms.txt` / `robots.txt` / sitemap / README | 0 divergencias | ⬜ |

## Fase 4 — Distribución y negocio

| ID | Tarea | Verificación | Estado |
|---|---|---|---|
| T4.1 | Publicar `@swal/gos-client` y `@swal/health-contract` en npm | `npm view` 200 | ⛔ sin sesión npm |
| T4.2 | Renombrar paquete Python (`gos` ocupado en PyPI) | `pip install` del nombre nuevo | ⬜ |
| T4.3 | Decidir ejercicios: superficie web/API o retirarlos | decisión documentada | ⬜ |
| T4.4 | Locales honestos: solo los 3 con aliases, o poblar los 19 | `supported_locales` = realidad | ⬜ |
| T4.5 | Contrato de integración/SLA con Fize | documento + métricas | ⛔ decisión de negocio |

---

## Registro de verificación

| Fecha | Fase | Comando | Resultado |
|---|---|---|---|
| 2026-12-07 | — | auditoría consolidada (4 agentes + verificación directa) | 48 hallazgos, 39 tareas |
