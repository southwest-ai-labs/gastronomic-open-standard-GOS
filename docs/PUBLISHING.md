# Publicación de paquetes GOS

**Estado:** preparado para publicar, **no publicado**. Este documento deja el
procedimiento exacto; la ejecución requiere credenciales que no están en el repo.

## Estado actual (2026-12-07)

| Paquete | Registro | Nombre | Versión | Tests | Publicado |
|---|---|---|---|---:|---|
| `packages/gos-client` | npm | `@swal/gos-client` | 0.1.0 | 17 | ❌ `npm view` → 404 |
| `packages/health-contract` | npm | `@swal/health-contract` | 0.1.0 | 139 | ❌ `npm view` → 404 |
| raíz `gos/` | PyPI | `gos-standard` (módulo `gos`) | 2.0.0 | 1 passed + 8 skipped | ❌ `pypi.org/pypi/gos-standard/json` → 404 |

`gos` **no** se puede usar como nombre de distribución: ya pertenece a otro
proyecto en PyPI (`https://pypi.org/pypi/gos/json` → 200). El nombre de
distribución es `gos-standard`; el módulo sigue siendo `gos`.

## Requisitos previos

### npm

- Cuenta npm con **2FA activo** y permiso para publicar en el scope `@swal`
  (miembro de la organización o propietario del scope).
- `npm login` interactivo; verificar con `npm whoami`.
- No hay token npm en el repositorio ni en CI. No lo añadas.
- Si tu configuración global tiene `ignore-scripts=true`, publica con
  `--ignore-scripts=false` para que corra `prepublishOnly`.

### PyPI

- Cuenta PyPI con **2FA** y un **API token** con permiso de subida.
- `TWINE_USERNAME=__token__` y `TWINE_PASSWORD=pypi-…` en el entorno, nunca en
  un archivo versionado.
- `uv` (recomendado) o `build` + `twine`.

## Publicar en npm

Desde la raíz del repo, con el árbol limpio y la rama ya fusionada:

```bash
# 1. Verificar que los tests pasan
pnpm --dir packages/gos-client test
pnpm --dir packages/health-contract test

# 2. Empaquetar y revisar el artefacto ANTES de publicar
pnpm --dir packages/gos-client pack
tar -tzf packages/gos-client/swal-gos-client-0.1.0.tgz
pnpm --dir packages/health-contract pack
tar -tzf packages/health-contract/swal-health-contract-0.1.0.tgz

# 3. Publicar cada paquete por separado
cd packages/gos-client
npm publish --access public
cd ../health-contract
npm publish --access public

# 4. Verificar el registro
npm view @swal/gos-client version
npm view @swal/health-contract version
```

Notas:

- `prepublishOnly` ejecuta `build + test`; `prepack` compila `dist/` antes de
  empaquetar. Ambos scripts están en cada `package.json`.
- `publishConfig.access: "public"` ya está declarado; el `--access public` es
  redundante pero explícito.
- El tarball debe contener `dist/`, `README.md`, `LICENSE` y `package.json`.
  **No** debe contener `src/`, `tests/`, `node_modules/` ni `.tgz`.
- Para subir versión: `npm version patch|minor --no-git-tag-version`, commit y PR.
  No publiques desde un worktree con cambios sin commitear.

## Publicar en PyPI

```bash
# 1. Tests (entorno con pydantic, pyyaml, click y pytest)
python3 -m pytest -q

# 2. Construir el artefacto
uv build --out-dir /tmp/gos-dist

# 3. Revisar metadatos y contenido
uvx twine check /tmp/gos-dist/*
unzip -l /tmp/gos-dist/gos_standard-2.0.0-py3-none-any.whl

# 4. Subir (token en el entorno, 2FA en la cuenta)
TWINE_USERNAME=__token__ TWINE_PASSWORD=pypi-... \
  uvx twine upload /tmp/gos-dist/*

# 5. Verificar la instalación real
python3 -m venv /tmp/gos-pypi-check
/tmp/gos-pypi-check/bin/pip install gos-standard
/tmp/gos-pypi-check/bin/python -c "import gos; print(gos.__name__)"
/tmp/gos-pypi-check/bin/gos --help
```

Notas:

- El paquete se instala como `gos-standard`, pero se importa como `gos`.
  No documentes `import gos_standard`.
- El entry point `gos = "gos.cli:main"` funciona: `main()` existe y se verificó
  con el wheel instalado.
- **Pendiente fuera de esta isla:** `uv.lock` todavía declara el proyecto raíz
  como `gos`. Tras el renombrado hay que ejecutar `uv lock` y commitear el lock
  en una tarea de dependencias. Sin eso, `uv run --frozen` fallará por lock
  desactualizado.

## Checklist antes de publicar

- [ ] Tests npm: 17 + 139 en verde.
- [ ] Tests Python: 1 passed, 8 skipped (los 8 requieren `site/graph-data.json`).
- [ ] `tar -tzf` del tarball npm: solo `dist/`, `README`, `LICENSE`, `package.json`.
- [ ] `LICENSE` = AGPL-3.0-or-later en ambos paquetes y en `pyproject.toml`.
- [ ] Versión decidida por el owner (hoy 0.1.0 en npm y 2.0.0 en Python).
- [ ] `CHANGELOG.md` actualizado si el owner lo exige para la release.
- [ ] `npm view` / `pypi.org/pypi/.../json` siguen dando 404 antes del primer publish.
- [ ] Rama fusionada en `develop` (y `main` si aplica) y árbol limpio.
- [ ] 2FA activo en npm y PyPI; token solo en el entorno.

## Decisiones del owner

| # | Decisión | Estado |
|---|---|---|
| 1 | ¿Publicar ahora `@swal/gos-client` y `@swal/health-contract`? | Pendiente |
| 2 | ¿Mantener 0.1.0 o subir a 1.0.0 antes del primer publish? | Pendiente |
| 3 | ¿Quién custodia el token de PyPI y el acceso al scope `@swal`? | Pendiente |
| 4 | ¿Se publica también `gos-standard` en PyPI o solo se distribuye por git? | Pendiente |
| 5 | ¿Se añade un job de release en CI con token granular? | Pendiente |

**No hay credenciales en el repositorio y este documento no autoriza a publicar.**
