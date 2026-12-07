# Auditoría consolidada GOS — 2026-12-07

**Repo:** `southwest-ai-labs/gastronomic-open-standard-GOS`
**Rama auditada:** `develop` @ `39c749e2` (5 commits por delante de `origin/main`)
**Producción:** `https://gos.swal.network` (último deploy exitoso: 2026-11-03T06:03Z)
**Método:** 4 auditorías paralelas en solo lectura + verificación directa de los hallazgos de mayor impacto con `gh api`, `curl` y `git`.
**Estado del árbol:** 3 archivos con cambios sin commitear (`scripts/deploy-cloudflare.sh`, `site/playwright.config.ts`, `site/tests/e2e/production-coverage.spec.ts`). **No se tocaron.**

> Regla aplicada: cada afirmación lleva el comando o el archivo que la respalda. Lo que no se pudo verificar está marcado como **no verificado**.

---

## 0. Resumen ejecutivo

| Área | Veredicto | Severidad |
|---|---|---|
| Notificaciones Dependabot | **Reales pero ~90 % ruido**; el volumen lo genera la configuración, no el riesgo | 🟠 Alta (operativa) |
| Actualización automática | **No funciona**: auto-merge desactivado + lockfiles rotos por el bot | 🔴 Crítica (operativa) |
| CI / tests | **Sano en `develop`**: 342 casos verdes; roto solo en ramas de dependencias | 🟢 OK con huecos |
| Deploy | **Funciona**, pero congelado desde 2026-11-03 y solo desde `main` | 🟠 Alta |
| Worker / rate limit | **Desplegado pero no limita**; el límite documentado no existe en producción | 🔴 Crítica (seguridad) |
| API pública | **Responde, pero con rutas muertas y contrato desactualizado** | 🔴 Crítica (producto) |
| Datos | **Estructura alta, semántica baja**: 5,5 % de nutrición real, 0,5 % de ingredientes con URL | 🔴 Crítica (credibilidad) |
| Modelo de negocio | **No es un producto**: es infraestructura abierta del ecosistema. Decisión coherente | 🟢 OK |
| Distribución | Paquetes **no publicados** en npm/PyPI; 19 de 22 locales sin contenido | 🟠 Alta |

**La frase que resume el estado:** GOS no está roto, está **estancado y sobre-prometido**. El código, los tests y el deploy funcionan; lo que falla es la operación (auto-merge apagado → 74 PRs), la honestidad del contrato (conteos y rutas que no cuadran) y la procedencia del dato (mayoría sin fuente).

---

## 1. Por qué llegan esas notificaciones

La notificación del correo no es un evento aislado: es el síntoma de un bucle.

```
Dependabot escanea (semanal, 6 ecosistemas)
        ↓
Abre PR agrupado
        ↓
CI falla en `markdown-lint` (Biome 2.5.15 ≠ biome.json 2.5.14)
   o falla en `pnpm install --frozen-lockfile` (el bot tocó el manifest y no el lock)
        ↓
Auto-Merge está `disabled_manually` desde ~2026-10-10
        ↓
El PR queda abierto para siempre → Dependabot lo regenera → nueva alerta → nuevo correo
```

**Evidencia:**

```bash
gh api repos/southwest-ai-labs/gastronomic-open-standard-GOS/actions/workflows \
  --jq '.workflows[] | "\(.state)\t\(.name)"'
# disabled_manually   Auto-Merge
# disabled_manually   🛡️ Guardian Agent (Auto-Merge)
```

- **73 alertas abiertas** (1 crítica, 26 altas, 36 medias, 10 bajas), **55 GHSAs únicos**, **341 históricas** (262 corregidas, 6 auto-descartadas).
- **74 PRs abiertos**: 61 de `iberi22` (Jules, oct–nov) y **13 de `app/dependabot`**.
- Los últimos 6 runs de CI: los únicos fallos son PRs de dependencias. `develop` y `main` pasan.

**Conclusión:** el ruido no se arregla silenciando notificaciones; se arregla **reabriendo el auto-merge y desbloqueando el lint**.

---

## 2. ¿Usamos esas dependencias?

Ninguna vulnerabilidad es alcanzable desde el **runtime del Worker**. El bundle real pesa **27,01 KiB** y no contiene `undici`: con `nodejs_compat` usa el `fetch` nativo de workerd.

| Paquete | Versión | Cómo entra | ¿Prod? | Riesgo real |
|---|---|---|---|---|
| `cross-spawn` (crítica) | 7.0.6 | `site > vite-plugin-pwa > workbox-build > glob@11 > foreground-child` | **dev/build** | Inyección **solo Windows**; CI es Linux. ≈0 |
| `ws` | 8.21.3 | `site > y-webrtc > ws` (optional) | declarado prod, **no en bundle** | 0 en navegador (usa WebSocket nativo) |
| `protobufjs` | 6.11.6 | `@xenova/transformers > onnxruntime-web > onnx-proto` | **build** (solo `export-vectors.mjs:328`) | Único vector supply-chain creíble |
| `undici` 8.11.2 | — | `astro > unifont` | build (fuentes) | Bajo |
| `undici` 7.29.x | — | `wrangler > miniflare` (`dev: true`, pin exacto) | **dev local** | 0 |
| `glob` | 13.0.6 | directo en `site/package.json:28` **sin ningún import** | build/lint | Dep. muerta |
| `fast-uri` | 3.1.6 | `ajv` + `@astrojs/check` | dev | **Pin clavado a la versión vulnerable** |
| `brace-expansion` / `minimatch` | 5.0.9 / 10.2.6 | `glob`, workbox | build/lint | Bajo |
| `terser` | 5.51.2 | `astro > vite` | build | No se publican `.map` |
| `astro` | 7.3.8 | framework, `output: 'static'` | build | XSS requiere tag names de usuario |

**Por qué GitHub dice "runtime":** las marca así porque están en `dependencies`, no porque se ejecuten en producción. Eso **infla la percepción de riesgo**.

**Duplicación que explica el volumen:** `undici` sola aporta **31 de las 73 alertas** (18 GHSAs × ramas 7.x/8.x × 2 lockfiles). `fast-uri` aporta 7. `glob`/`brace-expansion`, 11.

### Dos errores de configuración que perpetúan las alertas

1. **`fast-uri: "3.1.6"` está clavado a la versión vulnerable** (`pnpm-workspace.yaml:29`). Aunque exista el parche, el pin lo impide.
2. **Los `overrides` de `package.json:36` y `site/package.json:66` son inertes**: pnpm solo lee `pnpm-workspace.yaml`. Cualquier override escrito ahí no hace nada.

---

## 3. ¿Puede el repo actualizarse solo?

**Hoy no.** Cuatro bloqueos independientes:

| # | Bloqueo | Evidencia |
|---|---|---|
| 1 | **Auto-Merge y Guardian desactivados** | `state: disabled_manually`, última ejecución 2026-10-10 |
| 2 | **El bot no actualiza `pnpm-lock.yaml`** | PRs 503/506: `ERR_PNPM_OUTDATED_LOCKFILE` |
| 3 | **Biome desalineado** | PR 507: sube `@biomejs/biome` a 2.6.8 sin `biome migrate`; `biome.json` apunta a 2.5.14 → falla `markdown-lint` |
| 4 | **El auto-merge exige `FAILED==0`** | `auto-merge-unified.yml:119`; con cualquier check rojo no fusiona |

**Lo que sí está listo para mergear sin tocar nada:**

| PR | Estado | Qué falta |
|---|---|---|
| 504 (pip click) | `MERGEABLE=CLEAN`, CI verde | Que alguien lo fusione |
| 505 (pip pydantic) | `MERGEABLE=CLEAN`, CI verde | Que alguien lo fusione |
| 507 (22 bumps npm) | CI verde salvo `markdown-lint` | `biome migrate` + regenerar lock |

**Respuesta corta:** sí puede actualizarse solo, pero hay que **reparar la tubería una vez** (`biome migrate`, regenerar lock, re-habilitar auto-merge) y añadir el gate que hoy no existe (`pnpm audit` en CI).

---

## 4. Modelo de negocio

### Qué es GOS realmente

**Dataset + esquema + sitio estático + librerías**, publicado como **infraestructura abierta** del ecosistema SWAL. No es un producto con cliente propio.

- `README.md:32-37`: "GOS sells no access, no keys, no tiers and no AI credits".
- `docs/LICENSING.md`: AGPL-3.0-or-later sobre todo el repo desde 2026-10-15.
- `NOTICE.md:15-22`: decisión del owner registrada.

### Quién paga

**Nadie paga a GOS.** Paga el cliente de **Fize** (nube opcional USD 8/mes; multi-local USD 24/mes), y Fize consume GOS gratis vía `@swal/gos-client` contra `/api/v1`. **OrionHealth** consume `@swal/health-contract` y el campo `gosDataset`, pero **no** el catálogo de alimentos.

### ¿Es sostenible?

- **En caja: sí.** Pages estático, worker sin D1/KV, coste marginal ≈ 0. Sin presión sobre el free tier.
- **En mantenimiento: no.** Bus factor = 1 humano + agentes, proyecto en **Anillo 2 (feature-freeze)** por `docs/SWAL/GOAL.md` y `ADR-008`.

### Alternativas compatibles con AGPL

| Vía | Viable | Por qué |
|---|---|---|
| Patrocinio / donaciones | ✅ | No rompe la promesa |
| Contrato de integración/SLA con Fize u OrionHealth | ✅ | Monetiza la integración, no el dato |
| Certificación "GOS-compliant" | ✅ | Vende verificación, no acceso |
| Espejo privado con SLA | ✅ | Vende disponibilidad, no contenido |
| Dataset licenciado / API premium | ❌ | El corpus ya es descargable (13,8 MB de vectores); AGPL no protege hechos; relicenciar exige CLA de 895 commits |
| Dual license | ❌ | Sin CLA consolidado, imposible |

### Recomendación

**No monetizar GOS. Monetizar su integración.** El dato aún no es vendible: 5,5 % de nutrición real, 0,5 % de ingredientes con URL, 249 fichas con `url: pending`. Su valor estratégico hoy es ser el imán de citación/SEO y el insumo de Fize, que ya factura.

**Revisar la decisión solo cuando** ≥90 % de ingredientes publicados tengan fuente y nutrición reales, 0 URLs pendientes y 0 divergencias de conteo.

---

## 5. ¿Qué falta para que los features estén al 100 %?

`.gitcore/features.json` declara **43 features: 25 implementadas, 13 parciales, 1 planificada, 4 in_progress, 4 launch blockers**.

### Los 4 launch blockers

| ID | Feature | Estado | Qué lo desbloquea |
|---|---|---|---|
| FEAT-022 | Contrato público API v1 | 70 % | `manifest.json` con hash reproducible + `/api-docs` generado |
| FEAT-038 | Deploy & GitHub automation | 65 % | Auto-merge activo + CI en `develop` |
| FEAT-041 | Deploy público `gos.swal.network` | 70 % | Merge `develop`→`main` y deploy verde |
| FEAT-042 | tester-army / e2e smoke | 30 % | Playwright en CI (hoy no corre) + 2 specs huérfanos |

### Features que se declaran y no existen (o existen a medias)

| Feature | Realidad verificada |
|---|---|
| Traducción 20/22 locales | **Solo 3 locales con aliases** (61 en, 55 es, 55 zh). Los otros 19: **0**. No hay rutas `/en/` ni hreflang |
| Búsqueda | Fuse.js en cliente sobre catálogo embebido. **No hay endpoint de búsqueda** |
| Vectores | Snapshot descargable (1.226 vectores, 384 dim). **No hay consulta semántica** |
| Ejercicios | 1.324 registros MIT **sin superficie web ni API** |
| `@swal/gos-client` | 17 tests, 0 deps, **no publicado en npm** (`npm view` → 404). Fize lo usa por `file:` |
| `@swal/health-contract` | 139 tests, **no publicado en npm** |
| CLI `gos` | Funciona offline, **no en PyPI**, y el nombre `gos` ya pertenece a otro paquete |
| PWA offline | Manifest y SW responden; **nunca se probó offline en navegador real** |
| Gateway worker | `gos-api-gateway.iberi22.workers.dev` → **error 1042**; solo vive en `api.gos.swal.network` |

### Brecha de contenido

- **564 platos** en `site/src/content`, de los cuales **22 son README y 6 son índices regionales** → **536 fichas reales**.
- **654 ingredientes servidos**, de los cuales **510 son stubs `pending_review`** y solo **144 están publicados**.
- **36 de 654** con nutrición real.
- China: 3 platos publicados de 118 archivos.

---

## 6. La API: qué ofrecemos de verdad

### Endpoints probados en vivo

| Endpoint | Status | Veredicto |
|---|---:|---|
| `/api/index.json` | 200 | OK, cifras desfasadas |
| `/api/all.json` | 200 (1,5 MB) | OK, 539 recetas |
| `/api/countries` | 200 | **Inconsistente**: gentilicios, suma 584, anuncia `china: 3` y luego 404 |
| `/api/by-country/colombia.json` | 200 | OK, 109 |
| `/api/spanish/colombia.json` | 200 | Idéntico al anterior |
| `/api/ingredients/variants.json` | 200 | **0 variantes de 654** |
| `/api/substances.json` | 200 | OK, 30 con DOI |
| `/api/health` | 200 | **Snapshot de build del 2026-11-03**, D1 no vinculada |
| `/api/entities/ingredient` | 200 | **`count: 0`** con 654 ingredientes |
| `/api/entities/substance` | 200 | **`count: 0`** con 30 substancias |
| `/api/entities/dish` | **404** | **Roto** |
| `/api/v1/manifest.json` | 200 (35 KB) | OK |
| `/api/v1/translate` | 200 | **Ignora `?entity=` y `?locale=`**; cubre 144/654 |
| `/api/vectors/index.json` | 200 | OK, conteos desfasados |
| `/api/vectors/vectors-1.json` | 200 (5,5 MB) | OK |
| `/api-docs` | **404** | Documentado en README y API_README |
| `/api/knowledge.json` | **404** | Anunciado en `robots.txt` |

### Conteos: cuatro verdades distintas

| Fuente | Cifra |
|---|---|
| `API_README.md` | 473 recetas |
| `/api/all.json` (vivo) | **539** |
| `site/src/content` | 564 (536 reales) |
| Grafo | 576 |
| `llms.txt` | 576 platos, 2.614 ingredientes, 43 substancias, 51 condiciones |
| Realidad del catálogo | 654 ingredientes, 144 publicados, 30 substancias, 35 condiciones |

### Rate limit: no existe en producción

```bash
seq 1 35 | xargs -P10 -I{} curl -sS -o /dev/null -w "%{http_code}\n" \
  "https://gos.swal.network/api/health" | sort | uniq -c
# 35 × 200 → 0 × 429
```

- `worker/wrangler.toml` define `[[ratelimits]]` 30/60 s, pero **no tiene `[[routes]]`**.
- En `api.gos.swal.network`: 74 peticiones en <60 s → **0 × 429**.
- El código es *fail-closed* (sin binding daría 503), así que **el binding existe pero no limita**. Causa exacta **no verificada** (requiere `wrangler` con token).

**Esto es lo más grave del informe**: el control antiabuso que la documentación promete y que `worker-tests` blinda **no es observable en producción**.

---

## 7. Datos: ¿están completos? ¿tienen fuentes?

### Completitud estructural: alta

- 539/539 recetas con `id`, `title`, `country`, `metadata`, `mainIngredients`.
- 533/539 (98,9 %) con `mainIngredients` no vacío.
- 654/654 ingredientes con `name`, `group`, `nutrition_per_100g`.
- Grafo: 4.761 nodos, 14.222 aristas, **0 huérfanos**.

### Completitud semántica: baja

| Métrica | Valor real |
|---|---|
| Recetas con dificultad | 473/539 (87,8 %) |
| Recetas con prep/cook/servings | 467/539 (86,6 %) |
| **Platos servidos con URL externa verificable** | **225/539 (41,7 %)** |
| Platos solo con URL de GOS | 87 (16,1 %) |
| **Platos sin ninguna URL** | **227 (42,1 %)** |
| **Ingredientes con URL de fuente** | **3/654 (0,5 %)** |
| Ingredientes con `sources` nominales | 37/654 (5,7 %) |
| **Ingredientes con nutrición > 0** | **36/654 (5,5 %)** |
| Micronutrientes con algún valor > 0 | 37/547 (6,8 %) |
| Ingredientes con `scientific_name` | 547/654 (83,6 %) |

### Problemas de calidad detectados

1. **249 fichas con `url: pending`** o fuente circular ("GOS Database"). Ejemplo: `american/apple_pie_traditional`.
2. **108 de 144 ingredientes publicados con `calories: 0`** → un consumidor puede leer "0 kcal" como dato real cuando significa "desconocido".
3. **Grafo desconectado del catálogo**: solo **80 de 2.566 destinos únicos de `USES` (3,1 %)** apuntan a un ingrediente real. El resto son cadenas de texto libre (`ingredient_1_2_kg_de_paleta_de_cerdo...`).
4. **22 README + 6 índices regionales contados como recetas** en varios artefactos.
5. **2 títulos duplicados**: "Tamal Tolimense" y "Mote de Queso".
6. **1 receta CJK servida** (`japanese/chanchan_yaki`) pese a que la doc dice que se omiten.
7. **Licencias**: 130 fichas mencionan Wikipedia y **0 declaran CC BY-SA**. `NOTICE.md` no cubre la atribución por ficha.
8. **`llms.txt` y `robots.txt` se contradicen** entre sí y con la realidad.

### Lo que sí es sólido

- **Substancias: 30/30 con `formula`, `health_registry` y DOI.** Es la única capa con evidencia verificable de punta a punta.
- Esquema JSON estable, ids únicos, 0 duplicados de id.
- `packages/health-contract`: 139 tests.
- CI `verify-dois` y `verify-evidence` existen y corren.

> Nota: `docs/audit/ANOMALIAS-DATOS.md` (2026-10-01) detectó 23 de 44 DOI que apuntaban a otro artículo. No se re-auditó en esta pasada; el job `verify-dois` corre hoy, pero **no se comprobó que el problema esté cerrado**. Queda como verificación pendiente.

---

## 8. Plan de acción para mitigar el 100 %

Cada tarea tiene un criterio de verificación ejecutable. **39 tareas, 5 fases.** Sin las fases 0 y 1, cualquier otra cosa se atasca.

### Fase 0 — Parar el ruido (hoy, ~2 h)

| ID | Acción | Comando | Verificación |
|---|---|---|---|
| T0.1 | Quitar el pin vulnerable | `fast-uri: "^3.1.9"` en `pnpm-workspace.yaml:29` | `pnpm install && pnpm why fast-uri` |
| T0.2 | Borrar dep. muerta | quitar `"glob"` de `site/package.json:28`; root a `^14.0.6` | `rg "from 'glob'" site/` vacío; `pnpm run lint` rc=0 |
| T0.3 | Overrides de parche | añadir `cross-spawn ^7.1.1`, `ws ^8.23.1`, `terser ^5.51.3`, `serialize-javascript ^7.1.3`, `brace-expansion@2 2.1.7`, `brace-expansion@5 5.0.12` | `pnpm ls cross-spawn -r` → 7.1.1 |
| T0.4 | Borrar overrides inertes | quitar `overrides` de `package.json:36` y `site/package.json:66` | `rg '"overrides"' package.json site/package.json` vacío |
| T0.5 | Alinear Biome | `pnpm exec biome migrate --write` + commit `biome.json` | `pnpm exec biome ci .` rc=0 con 2.6.8 |
| T0.6 | Fusionar lo que ya está verde | `gh pr merge 504 --squash`, `gh pr merge 505 --squash`, regenerar lock de 507 y mergear | `gh pr checks 507` todo `pass` |
| T0.7 | Reabrir automatización | `gh workflow enable "Auto-Merge"`; `gh workflow disable "Guardian Agent"` (duplicado) | `state: active` en la API |

**Cierra:** A1–A7. **Esperado:** ~30 alertas menos y 3 PRs menos.

### Fase 1 — Desbloquear el repo (1 día)

| ID | Acción | Verificación |
|---|---|---|
| T1.1 | CI también en `push: develop` | run verde en push a `develop` |
| T1.2 | Quitar `continue-on-error` de `gos-audit` | un fallo de audit rompe CI |
| T1.3 | Cablear Playwright en CI + los 2 specs huérfanos (`catalog-top20`, `aui-render`) | 6/6 specs en `projects` |
| T1.4 | Merge `develop`→`main` (5 commits) y deploy | deploy run 2026-12-07+ verde; `/api/health` con timestamp nuevo |
| T1.5 | Cerrar los 61 PRs de Jules obsoletos | `gh pr list --state open` < 15 |
| T1.6 | Borrar workflows inertes (`site/.github/`) y ramas con remoto muerto | `git branch -vv` sin "desaparecido" |
| T1.7 | Unificar lockfiles del worker (pnpm workspace o mantener npm y acotar Dependabot) | 1 solo lockfile por ecosistema |
| T1.8 | Añadir gate `pnpm audit --prod --audit-level=high` | job nuevo, rojo si hay high en prod |
| T1.9 | Verificar `vars.CLOUDFLARE_ACCOUNT_ID` | `gh variable list` y deploy sin fallback hardcodeado |
| T1.10 | `.venv/` a `.gitignore` + limpiar 227 MB de `.git` | `git check-ignore .venv`; `du -sh .git` < 60 MB |

**Cierra:** B1–B9.

### Fase 2 — API honesta (2–3 días)

| ID | Acción | Verificación |
|---|---|---|
| T2.1 | Arreglar o retirar `/api/entities/*` | `dish` 200; `ingredient` count = 654 |
| T2.2 | Regenerar `/api/countries` desde la misma fuente que `index.json` | suma = 539; `china` 200 o ausente |
| T2.3 | `/api/health` real (o quitar `status/uptime` y dejar `generatedAt`) | timestamp = último deploy |
| T2.4 | Generar `/api-docs` desde el manifest | 200 |
| T2.5 | `/api/knowledge.json` o quitarlo de `robots.txt` | 200 o ausencia total |
| T2.6 | `/api/v1/translate`: precalcular catálogo filtrado por `entity`/`locale` en build, o documentar que es catálogo completo | `?entity=ajo&locale=en` devuelve 1 resultado |
| T2.7 | `/api/ingredients/variants.json`: poblar variantes o retirar el endpoint | 0 endpoints que prometen y no dan |
| T2.8 | **Decisión sobre rate limit**: poner el worker delante de Pages con `[[routes]]`, o **eliminar la promesa** del README | 40 GET → 429, o doc sin la cifra |
| T2.9 | Fuente única de conteos (manifest) y regenerar `llms.txt`, `robots.txt`, sitemap y README | test que compara todo contra `stats.json` |
| T2.10 | `Content-Type: application/json` en todas las rutas | `curl -I` |

**Cierra:** C1–C10. **T2.8 es bloqueante de seguridad**: no se puede publicar "30 req/min" sin que exista.

### Fase 3 — Datos y fuentes (continuo, semanal)

| ID | Acción | Verificación |
|---|---|---|
| T3.1 | Gate: ninguna ficha publicada con `url: pending` | build falla si aparece |
| T3.2 | Nutrición: `null` en vez de `0` cuando no hay fuente | 0 ingredientes publicados con `calories: 0` sin fuente |
| T3.3 | Enlazar el grafo al catálogo de ingredientes | ≥90 % de aristas `USES` resuelven a un `ingredientId` |
| T3.4 | Excluir README e índices regionales de los conteos de "recetas" | 536 platos, no 564 |
| T3.5 | Deduplicar "Tamal Tolimense" y "Mote de Queso" | 0 títulos duplicados |
| T3.6 | `NOTICE.md` con CC BY-SA de Wikipedia y atribución por ficha | gate que falle sin atribución |
| T3.7 | Sincronizar `llms.txt` / `robots.txt` / sitemap / README | 0 divergencias |

**Cierra:** D1–D10.

### Fase 4 — Distribución y negocio (mes)

| ID | Acción | Verificación |
|---|---|---|
| T4.1 | Publicar `@swal/gos-client` y `@swal/health-contract` en npm | `npm view` 200 |
| T4.2 | Renombrar el paquete Python (`gos` está ocupado) | `pip install` del nombre nuevo |
| T4.3 | Decidir ejercicios: superficie web/API o retirarlos | decisión documentada |
| T4.4 | Locales honestos: listar solo los 3 con aliases, o poblar los 19 | `supported_locales` = realidad |
| T4.5 | Contrato de integración/SLA con Fize (y OrionHealth si aplica) | documento firmado + métricas |

**Cierra:** E1–E8.

### Matriz de trazabilidad

| Área | Hallazgos | Tareas que los cierran |
|---|---|---|
| Dependencias | A1–A11 | T0.1–T0.7, T1.7, T1.8 |
| Automatización/CI | B1–B9 | T0.7, T1.1–T1.10 |
| API | C1–C10 | T2.1–T2.10 |
| Datos/fuentes | D1–D10 | T3.1–T3.7 |
| Negocio/distribución | E1–E8 | T4.1–T4.5, T2.9 |

**Cobertura: 48 hallazgos → 39 tareas. Ningún hallazgo queda sin acción asignada.**

---

## 9. Qué NO hacer

1. **No silenciar las alertas con `ignore` global** en `dependabot.yml`. Se pierde el rastro y el ruido vuelve por otra vía.
2. **No subir TypeScript a 7** (rompe `astro check`) ni **sigma a 4** (exige verificación visual del grafo). Los `ignore` actuales son correctos.
3. **No forzar `protobufjs` 7.x**: `onnx-proto` pide `^6`. Riesgo aceptado y documentado.
4. **No borrar `docs/` histórico** para "limpiar": hay decisiones registradas que sostienen la licencia y el alcance.
5. **No relicenciar ni dual-licenciar** sin CLA: 895 commits de terceros.
6. **No activar el cron de issues** (`schedule-jules-research.mjs`): abre issues sin pedido explícito.
7. **No reescribir `.git` con `filter-repo`** sin backup: es irreversible.

---

## 10. Cómo proceder (orden recomendado)

**Hoy:** T0.1 → T0.5 → T0.6 → T0.7. Es media tarde y elimina ~30 alertas, 3 PRs y el bucle de correos.

**Mañana:** T1.1 → T1.4. CI en `develop` y deploy de los 5 commits pendientes. Producción deja de estar congelada.

**Esta semana:** T1.5, T1.8, T2.8. Cerrar el backlog de Jules, poner el gate de auditoría y decidir el rate limit (la decisión de seguridad más urgente).

**Próximas dos semanas:** Fase 2 completa. La API deja de prometer lo que no da.

**Continuo:** Fase 3. Cada plato nuevo entra con fuente o no entra.

**Mes:** Fase 4. Distribución y contrato con Fize.

---

## Anexo — Comandos de verificación

```bash
# Alertas
gh api repos/southwest-ai-labs/gastronomic-open-standard-GOS/dependabot/alerts \
  --paginate --jq '[.[]|select(.state=="open")]|length'

# Estado de automatización
gh api repos/southwest-ai-labs/gastronomic-open-standard-GOS/actions/workflows \
  --jq '.workflows[] | "\(.state)\t\(.name)"'

# Backlog
gh pr list --state open --limit 200 --json number --jq 'length'

# Salud de la API
for u in api/index.json api/entities/dish api/health api-docs; do
  printf "%-24s " "$u"
  curl -sS -o /dev/null -w "%{http_code}\n" "https://gos.swal.network/$u"
done

# Rate limit (debe dar 429 si existe)
seq 1 40 | xargs -P10 -I{} curl -sS -o /dev/null -w "%{http_code}\n" \
  "https://gos.swal.network/api/health" | sort | uniq -c

# Tests
pnpm --dir site run test
cd worker && npm test

# Conteos
python3 docs/corpus-stats.py --check
```

---

*Informe generado el 2026-12-07 sobre `develop` @ `39c749e2`. Solo lectura: no se modificó ningún archivo del repo salvo este documento.*
