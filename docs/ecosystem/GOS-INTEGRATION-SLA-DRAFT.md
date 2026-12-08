# Borrador de contrato de integración y SLA — GOS ↔ Fize

> **BORRADOR — NO VINCULANTE.** Este documento describe qué se puede prometer hoy,
> qué haría falta para prometer un SLA y qué decisiones corresponden al owner.
> **No fija precios.** Cualquier cifra de precio, uptime, ventana de soporte o
> penalización debe aprobarla el owner de GOS y revisarla quien corresponda antes
> de firmar.

**Versión:** 0.1 (2026-12-07)
**Partes propuestas:** GOS (`southwest-ai-labs` / `iberi22/gastronomic-open-standard-GOS`)
y Fize (cliente de la nube opcional). OrionHealth queda como consumidor opcional
del contrato de salud, no del catálogo de alimentos.

---

## 1. Qué consume Fize hoy

Fize consume el catálogo de GOS con **`@swal/gos-client`** contra la API pública
`https://gos.swal.network/api/v1`.

| Superficie | Uso en Fize | Estado |
|---|---|---|
| `getManifest()` | Versión, `contentHash`, `generatedAt`, conteos y licencia | Funciona |
| `getIngredient(idOrSlug)` | Ficha de ingrediente y nutrición por 100 g | Funciona |
| `searchIngredients(q, { lang })` | Búsqueda local sobre el catálogo cacheado | Funciona en cliente |
| `listDishes()` / `getDish(id)` | Catálogo de platos | Funciona |
| `nutritionFor(items)` | Suma de nutrientes para una receta | Funciona en cliente |
| Caché (`indexedDbCache`) | Copia completa por colección, invalidada por URL + versión + hash | Funciona |

El cliente no tiene dependencias de runtime. Fize lo declara por `file:` mientras
el paquete no esté publicado en npm. `gosDataset` (en `swal.health/v1`) registra
la versión y el hash del manifest usados para calcular nutrientes.

**Qué no consume Fize:** ejercicios, vectores, grafo, traducciones precalculadas
ni el sitio HTML. La integración es de datos, no de páginas.

---

## 2. Qué garantiza GOS hoy (sin SLA)

| Garantía | Estado real | Evidencia |
|---|---|---|
| Dataset versionado | `manifest.json` publica `version`, `contentHash` (SHA-256), `generatedAt` y `counts` | `GET /api/v1/manifest.json` |
| Integridad del dato | El cliente invalida caché por `contentHash`; el consumidor puede fijar `gosDataset` | `@swal/gos-client`, `swal.health/v1` |
| Licencia | AGPL-3.0-or-later sobre el repositorio; atribución en `NOTICE.md` | `LICENSE`, `docs/LICENSING.md` |
| Estabilidad de esquema | Existe un contrato `swal.health/v1` y schemas JSON 2020-12 | `schemas/ecosystem/v1/` |
| Disponibilidad | **Sin SLA.** Cloudflare Pages estático + Worker; sin página de estado ni monitoreo sintético | Auditoría 2026-12-07 |
| Rate limit | **No verificable en producción**; la promesa de 30 req/min no se observa | Auditoría 2026-12-07, §6 |
| Exactitud nutricional | **No garantizada**: 5,5 % de ingredientes con nutrición real; 0,5 % con URL de fuente | Auditoría 2026-12-07 §7; `docs/stats.json` |
| Cobertura de locales | 3 locales con aliases (`es`, `en`, `zh`); 19 sin datos | `docs/TRANSLATION_GUIDE.md` |
| Ejercicios | 1.324 registros MIT **sin API ni web** | `docs/EXERCISES-DECISION.md` |

**Conclusión:** hoy GOS garantiza *procedencia, versión y licencia*, no
*disponibilidad ni exactitud*. Un SLA no puede prometer más de lo que el dataset
sostiene.

---

## 3. Qué garantizaría un SLA (propuesta sujeta a aprobación)

### 3.1 Disponibilidad

- **Objetivo de uptime mensual:** `[OWNER: definir]`. Rango de referencia para
  discutir: 99,0 %–99,9 %. No se compromete ninguna cifra en este borrador.
- **Medición:** sonda sintética cada 60 s contra `/api/v1/manifest.json` y
  `/api/health` desde al menos 2 regiones, con agregación mensual.
- **Exclusiones:** caídas de Cloudflare fuera del control de GOS, mantenimiento
  anunciado con ≥72 h, fuerza mayor y fallos de red del cliente.
- **Créditos o penalización:** `[OWNER: definir]`; no se inventan porcentajes.

### 3.2 Latencia y errores

- **Disponibilidad de respuesta:** 5xx < `[OWNER: definir]` % mensual.
- **Latencia p95:** `[OWNER: definir]` ms para endpoints JSON cacheados en CDN.
- **Tamaño y caché:** los endpoints son estáticos; se puede prometer
  `Cache-Control` y `ETag` estables, no latencia de origen.

### 3.3 Cambios incompatibles

- **Semántica de versiones:** definir y aplicar SemVer al manifest y a la API.
  Hoy `version` existe pero no hay política publicada.
- **Aviso previo:** cambios incompatibles solo en una versión mayor, con aviso de
  `[OWNER: definir]` días (referencia: 30) por el canal de integración.
- **Ventana de convivencia:** la versión mayor anterior sigue disponible
  `[OWNER: definir]` meses (referencia: 6).
- **Cambios aditivos** (campos nuevos, más entradas) no son incompatibles y no
  requieren aviso, pero cambian `contentHash`.
- **Deprecaciones:** un endpoint anunciado como deprecado al menos
  `[OWNER: definir]` días antes de retirarse.

### 3.4 Soporte

- **Canal:** `[OWNER: definir]` (email, issue privada o Slack).
- **Horario:** `[OWNER: definir]` (referencia: días hábiles, zona America/Bogota).
- **Primera respuesta:** `[OWNER: definir]` (referencia: 2 días hábiles).
- **Incidentes:** comunicación en `[OWNER: definir]` horas y postmortem para
  caídas que superen el objetivo.
- **Contacto de seguridad:** divulgación responsable; no hay PII en GOS.

### 3.5 Frescura del dato

- **Frecuencia de regeneración del manifest:** `[OWNER: definir]`.
- **Antigüedad máxima de `generatedAt`:** `[OWNER: definir]` días.
- **Aviso de cambio de `contentHash`:** el consumidor lo detecta por el manifest;
  no se promete un push.

### 3.6 Precio

**A definir por el owner. Este documento no fija precio, moneda, periodicidad ni
penalización.** Cualquier cifra debe salir de una decisión de negocio explícita y
de la revisión legal correspondiente.

---

## 4. Métricas medibles

| Métrica | Definición | Fuente | Objetivo |
|---|---|---|---|
| Uptime | % de sondas 200 en el mes | Monitor sintético | `[OWNER]` |
| Error rate | 5xx / total de respuestas | Logs de Cloudflare | `[OWNER]` |
| Latencia p95 | Percentil 95 de respuesta JSON | Monitor sintético | `[OWNER]` |
| Frescura | Días desde `manifest.generatedAt` | Manifest | `[OWNER]` |
| Deriva de contrato | Campos/rutas que difieren del manifest | Test de contrato en CI | 0 |
| Aviso de cambio | Días entre aviso y cambio incompatible | Registro de cambios | `[OWNER]` |
| Primera respuesta | Horas hábiles hasta acuse | Buzón de soporte | `[OWNER]` |
| Cobertura de datos | % de ingredientes publicados con fuente y nutrición real | `docs/stats.json` | Informativo, no SLA |

Las métricas de datos son **informativas**: hoy no alcanzan un umbral vendible.
Mezclarlas con el SLA de disponibilidad confundiría «el servicio responde» con
«el dato es correcto».

---

## 5. Qué NO incluye este SLA

- Exactitud nutricional, médica o dietética. GOS publica procedencia y versión;
  no sustituye a un nutricionista.
- Cobertura de los 19 locales sin datos ni rutas localizadas.
- Traducción on-device: depende del navegador del usuario.
- API de ejercicios: la decisión está en `docs/EXERCISES-DECISION.md` y **no** se
  ha implementado.
- Rate limit o protección antiabuso: hasta resolver la Fase 2, no se promete.
- Disponibilidad de `api.gos.swal.network` u otros hostnames no canónicos.
- Soporte 24/7, personal dedicado o desarrollo de features a medida.
- Copia privada con SLA: es una alternativa de negocio separada; requeriría un
  espejo propio y su propio contrato.

---

## 6. Obligaciones del consumidor (Fize)

- Cumplir AGPL-3.0-or-later y conservar la atribución de `NOTICE.md` y
  `docs/LICENSING.md` en cualquier distribución.
- Respetar `contentHash` y `version` del manifest; no mezclar versiones en un
  mismo cálculo nutricional.
- No presentar los datos como clínicamente validados ni ocultar los vacíos
  (`calories: 0` sin fuente significa desconocido, no cero).
- Reportar roturas de contrato con un caso reproducible.
- No declarar que GOS ofrece garantías que este contrato no cubre. El dato es
  abierto y la licencia permite uso comercial; lo que no se hereda es el SLA.

---

## 7. Decisiones que requieren al owner

| # | Decisión | Estado |
|---|---|---|
| 1 | ¿Se ofrece SLA o solo un compromiso de mejores esfuerzos? | Pendiente |
| 2 | Uptime objetivo y método de medición | Pendiente |
| 3 | Precio, moneda, periodicidad y penalización | Pendiente — **no inventar** |
| 4 | Ventana de aviso y soporte de versiones mayores | Pendiente |
| 5 | Horario, canal y primera respuesta de soporte | Pendiente |
| 6 | ¿Se publica una página de estado y monitoreo sintético? | Pendiente |
| 7 | ¿Se ofrece espejo privado con SLA? | Pendiente |
| 8 | Revisión legal de AGPL y del contrato | Pendiente |
| 9 | Firma y fecha de entrada en vigor | Pendiente |

## 8. Próximos pasos sugeridos

1. El owner elige entre «mejores esfuerzos documentados» y «SLA con métricas».
2. Implementar sonda sintética y página de estado **antes** de firmar un uptime.
3. Publicar una política de versiones y cambios incompatibles.
4. Resolver la Fase 2 (rate limit y contrato de API) antes de prometer abuso.
5. Revisión legal y firma.

---

**Este documento es un borrador interno.** No constituye una oferta, no fija
precio y no compromete disponibilidad. Cualquier promesa pública requiere la
aprobación explícita del owner.
