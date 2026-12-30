/**
 * Zero-dependency YAML frontmatter parser & serializer (drop-in replacement for gray-matter).
 * Supports nested objects, block arrays (0-indent and indented), arrays of objects,
 * inline flow arrays/objects, quoted/unquoted scalars, block scalars (| and >),
 * and `matter.stringify(content, data)`.
 */

function stripInlineComment(raw) {
  let inSingle = false
  let inDouble = false
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i]
    if (ch === "'" && !inDouble) {
      inSingle = !inSingle
    } else if (ch === '"' && !inSingle && raw[i - 1] !== '\\') {
      inDouble = !inDouble
    } else if (
      ch === '#' &&
      !inSingle &&
      !inDouble &&
      (i === 0 || /\s/.test(raw[i - 1]))
    ) {
      return raw.slice(0, i).trimEnd()
    }
  }
  return raw.trimEnd()
}

function splitTopLevel(inner, sep = ',') {
  const parts = []
  let current = ''
  let inSingle = false
  let inDouble = false
  let depth = 0
  for (let i = 0; i < inner.length; i++) {
    const ch = inner[i]
    if (ch === "'" && !inDouble) {
      inSingle = !inSingle
      current += ch
    } else if (ch === '"' && !inSingle && inner[i - 1] !== '\\') {
      inDouble = !inDouble
      current += ch
    } else if (!inSingle && !inDouble) {
      if (ch === '[' || ch === '{') {
        depth++
        current += ch
      } else if (ch === ']' || ch === '}') {
        depth = Math.max(0, depth - 1)
        current += ch
      } else if (ch === sep && depth === 0) {
        parts.push(current.trim())
        current = ''
      } else {
        current += ch
      }
    } else {
      current += ch
    }
  }
  if (current.trim().length > 0) parts.push(current.trim())
  return parts
}

function findKeyColon(line) {
  let inSingle = false
  let inDouble = false
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]
    if (ch === "'" && !inDouble) {
      inSingle = !inSingle
    } else if (ch === '"' && !inSingle && line[i - 1] !== '\\') {
      inDouble = !inDouble
    } else if (ch === ':' && !inSingle && !inDouble) {
      const next = line[i + 1]
      if (next === undefined || next === ' ' || next === '\t') {
        return i
      }
    }
  }
  return -1
}

function parseScalar(raw) {
  const s = stripInlineComment(raw).trim()
  if (s === '' || s === 'null' || s === '~') return null
  if (s === 'true') return true
  if (s === 'false') return false

  if (s.startsWith("'") && s.endsWith("'") && s.length >= 2) {
    return s.slice(1, -1).replace(/''/g, "'")
  }
  if (s.startsWith('"') && s.endsWith('"') && s.length >= 2) {
    try {
      return JSON.parse(s)
    } catch {
      return s.slice(1, -1)
    }
  }

  if (s.startsWith('[') && s.endsWith(']')) {
    const inner = s.slice(1, -1).trim()
    if (!inner) return []
    return splitTopLevel(inner, ',').map((part) => parseScalar(part))
  }

  if (s.startsWith('{') && s.endsWith('}')) {
    const inner = s.slice(1, -1).trim()
    if (!inner) return {}
    const obj = {}
    for (const part of splitTopLevel(inner, ',')) {
      const colon = findKeyColon(part)
      if (colon === -1) continue
      const k = unquoteKey(part.slice(0, colon).trim())
      const v = part.slice(colon + 1).trim()
      obj[k] = parseScalar(v)
    }
    return obj
  }

  if (/^-?(?:0|[1-9]\d*)(?:\.\d+)?$/.test(s)) {
    const num = Number(s)
    if (Number.isFinite(num)) return num
  }

  return s
}

function unquoteKey(raw) {
  if (
    (raw.startsWith("'") && raw.endsWith("'")) ||
    (raw.startsWith('"') && raw.endsWith('"'))
  ) {
    return raw.slice(1, -1)
  }
  return raw
}

function countIndent(line) {
  let i = 0
  while (i < line.length && line[i] === ' ') i++
  return i
}

function parseYamlBlock(lines, startIndex, minIndent) {
  let i = startIndex
  while (i < lines.length) {
    const trimmed = lines[i].trim()
    if (trimmed === '' || trimmed.startsWith('#')) {
      i++
      continue
    }
    break
  }
  if (i >= lines.length) return { value: {}, nextIndex: i }

  const firstIndent = countIndent(lines[i])
  const firstTrimmed = lines[i].trim()
  const isSequence =
    firstTrimmed === '-' ||
    firstTrimmed.startsWith('- ') ||
    firstTrimmed.startsWith('-\t')

  if (isSequence) {
    return parseSequence(lines, i, firstIndent)
  }
  return parseMapping(lines, i, Math.max(minIndent, firstIndent))
}

function parseSequence(lines, startIndex, seqIndent) {
  const arr = []
  let i = startIndex

  while (i < lines.length) {
    const rawLine = lines[i]
    const trimmed = rawLine.trim()
    if (trimmed === '' || trimmed.startsWith('#')) {
      i++
      continue
    }

    const indent = countIndent(rawLine)
    if (indent < seqIndent) break
    if (indent > seqIndent) break
    if (
      !(
        trimmed === '-' ||
        trimmed.startsWith('- ') ||
        trimmed.startsWith('-\t')
      )
    ) {
      break
    }

    const afterDash = trimmed.slice(1).trim()
    if (afterDash === '') {
      const nested = parseYamlBlock(lines, i + 1, seqIndent + 1)
      arr.push(nested.value)
      i = nested.nextIndex
      continue
    }

    const inlineColon = findKeyColon(afterDash)
    if (
      inlineColon !== -1 &&
      !afterDash.startsWith("'") &&
      !afterDash.startsWith('"') &&
      !afterDash.startsWith('[') &&
      !afterDash.startsWith('{')
    ) {
      const itemIndent = indent + 2
      const syntheticLines = [`${' '.repeat(itemIndent)}${afterDash}`]
      let j = i + 1
      while (j < lines.length) {
        const nextTrim = lines[j].trim()
        if (nextTrim === '' || nextTrim.startsWith('#')) {
          syntheticLines.push(lines[j])
          j++
          continue
        }
        const nextIndent = countIndent(lines[j])
        if (nextIndent < itemIndent) break
        syntheticLines.push(lines[j])
        j++
      }
      const parsedObj = parseMapping(syntheticLines, 0, itemIndent)
      arr.push(parsedObj.value)
      i = j
      continue
    }

    arr.push(parseScalar(afterDash))
    i++
  }

  return { value: arr, nextIndex: i }
}

function parseBlockScalar(lines, startIndex, parentIndent, style) {
  const collected = []
  let i = startIndex
  let blockIndent = -1

  while (i < lines.length) {
    const line = lines[i]
    if (line.trim() === '') {
      collected.push('')
      i++
      continue
    }
    const ind = countIndent(line)
    if (ind <= parentIndent) break
    if (blockIndent === -1) blockIndent = ind
    collected.push(line.slice(Math.min(blockIndent, ind)))
    i++
  }

  while (collected.length > 0 && collected[collected.length - 1] === '') {
    collected.pop()
  }

  const text = style.startsWith('>')
    ? collected.join(' ').replace(/\s+/g, ' ').trim()
    : collected.join('\n')

  return { value: text, nextIndex: i }
}

function parseMapping(lines, startIndex, mapIndent) {
  const obj = {}
  let i = startIndex

  while (i < lines.length) {
    const rawLine = lines[i]
    const trimmed = rawLine.trim()
    if (trimmed === '' || trimmed.startsWith('#')) {
      i++
      continue
    }

    const indent = countIndent(rawLine)
    if (indent < mapIndent) break
    if (indent > mapIndent) {
      i++
      continue
    }

    const colon = findKeyColon(trimmed)
    if (colon === -1) {
      i++
      continue
    }

    const key = unquoteKey(trimmed.slice(0, colon).trim())
    const rest = stripInlineComment(trimmed.slice(colon + 1)).trim()

    if (rest === '|' || rest === '|-' || rest === '>' || rest === '>-') {
      const scalar = parseBlockScalar(lines, i + 1, indent, rest)
      obj[key] = scalar.value
      i = scalar.nextIndex
      continue
    }

    if (rest === '') {
      let next = i + 1
      while (next < lines.length) {
        const nt = lines[next].trim()
        if (nt === '' || nt.startsWith('#')) {
          next++
          continue
        }
        break
      }

      if (next >= lines.length) {
        obj[key] = null
        i = next
        continue
      }

      const nextIndent = countIndent(lines[next])
      const nextTrim = lines[next].trim()
      const nextIsSeq =
        nextTrim === '-' ||
        nextTrim.startsWith('- ') ||
        nextTrim.startsWith('-\t')

      if (nextIsSeq && nextIndent >= indent) {
        const seq = parseSequence(lines, next, nextIndent)
        obj[key] = seq.value
        i = seq.nextIndex
      } else if (nextIndent > indent) {
        const nested = parseYamlBlock(lines, next, nextIndent)
        obj[key] = nested.value
        i = nested.nextIndex
      } else {
        obj[key] = null
        i = next
      }
      continue
    }

    obj[key] = parseScalar(rest)
    i++
  }

  return { value: obj, nextIndex: i }
}

/**
 * Parse a Markdown string with optional YAML frontmatter delimited by `---`.
 * Matches gray-matter's `{ data, content }` return contract.
 */
export function parseFrontmatter(input) {
  const raw = String(input ?? '').replace(/^\uFEFF/, '')
  const match = raw.match(/^---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/)
  if (!match) {
    return { data: {}, content: raw }
  }

  const yamlText = match[1]
  const content = raw.slice(match[0].length)
  const lines = yamlText.split(/\r?\n/)
  const { value } = parseYamlBlock(lines, 0, 0)
  const data =
    value && typeof value === 'object' && !Array.isArray(value) ? value : {}
  return { data, content }
}

function formatScalar(val) {
  if (val === null || val === undefined) return 'null'
  if (typeof val === 'boolean' || typeof val === 'number') return String(val)
  const s = String(val)
  if (s === '') return "''"
  if (
    /^(?:true|false|null|~|-?(?:0|[1-9]\d*)(?:\.\d+)?)$/i.test(s) ||
    /[:#[\]{}&*!|>'"%@`\n\r]/.test(s) ||
    /^\s|\s$/.test(s)
  ) {
    return `'${s.replace(/'/g, "''")}'`
  }
  return s
}

function serializeYaml(obj, indent = 0) {
  const pad = ' '.repeat(indent)
  const lines = []
  for (const [key, val] of Object.entries(obj)) {
    if (val === undefined) continue
    if (Array.isArray(val)) {
      if (val.length === 0) {
        lines.push(`${pad}${key}: []`)
      } else {
        lines.push(`${pad}${key}:`)
        for (const item of val) {
          if (item && typeof item === 'object' && !Array.isArray(item)) {
            const entries = Object.entries(item).filter(
              ([, v]) => v !== undefined,
            )
            if (entries.length === 0) {
              lines.push(`${pad}  - {}`)
            } else {
              const [firstK, firstV] = entries[0]
              lines.push(`${pad}  - ${firstK}: ${formatScalar(firstV)}`)
              for (const [k, v] of entries.slice(1)) {
                lines.push(`${pad}    ${k}: ${formatScalar(v)}`)
              }
            }
          } else {
            lines.push(`${pad}  - ${formatScalar(item)}`)
          }
        }
      }
    } else if (val && typeof val === 'object') {
      const nested = serializeYaml(val, indent + 2)
      if (!nested) {
        lines.push(`${pad}${key}: {}`)
      } else {
        lines.push(`${pad}${key}:`)
        lines.push(nested)
      }
    } else {
      lines.push(`${pad}${key}: ${formatScalar(val)}`)
    }
  }
  return lines.join('\n')
}

/**
 * Serialize `{ content, data }` back into a frontmatter Markdown document.
 * Matches gray-matter's `matter.stringify(content, data)` contract.
 */
export function stringifyFrontmatter(content, data = {}) {
  const body = String(content ?? '').replace(/^\r?\n/, '')
  const yaml = serializeYaml(data || {})
  if (!yaml) return body
  return `---\n${yaml}\n---\n${body}`
}

parseFrontmatter.stringify = stringifyFrontmatter

export default parseFrontmatter
