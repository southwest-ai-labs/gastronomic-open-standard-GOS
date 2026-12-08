# Guía de Traducción de Recetas

Esta guía explica cómo traducir recetas del chino al español manteniendo la calidad y estructura original.

> **Aviso de honestidad (2026-12-07).** El sitio tiene **contenido fuente en español**, aliases de búsqueda solo para `es`, `en` y `zh`, y traducción **on-device** en Chrome/Edge para 5 idiomas. **No hay 22 locales con contenido** ni rutas localizadas. Antes de anunciar idiomas, lee [Estado real de los locales](#estado-real-de-los-locales-2026-12-07).

---

## Estado real de los locales (2026-12-07)

Esta sección es la fuente de verdad para cualquier texto público (README, sitio,
issues, propuestas) que hable de idiomas. El resto de esta guía describe el
proceso editorial de traducción; no es una promesa de cobertura.

### Qué significa «locale» aquí

Hay tres cosas distintas que no deben mezclarse:

| Concepto | Qué es | Dónde vive |
|---|---|---|
| **Contenido fuente** | Fichas redactadas en español | `site/src/content/**` (564 archivos de platos, de los que 536 son fichas reales; 144 ingredientes publicados; 30 substancias) |
| **Aliases** | Nombres y sinónimos buscables por idioma; no son páginas traducidas | Frontmatter `aliases:` de cada ficha |
| **Traducción on-device** | El navegador traduce el texto visible del DOM en el cliente | `site/src/lib/chrome-translate.ts` |

Un alias en `en` **no** significa que exista una ficha en inglés, ni una ruta
`/en/`, ni un `hreflang`. Significa que buscar «garlic» encuentra la ficha del ajo.

### Cobertura real de aliases

Entidades contadas: **564 archivos de platos (536 fichas reales) + 144 ingredientes
publicados + 30 substancias**. Una entrada cuenta si tiene al menos un alias no
vacío en ese idioma.

| Locale | Idioma | Nativo | Entradas con alias | Estado |
|---|---|---|---:|---|
| `es` | Spanish | Español | 55 | ✅ Autoría + sinónimos en ingredientes |
| `en` | English | English | 61 | ✅ 15 platos, 26 ingredientes, 20 substancias |
| `zh` | Chinese | 中文 | 55 | ✅ Solo ingredientes |
| `hi` | Hindi | हिन्दी | 0 | ⛔ Sin datos |
| `ar` | Arabic | العربية | 0 | ⛔ Sin datos |
| `pt` | Portuguese | Português | 0 | ⛔ Sin datos |
| `bn` | Bengali | বাংলা | 0 | ⛔ Sin datos |
| `ru` | Russian | Русский | 0 | ⛔ Sin datos |
| `ja` | Japanese | 日本語 | 0 | ⛔ Sin datos |
| `pa` | Punjabi | ਪੰਜਾਬੀ | 0 | ⛔ Sin datos |
| `de` | German | Deutsch | 0 | ⛔ Sin datos |
| `jv` | Javanese | Basa Jawa | 0 | ⛔ Sin datos |
| `wu` | Wu Chinese | 吴语 | 0 | ⛔ Sin datos |
| `ms` | Malay | Bahasa Melayu | 0 | ⛔ Sin datos |
| `te` | Telugu | తెలుగు | 0 | ⛔ Sin datos |
| `vi` | Vietnamese | Tiếng Việt | 0 | ⛔ Sin datos |
| `ko` | Korean | 한국어 | 0 | ⛔ Sin datos |
| `fr` | French | Français | 0 | ⛔ Sin datos |
| `ta` | Tamil | தமிழ் | 0 | ⛔ Sin datos |
| `ur` | Urdu | اردو | 0 | ⛔ Sin datos |
| `id` | Indonesian | Bahasa Indonesia | 0 | ⛔ Sin datos |
| `mr` | Marathi | मराठी | 0 | ⛔ Sin datos |

**Resumen:** 3 locales con aliases (`es`, `en`, `zh`); **19 con cero**. De las
536 fichas reales de platos, solo 15 tienen aliases (en `en`), y no existe ninguna
ruta localizada ni `hreflang`.

La lista de 22 códigos de `site/src/lib/locales.ts` es la **whitelist de validación**
de `/api/v1/translate`, no una declaración de contenido. Para 19 de esos códigos el
endpoint devuelve listas de aliases vacías. Hasta que se cambie el código (fuera
del alcance de este documento), cualquier texto debe explicar esa diferencia.

### Traducción on-device en Chrome/Edge

`site/src/lib/chrome-translate.ts` usa la **Translator API** integrada del
navegador:

- Idioma fuente: `es` (el contenido del sitio está en español).
- Destinos ofrecidos en el menú: `es`, `en`, `zh`, `hi`, `fr`.
- Solo **Chrome 138+ / Edge 148+ de escritorio**. Sin soporte, el menú muestra un
  mensaje honesto y no finge traducir.
- La descarga del paquete de idioma exige un **gesto del usuario**; la traducción
  ocurre en el dispositivo y no se envía texto a un servidor.
- Traduce nodos de texto visibles de `<main>` en lotes de ≤800 caracteres. **No**
  traduce URLs, metadatos, títulos de pestaña ni contenido fuera de `<main>`, y no
  genera rutas ni HTML indexable. Para SEO, la página sigue siendo una sola en
  español.
- No persiste traducciones ni sustituye la traducción editorial.

Por tanto, «on-device» cubre **5 idiomas de lectura** en navegadores compatibles;
no cubre los 22 locales de la whitelist ni produce contenido localizado.

### Reglas para anunciar idiomas

✅ Correcto:

- «Contenido fuente en español, con aliases de búsqueda en español, inglés y chino.»
- «Traducción local en Chrome/Edge para español, inglés, chino, hindi y francés.»
- «3 locales con aliases; 19 sin contenido.»

⛔ Incorrecto:

- «22 idiomas» o «soporte para 22 locales».
- «Traducciones en 20 idiomas» o «hreflang para 22 locales».
- Presentar la whitelist de `/api/v1/translate` como cobertura de contenido.

### Criterio de aceptación para cambiar el código

Cuando otra fase toque `site/` o la API, el cambio es honesto solo si:

- [ ] `supported_locales` se reduce a los 3 con aliases, **o** se separa en
      `content_locales: ["es","en","zh"]` y `on_device_targets: ["es","en","zh","hi","fr"]`.
- [ ] El selector de idioma etiqueta la traducción como on-device y no como
      «contenido en X».
- [ ] No se emite `hreflang` mientras no existan rutas localizadas reales.
- [ ] Un test comprueba que cada locale anunciado tiene al menos una entrada con
      alias, o que está marcado explícitamente como on-device.
- [ ] La tabla de este documento se actualiza en el mismo PR.

---

### Guía editorial de traducción de recetas

El resto del documento describe cómo traducir fichas del chino al español. Es un
proceso manual/asistido para **aumentar contenido**, no una cobertura automática
de locales.

## 📋 Índice

1. [Convenciones de nomenclatura](#convenciones-de-nomenclatura)
2. [Estructura de archivos](#estructura-de-archivos)
3. [Métodos de traducción](#métodos-de-traducción)
4. [Directrices de calidad](#directrices-de-calidad)
5. [Ejemplos](#ejemplos)

## Convenciones de nomenclatura

### Sufijo `.es.md`

Todas las traducciones al español deben usar el sufijo `.es.md`:

```text
dishes/aquatic/红烧鱼.md         # Original en chino
dishes/aquatic/红烧鱼.es.md      # Traducción en español
```

### Nombres de archivo

- **NO cambies** el nombre del archivo original
- Mantén el nombre en chino y simplemente agrega `.es.md`
- Esto permite vincular fácilmente las versiones original y traducida

## Estructura de archivos

### Organización por idiomas

```text
dishes/
├── aquatic/
│   ├── 红烧鱼.md        # Original (chino)
│   ├── 红烧鱼.es.md     # Español
│   └── 红烧鱼.en.md     # Inglés (futuro)
├── breakfast/
│   ├── 完美水煮蛋.md
│   └── 完美水煮蛋.es.md
```

### Mantener estructura paralela

- Los archivos `.es.md` deben estar en el mismo directorio que el original
- Facilita la navegación y mantenimiento
- Permite scripts automatizados para validar traducciones

## Métodos de traducción

### 1. Traducción Manual ✍️

**Cuándo usar:**

- Recetas complejas con terminología especializada
- Primera traducción de referencia
- Validación de traducciones automáticas

**Proceso:**

1. Leer la receta completa en el original
2. Investigar términos culinarios desconocidos
3. Traducir manteniendo el formato markdown
4. Revisar y corregir

### 2. Traducción Automatizada 🤖

**Cuándo usar:**

- Traducción en lote de muchas recetas
- Traducciones que luego serán revisadas manualmente

**Herramienta:**

```bash
# Traducir una receta
python automation/translate_recipes.py --input dishes/aquatic/红烧鱼.md

# Traducir un directorio completo
python automation/translate_recipes.py --batch dishes/breakfast/

# Traducir todo el repositorio
python automation/translate_recipes.py --all --limit 10  # Limitar a 10 recetas
```

**Requisitos:**

```bash
pip install google-generativeai
export GEMINI_API_KEY="tu-api-key"
```

## Directrices de calidad

### ✅ Lo que DEBES hacer

1. **Mantener formato markdown exacto:**

   ```markdown
   # Título principal
   ## Subtítulo
   - Lista
   * Otra lista
   **Negrita**
   ```

2. **Preservar nombre original entre paréntesis:**

   ```markdown
   # Pescado en Salsa Roja (红烧鱼)
   ```

3. **Traducir terminología culinaria con precisión:**
   - 红烧 → "en salsa roja" (no "cocido rojo")
   - 水煮 → "cocido en agua" o "hervido"
   - 清蒸 → "al vapor"
   - 油炸 → "frito"

4. **Mantener medidas sin conversión:**

   ```markdown
   - Sal: 10g    # NO convertir a cucharadas
   - Agua: 500ml # Mantener mililitros
   ```

5. **Traducir advertencias fielmente:**

   ```markdown
   - **ADVERTENCIA**: Si nunca has usado un cuchillo...
   ```

6. **Conservar enlaces e imágenes:**

   ```markdown
   ![Pescado](https://ejemplo.com/imagen.jpg)  # No modificar
   ```

### ❌ Lo que NO debes hacer

1. **Cambiar estructura del documento**
2. **Omitir secciones** (incluso si parecen redundantes)
3. **Añadir contenido nuevo** no presente en el original
4. **Traducir nombres de archivo o rutas**
5. **Convertir unidades de medida** (mantener sistema métrico)

## Ejemplos

### Ejemplo 1: Receta Simple

**Original (`完美水煮蛋.md`):**

```markdown
# 完美水煮蛋的做法

预估烹饪难度：★★★★★

## 必备原料和工具

- 新鲜鸡蛋（推荐 AA 级）
- 100°C 沸水锅
```

**Traducción (`完美水煮蛋.es.md`):**

```markdown
# Huevo Cocido Perfecto (完美水煮蛋)

Dificultad estimada: ★★★★★

## Ingredientes y herramientas esenciales

- Huevos frescos (recomendado grado AA)
- Olla de agua hirviendo a 100°C
```

### Ejemplo 2: Secciones estándar

| Chino | Español |
| --- | --- |
| 的做法 | Preparación de / Cómo hacer |
| 预估烹饪难度 | Dificultad estimada |
| 必备原料和工具 | Ingredientes y herramientas esenciales |
| 计算 | Cantidades |
| 操作 | Preparación / Procedimiento |
| 附加内容 | Contenido adicional |

### Ejemplo 3: Términos culinarios comunes

| Chino | Español |
| --- | --- |
| 切碎 | picar |
| 切片 | cortar en rodajas |
| 切丝 | cortar en tiras |
| 翻炒 | saltear |
| 煎 | freír (poca aceite) |
| 炸 | freír (mucho aceite) |
| 蒸 | cocinar al vapor |
| 煮 | hervir/cocinar |
| 烤 | hornear/asar |
| 炖 | guisar/estofar |

## Flujo de trabajo recomendado

### Para contribuidores individuales

1. **Seleccionar receta** sin traducción al español
2. **Traducir manualmente** o usar el script
3. **Revisar calidad** comparando con ejemplos
4. **Crear PR** con el archivo `.es.md`

### Para traducción en lote

1. **Configurar entorno:**

   ```bash
   export GEMINI_API_KEY="tu-api-key"
   pip install google-generativeai
   ```

2. **Traducir lote:**

   ```bash
   # Ejemplo: traducir todas las recetas de desayuno
   python automation/translate_recipes.py --batch dishes/breakfast/ --limit 5
   ```

3. **Revisar manualmente** las traducciones generadas

4. **Corregir errores** si los hay

5. **Commit y PR:**

   ```bash
   git add dishes/**/*.es.md
   git commit -m "feat: add Spanish translations for breakfast recipes"
   git push origin feature/spanish-breakfast
   ```

## Validación de calidad

### Checklist antes de hacer commit

- [ ] Formato markdown intacto (títulos, listas, negritas)
- [ ] Nombre original entre paréntesis en título principal
- [ ] Terminología culinaria precisa
- [ ] Medidas sin convertir
- [ ] Advertencias de seguridad traducidas fielmente
- [ ] Enlaces e imágenes preservados
- [ ] Sin contenido añadido o removido
- [ ] Ortografía y gramática correctas

### Herramientas de validación

```bash
# Verificar formato markdown
markdownlint dishes/**/*.es.md

# Comparar estructura de archivos
diff -u dishes/aquatic/红烧鱼.md dishes/aquatic/红烧鱼.es.md
```

## Contribuir mejoras

Si encuentras:

- Errores en traducciones existentes
- Términos culinarios que se pueden mejorar
- Problemas con el script de traducción

Por favor abre un **Issue** o **Pull Request** en:
<https://github.com/iberi22/gastronomic-open-standard-GOS/issues>

## Recursos adicionales

- [CONTRIBUTING.es.md](../CONTRIBUTING.es.md) - Guía general de contribución
- [METODOLOGIA.md](../METODOLOGIA.md) - Metodología del proyecto
- [automation/translate_recipes.py](../automation/translate_recipes.py) - Script de traducción

---

**Última actualización:** Diciembre 2026 (sección de locales) · Diciembre 2025 (guía editorial)
**Contenido fuente:** español (es).
**Aliases de búsqueda:** `es`, `en`, `zh`; los otros 19 locales no tienen datos.
**Traducción on-device:** `es`, `en`, `zh`, `hi`, `fr` en Chrome 138+/Edge 148+ de escritorio.
**Rutas localizadas / hreflang:** ninguna.
