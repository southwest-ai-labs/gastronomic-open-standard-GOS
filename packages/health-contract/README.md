# @swal/health-contract

Contrato TypeScript ESM, sin dependencias de runtime, para los registros de salud
del ecosistema SWAL (`swal.health/v1`). Implementa la creación, validación y
transporte de `dietary-profile`, `meal-log` y `workout-session`. La
especificación canónica es
[`docs/ecosystem/CONTRATO-DATOS.md`](https://github.com/iberi22/gastronomic-open-standard-GOS/blob/develop/docs/ecosystem/CONTRATO-DATOS.md).

## Instalación

```bash
pnpm add @swal/health-contract
# o
npm install @swal/health-contract
```

**La publicación en npm está pendiente de aprobación del owner.** Mientras no
esté en el registro, dentro del monorepo se usa `"@swal/health-contract":
"workspace:^"`; fuera de él, una ruta `file:` al paquete.

Requiere un entorno con Web Crypto, `TextEncoder`/`TextDecoder` y base64 web.
El paquete no incluye dependencias de runtime; `ajv` y `ajv-formats` solo se usan
en los tests.

## Uso

```ts
import {
  ulid,
  makeRecord,
  validateRecord,
  toFile,
  fromFile,
  encodeDeepLink,
  decodeDeepLink,
  DeepLinkSizeError,
} from '@swal/health-contract';

const profile = makeRecord('dietary-profile', {
  allergens: ['gos:allergen/peanut'],
  diets: ['gos:dish/mediterranean'],
  targets: { kcalPerDay: 2200, proteinGPerDay: 140 },
  expiresAt: '2026-10-03T18:00:00Z',
}, {
  subject: `subj_${ulid()}`,
  source: { app: 'orionhealth', version: '1.0.0' },
  gosDataset: `1.4.0+sha256:${'a'.repeat(64)}`,
});

validateRecord(profile);            // { ok: true, errors: [] }
const text = toFile([profile]);     // archivo .swalhealth.json
const records = fromFile(text);     // HealthRecord[]
const link = await encodeDeepLink(records, 'https://example.org/import');
const imported = await decodeDeepLink(link);
```

`makeRecord()` genera `id` (ULID) y `createdAt`, construye el discriminador
`schema` y valida el resultado. `validateRecord()` acepta datos desconocidos y
devuelve `{ ok, errors }`. Los helpers de transporte validan todos los registros
y lanzan `ContractValidationError` con la lista de errores.

## Contrato

- Esquema: `swal.health/v1/<record-type>`.
- Sujeto: seudónimo local `subj_<ULID>`, nunca nombre, correo ni documento.
- `gosDataset`: versión del dataset GOS más `+sha256:<hash>` del manifest usado
  para calcular nutrientes.
- Archivo: `.swalhealth.json` con un array JSON de sobres completos.
- Deep link: `#p=` en HTTPS o `?p=` en esquema de app; gzip + base64url cuando
  hay `CompressionStream`. Límite de **8192 bytes UTF-8**; por encima se lanza
  `DeepLinkSizeError` y se ofrece el archivo como alternativa.
- El fragmento y gzip no cifran: el enlace solo debe compartirse con el destino
  autorizado.

Los registros permanecen en el dispositivo. El paquete no implementa identidad,
almacenamiento, sincronización ni consentimiento; eso corresponde a la app
consumidora (por ejemplo OrionHealth).

## Desarrollo

```bash
pnpm --filter @swal/health-contract build
pnpm --filter @swal/health-contract test
pnpm --filter @swal/health-contract check
```

`prepack` compila `dist/` antes de empaquetar; `prepublishOnly` compila y ejecuta
los 139 tests.

## Licencia

AGPL-3.0-or-later. Ver [`LICENSE`](./LICENSE) y
[`docs/LICENSING.md`](https://github.com/iberi22/gastronomic-open-standard-GOS/blob/develop/docs/LICENSING.md).
