# Decisión sobre `exercises/` — 2026-12-07

**Estado:** propuesta documentada, pendiente de aprobación del owner.
**Alcance:** este documento decide qué hacer con el catálogo de ejercicios; **no**
lo expone. Cualquier endpoint o página es trabajo de una fase posterior.

## Qué hay hoy

- **10 archivos JSON** en `exercises/`, uno por grupo corporal (`back`, `cardio`,
  `chest`, `lower-arms`, `lower-legs`, `neck`, `shoulders`, `upper-arms`,
  `upper-legs`, `waist`).
- **1.324 registros** en total (verificado: `back` 203, `upper-arms` 292,
  `upper-legs` 227, `waist` 169, `chest` 163, `shoulders` 143, `lower-legs` 59,
  `lower-arms` 37, `cardio` 29, `neck` 2). Peso: **1,1 MB**.
- Cada registro trae `slug`, `name`, `bodyPart`, `equipment`, `targetMuscle`,
  `secondaryMuscles`, `steps`, `sourceId` y `artRef`.
- **Sin imágenes ni GIFs**: el medio del upstream tiene título sin resolver y se
  excluyó a propósito. Solo quedan metadatos y texto de instrucciones.
- Licencia del texto: **MIT**, con la cadena de procedencia documentada en
  `exercises/README.md` y `NOTICE.md`.
- **No hay superficie web ni API**: los archivos no se copian a `site/dist` y
  ningún endpoint los sirve.

## Qué depende ya de este catálogo

| Consumidor | Dependencia | Si se retira |
|---|---|---|
| `@swal/health-contract` | `ex:<slug>` es una de las dos mitades del vocabulario de ejercicios (`wg:` es la otra); `test/exercises.test.ts` recorre los 10 archivos y valida 1.324 slugs | Se rompen los tests y el contrato `swal.health/v1` pierde un vocabulario |
| `swal-training` | Declara sesiones con refs `ex:` cuando el ejercicio no está en `workout-guide` | Se queda sin catálogo de respaldo |
| `docs/ecosystem/` | Documenta el flujo `workout-session` con `ex:` | La documentación del ecosistema queda falsa |

Retirar no es borrar 10 archivos: obliga a cambiar el contrato, los schemas, los
fixtures, los tests y la documentación del ecosistema.

## Opciones

| # | Opción | Coste | Valor | Riesgo |
|---|---|---|---|---|
| A | **Exponer por API estática versionada** (`/api/v1/exercises/*.json`), sin UI | Bajo: copiar 10 JSON en el build, entrada en el manifest, tests de conteo y hash; ~1 día | Alto: 1.324 registros pasan de peso muerto a dato consumible por `swal-training`/BioHuman; cierra el circuito de `ex:` | Bajo: no hay runtime nuevo, solo archivos estáticos en Pages |
| B | Integrarlo en el sitio (páginas o buscador de ejercicios) | Alto: 1.324 fichas sin imágenes, diseño, SEO, i18n, QA visual; varios días | Medio: tráfico potencial, pero GOS es un estándar gastronómico y el ejercicio no es su dominio | Medio: amplía el alcance del sitio y compite con el contenido gastronómico |
| C | Retirarlo del repo | Medio-alto: cirugía de contrato, schemas, fixtures y tests | Bajo: menos superficie, pero se pierde un activo ya pagado (ingesta y normalización) | Alto: rompe `@swal/health-contract` y la promesa a `swal-training` |

## Recomendación

**Opción A: exponerlo por API estática versionada, sin integrarlo en el sitio.**

Argumentos:

1. **El coste marginal es casi cero.** Son archivos que ya existen y que el build
   de Pages puede copiar; no hace falta worker, base de datos ni rate limit nuevo.
2. **El valor ya está pagado.** La ingesta, deduplicación y normalización de 1.324
   registros está hecha; hoy no la usa nadie fuera de los tests.
3. **Cierra un contrato existente.** `swal.health/v1` ya acepta `ex:<slug>`; sin
   endpoint, el consumidor no puede resolver la referencia. Exponer el catálogo
   convierte una referencia válida en una referencia *resoluble*.
4. **No invade el sitio.** GOS es gastronomía; una sección de ejercicios sin
   imágenes añade ruido y deuda de diseño. La API deja el dato disponible sin
   cambiar la propuesta editorial.
5. **Retirarlo cuesta más que publicarlo.** Habría que tocar contrato, schemas,
   fixtures y tests, y dejaría de cumplirse la documentación del ecosistema.

Condiciones: mantener el aviso MIT y la procedencia en el manifest; no añadir
imágenes; declarar que el texto **no está validado por un entrenador titulado**
(ya está en `exercises/README.md`); y no prometer tasa de refresco ni exactitud
clínica.

## Criterio de aceptación si se decide exponer

La tarea se considera hecha solo si se cumple todo esto:

- [ ] `GET /api/v1/exercises/manifest.json` → 200, `application/json`, con
      `version`, `contentHash` (SHA-256 reproducible), `generatedAt`,
      `count: 1324`, `license: "MIT"`, `media: false` y la procedencia.
- [ ] `GET /api/v1/exercises/all.json` (o shards por grupo) → 200; la suma de
      registros es **1.324** y los `slug` son **únicos** (1.324 distintos).
- [ ] La distribución por `bodyPart` coincide con los 10 archivos de origen.
- [ ] Ningún registro expone `img` ni `gif`; el payload no crece con medios.
- [ ] `@swal/gos-client` gana `listExercises()` / `getExercise(slug)` con tests, y
      sube la versión menor; el consumidor puede cachear por `contentHash`.
- [ ] Un test resuelve los 1.324 `ex:<slug>` contra el catálogo (hoy el contrato
      solo valida el formato de la referencia).
- [ ] `/api/v1/manifest.json` incluye el conteo de ejercicios y el hash, sin
      duplicar la fuente de verdad.
- [ ] `NOTICE.md` y `exercises/README.md` viajan con el dato; la respuesta enlaza
      ambos.
- [ ] No se anuncia rate limit ni SLA para esta ruta; es estática.
- [ ] Aprobación explícita del owner: GOS está en Anillo 2 (feature-freeze).

## Lo que este documento no decide

- No se implementa el endpoint aquí.
- No se cambia `@swal/health-contract` ni sus tests.
- No se integra nada en `site/`.
- No se fija fecha; la ejecución depende de la prioridad del owner y de la Fase 2
  (contrato de API honesto).
