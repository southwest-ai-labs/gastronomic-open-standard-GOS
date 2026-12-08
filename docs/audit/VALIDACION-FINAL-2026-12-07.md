# Validación final — remediación GOS 2026-12-07/08

**Rama desplegada:** `main` @ `93c77244` (merge de `develop` @ `313adf90`)
**Producción:** `https://gos.swal.network` · deploy `2026-12-08T01:08Z`
**Alcance:** 5 fases, 39 tareas, 48 hallazgos auditados.

---

## 1. Qué está en producción ahora

| Superficie | Valor verificado |
|---|---|
| `/api/health` | `status: ok`, `generatedAt: 2026-12-08T01:08:41Z`, `contract: v1` |
| `/api/index.json` | `totalRecipes: 534` |
| `/api/countries` | `total: 534`, suma **534**, 20 países (incluye China) |
| `/api/entities/ingredient` | **144** (510 stubs `pending_review` excluidos) |
| `/api/entities/dish` | 200 (antes 404) |
| `/api-docs` | 200 (antes 404) |
| `/api/v1/translate` | índice + archivos por entidad; solo `en/es/zh` con aliases |
| `Content-Type` | `application/json` en `/api/health`, `/api/countries`, `/api/entities/*` |
| Worker `api.gos.swal.network` | `rateLimits.mode: best-effort` (sin cuota garantizada) |

**Cifras canónicas, una sola definición en las 4 superficies** (índice, countries, stats de API, `docs/stats.json`): 534 platos, 144 ingredientes.

---

## 2. Verificación ejecutada

### Local, sobre el árbol integrado y sobre `main`

| Comprobación | Resultado |
|---|---|
| `pnpm --dir site run build` | **769 páginas**, exit 0 |
| `pnpm --dir site test` | **303 passed, 4 skipped**, 0 fallos |
| `cd worker && npm test` | **55 passed** |
| `packages/gos-client` | **17 passed** |
| `packages/health-contract` | **139 passed** |
| `pytest` | **9 passed** |
| `pnpm run lint` | exit 0 |
| `docs/corpus-stats.py --check` | exit 0 |
| `automation/check-provenance.py` | `PROVENANCE OK` |
| `automation/check-wikipedia-attribution.py` | `OK` (34 verificadas, 0 etiquetas obsoletas) |
| `scripts/audit-gate.mjs` | `Gate OK` |
| `skills/gos-audit-gate/scripts/audit_gate.py` | exit 0 (`CORRECTIONS_HOLD`) |

**Total: 523 tests en verde.**

### En vivo, tras el deploy

```
/                          200
/api/health                200   (timestamp del deploy, no de noviembre)
/api/index.json            200   totalRecipes 534
/api/entities/ingredient   200   count 144
/api/entities/dish         200
/api-docs                  200   (via 308 -> /api-docs/)
/api/v1/translate          200
/api/countries             200   534 = suma
/api/ingredients/variants.json 200
api.gos.swal.network/api/routes 200  mode: best-effort
```

### CI

- PR #516 (release): **12/12 checks verdes**.
- `Deploy GOS to Cloudflare Pages`: success.
- `Deploy GOS API Gateway Worker`: success.
- `Auto-Merge`: `completed / skipped` en el push a main (correcto: solo actúa sobre PRs). El `startup_failure` desapareció.

---

## 3. Estado de las 39 tareas

| Fase | Cerradas | Parciales | Bloqueadas | Nota |
|---|---:|---:|---:|---|
| 0 — ruido de Dependabot | 7 | 0 | 0 | Alertas **73 → 15** |
| 1 — desbloquear repo | 8 | 1 | 1 | Ver T1.5 y T1.10 |
| 2 — API honesta | 10 | 0 | 0 | T2.8 con salvedad |
| 3 — datos y fuentes | 5 | 1 | 0 | T3.3 medido, no aplicado |
| 4 — distribución y negocio | 3 | 0 | 2 | Requieren al owner |
| 5 — hardening (nueva) | 3 | 0 | 0 | A1, A1b, A1c, T5.1, T5.2 |
| **Total** | **36** | **2** | **3** | |

### Abiertos y por qué

| ID | Estado | Motivo |
|---|---|---|
| T1.5 | ⛔ redefinida | Los 61 PRs de Jules **no son basura**: 49 añaden fichas que no existen en main y 12 modifican contenido no aplicado. Cerrarlos perdería trabajo. Requiere una decisión de integración de contenido, no de limpieza. |
| T1.10 | ⚠️ parcial | `.venv/` y artefactos ya están ignorados. Purgar los 227 MB de `.git` exige backup + `filter-repo` + force-push: no se hace sin tu aprobación. |
| T3.3 | ⚠️ medido | El normalizador sube el enlace del grafo del **2,85 % al 13,9 %** (270/2.561). No se aplicó porque el 86 % restante exige mapeo dudoso. Hay informe en `automation/graph-coverage.json`. |
| T4.1 | ⛔ credenciales | Paquetes listos y tarballs verificados; publicar requiere `npm login` + 2FA y token de PyPI. |
| T4.5 | ⛔ decisión | El borrador de SLA está escrito; precio y compromiso los decides tú. |

---

## 4. Revisión adversarial (Opus 5.5)

Se lanzó **antes** de mergear, con encargo de tumbar el trabajo. Encontró dos problemas críticos reales en la primera versión de #512, ambos reproducidos y corregidos:

### C1 — Fuentes falsas con sello de editor
La primera migración puso nombre de publicador a URLs sin validar. Verificado por mí:
- **20 de 84** URLs daban 404.
- **15 de 15** enlaces de Ajinomoto estaban mal: `miso_soup_classic` → "ratatouille asiática"; `karaage_chicken` → "ensalada de patata alemana"; `udon_kitsune` → "taro chino guisado".
- Títulos de `ja.wikipedia` corruptos (`握り忿し`, `石–狩逅`, `湯–豆腐`).

**Corrección:** validador real (`automation/validate_sources.py`). Resultado: 34 `ok`, 17 `blocked` → `unverifiable`, 20 `gone` + 13 `mismatch` → `missing` (sin reemplazos inventados). Atribución CC BY-SA reducida de 134 a **34 fichas verificadas**.

### C2 — Rotura del contrato de nutrición
Convertir `0` en `null` rompía `nutritionFor` de `@swal/gos-client`: pollo pasaba de `complete:true` a `false`. Peor, anulaba ceros verdaderos (sal 0 kcal, aceite 0 proteína, leche 0 fibra).

**Corrección:** 3.436 ceros restaurados; `nutritionFor` **idéntico a develop** (verificado con `automation/compare_nutrition_for.mjs`). La incertidumbre se expresa con `nutrition_source_status: missing|verified` en vez de borrar el dato.

### A1 — El gate de seguridad fallaba en abierto
Con el registro caído, `pnpm audit` devuelve `{"error":...}`; el gate lo leía como "0 vulnerabilidades" y salía con **0**.
**Corrección:** sale con **2** si hay `error`, si falta `advisories` o si falta `metadata`. Probado con los tres casos.

### A1b — Auto-merge podía mergear con checks corriendo
`PENDING` contaba `.state == "PENDING"`, pero los CheckRun usan `status`. Daba 0 con checks en curso.
**Corrección:** cuenta `status != "COMPLETED"`.

### A1c — Trigger muerto
`pull_request_target` fallaba con `startup_failure` y 0 jobs. **Corrección:** `workflow_run` sobre CI. Verificado: el workflow ya arranca.

---

## 5. Correcciones al informe inicial

La auditoría inicial tenía tres imprecisiones que la revisión y la remedición corrigieron:

| Afirmación inicial | Realidad medida |
|---|---|
| "108 de 144 ingredientes con `calories: 0`" | Era **1 cero explícito + 107 sin campo**. |
| "564 platos / 495 / 473" | La cifra canónica es **534** fichas únicas (564 archivos − 22 README − 6 índices − 2 alias). |
| "Rate limit 30/min documentado" | El gateway aplica un freno **best-effort** por ubicación, no una cuota garantizada. Se retiró la promesa de toda la documentación. Un límite estricto exige Durable Object. |

---

## 6. Cómo revertir

| Qué | Cómo |
|---|---|
| Sitio | Cloudflare Pages → deployment anterior (`gos-site`), o `git revert 93c77244`. |
| Worker | `cd worker && npx wrangler rollback` (o redeploy desde el commit anterior). |
| Datos | `git revert 313adf90` (devuelve el corpus anterior; no borra historia). |
| Gate de deps | `git revert 507e9610` (vuelve al gate que fallaba en abierto: **no recomendado**). |

---

## 7. Pendientes que requieren tu decisión

1. **Los 61 PRs de Jules**: ¿integrar por olas (recomendado: 5-10 por semana con el gate de procedencia), o archivar? Hoy no bloquean nada, pero ensucian el backlog.
2. **Purga de `.git`** (227 MB): requiere backup y force-push.
3. **Publicar paquetes**: `npm login` + token PyPI. `docs/PUBLISHING.md` tiene los comandos.
4. **SLA con Fize**: `docs/ecosystem/GOS-INTEGRATION-SLA-DRAFT.md`, falta precio y firma.
5. **Grafo**: decidir si se invierte en normalizar el 86 % de menciones o se deja como `unresolved` explícito.

---

*Validación generada el 2026-12-08 sobre `main` @ `93c77244`. Todos los números de este documento salen de comandos ejecutados, no de la documentación previa.*
