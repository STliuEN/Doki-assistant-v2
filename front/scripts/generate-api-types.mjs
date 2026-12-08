#!/usr/bin/env node
/**
 * Deterministic OpenAPI 3.x -> TypeScript generator (zero external dependencies).
 *
 * Usage:
 *   node scripts/generate-api-types.mjs          # write src/types/openapi.generated.ts
 *   node scripts/generate-api-types.mjs --check  # fail with exit 1 if out of sync
 */

import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const frontRoot = path.resolve(__dirname, '..')
const openapiPath = path.resolve(frontRoot, '../backend/openapi.json')
const outputPath = path.resolve(frontRoot, 'src/types/openapi.generated.ts')

const HTTP_METHODS = ['get', 'post', 'put', 'patch', 'delete', 'options', 'head']

function quoteKey(key) {
  return /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(key) ? key : JSON.stringify(key)
}

function refToType(ref) {
  const prefix = '#/components/schemas/'
  if (typeof ref === 'string' && ref.startsWith(prefix)) {
    const name = ref.slice(prefix.length)
    return `components['schemas'][${JSON.stringify(name)}]`
  }
  return 'unknown'
}

function schemaToTs(schema, indent = 0) {
  if (!schema || typeof schema !== 'object') return 'unknown'
  if (schema.$ref) return refToType(schema.$ref)

  if (Array.isArray(schema.enum)) {
    return schema.enum.map((v) => JSON.stringify(v)).join(' | ')
  }
  if (Object.prototype.hasOwnProperty.call(schema, 'const')) {
    return JSON.stringify(schema.const)
  }
  if (Array.isArray(schema.anyOf)) {
    const parts = schema.anyOf.map((s) => schemaToTs(s, indent))
    return [...new Set(parts)].join(' | ')
  }
  if (Array.isArray(schema.oneOf)) {
    const parts = schema.oneOf.map((s) => schemaToTs(s, indent))
    return [...new Set(parts)].join(' | ')
  }
  if (Array.isArray(schema.allOf)) {
    const parts = schema.allOf.map((s) => schemaToTs(s, indent))
    return parts.join(' & ')
  }

  const t = schema.type
  if (Array.isArray(t)) {
    return t.map((sub) => schemaToTs({ ...schema, type: sub }, indent)).join(' | ')
  }

  switch (t) {
    case 'null':
      return 'null'
    case 'boolean':
      return 'boolean'
    case 'integer':
    case 'number':
      return 'number'
    case 'string':
      return 'string'
    case 'array': {
      const itemType = schemaToTs(schema.items, indent)
      return itemType.includes(' | ') || itemType.includes(' & ')
        ? `(${itemType})[]`
        : `${itemType}[]`
    }
    case 'object':
    default: {
      const props = schema.properties
      const pad = ' '.repeat(indent + 2)
      const closePad = ' '.repeat(indent)
      if (props && typeof props === 'object' && Object.keys(props).length > 0) {
        const required = new Set(Array.isArray(schema.required) ? schema.required : [])
        const lines = Object.keys(props)
          .sort()
          .map((propName) => {
            const opt = required.has(propName) ? '' : '?'
            const propType = schemaToTs(props[propName], indent + 2)
            return `${pad}${quoteKey(propName)}${opt}: ${propType}`
          })
        if (schema.additionalProperties && typeof schema.additionalProperties === 'object') {
          lines.push(`${pad}[key: string]: ${schemaToTs(schema.additionalProperties, indent + 2)}`)
        }
        return `{\n${lines.join('\n')}\n${closePad}}`
      }
      if (schema.additionalProperties && typeof schema.additionalProperties === 'object') {
        return `Record<string, ${schemaToTs(schema.additionalProperties, indent)}>`
      }
      if (t === 'object' || schema.additionalProperties === true) {
        return 'Record<string, unknown>'
      }
      return 'unknown'
    }
  }
}

function renderOperation(op, indent) {
  const pad = ' '.repeat(indent + 2)
  const closePad = ' '.repeat(indent)
  const sections = []

  const params = Array.isArray(op.parameters) ? op.parameters : []
  const queryParams = params.filter((p) => p.in === 'query')
  const pathParams = params.filter((p) => p.in === 'path')
  if (queryParams.length > 0 || pathParams.length > 0) {
    const paramLines = []
    if (queryParams.length > 0) {
      const qLines = queryParams
        .slice()
        .sort((a, b) => a.name.localeCompare(b.name))
        .map((p) => {
          const opt = p.required ? '' : '?'
          return `${pad}    ${quoteKey(p.name)}${opt}: ${schemaToTs(p.schema, indent + 6)}`
        })
      paramLines.push(`${pad}  query: {\n${qLines.join('\n')}\n${pad}  }`)
    }
    if (pathParams.length > 0) {
      const pLines = pathParams
        .slice()
        .sort((a, b) => a.name.localeCompare(b.name))
        .map((p) => `${pad}    ${quoteKey(p.name)}: ${schemaToTs(p.schema, indent + 6)}`)
      paramLines.push(`${pad}  path: {\n${pLines.join('\n')}\n${pad}  }`)
    }
    sections.push(`${pad}parameters: {\n${paramLines.join('\n')}\n${pad}}`)
  }

  const reqContent = op.requestBody?.content
  if (reqContent && typeof reqContent === 'object') {
    const mediaLines = Object.keys(reqContent)
      .sort()
      .map((ct) => `${pad}  ${quoteKey(ct)}: ${schemaToTs(reqContent[ct]?.schema, indent + 4)}`)
    const opt = op.requestBody?.required ? '' : '?'
    sections.push(`${pad}requestBody${opt}: {\n${mediaLines.join('\n')}\n${pad}}`)
  }

  const responses = op.responses || {}
  const respLines = Object.keys(responses)
    .sort()
    .map((status) => {
      const content = responses[status]?.content
      if (!content || typeof content !== 'object' || Object.keys(content).length === 0) {
        return `${pad}  ${quoteKey(status)}: unknown`
      }
      const mediaLines = Object.keys(content)
        .sort()
        .map((ct) => `${pad}    ${quoteKey(ct)}: ${schemaToTs(content[ct]?.schema, indent + 6)}`)
      return `${pad}  ${quoteKey(status)}: {\n${mediaLines.join('\n')}\n${pad}  }`
    })
  sections.push(`${pad}responses: {\n${respLines.join('\n')}\n${pad}}`)

  return `{\n${sections.join('\n')}\n${closePad}}`
}

function generate(spec) {
  const lines = [
    '/*',
    ' * AUTO-GENERATED FILE — DO NOT EDIT MANUALLY.',
    ' * Source: backend/openapi.json',
    ' * Regenerate: npm --prefix front run generate:api-types',
    ' */',
    '',
    'export interface paths {',
  ]

  const specPaths = spec.paths || {}
  for (const routePath of Object.keys(specPaths).sort()) {
    const item = specPaths[routePath] || {}
    lines.push(`  ${quoteKey(routePath)}: {`)
    for (const method of HTTP_METHODS) {
      if (item[method]) {
        lines.push(`    ${method}: ${renderOperation(item[method], 4)}`)
      }
    }
    lines.push('  }')
  }
  lines.push('}')
  lines.push('')

  lines.push('export interface components {')
  lines.push('  schemas: {')
  const schemas = spec.components?.schemas || {}
  for (const name of Object.keys(schemas).sort()) {
    lines.push(`    ${quoteKey(name)}: ${schemaToTs(schemas[name], 4)}`)
  }
  lines.push('  }')
  lines.push('}')
  lines.push('')
  lines.push('export type ApiPath = keyof paths')
  lines.push('')

  return lines.join('\n')
}

const spec = JSON.parse(fs.readFileSync(openapiPath, 'utf8'))
const generated = generate(spec)
const checkMode = process.argv.includes('--check')

if (checkMode) {
  if (!fs.existsSync(outputPath)) {
    console.error(`Missing generated file: ${outputPath}. Run 'npm run generate:api-types'.`)
    process.exit(1)
  }
  const existing = fs.readFileSync(outputPath, 'utf8').replace(/\r\n/g, '\n')
  if (existing !== generated) {
    console.error('src/types/openapi.generated.ts is out of sync with backend/openapi.json. Run "npm --prefix front run generate:api-types".')
    process.exit(1)
  }
  console.log('OpenAPI TypeScript types are up to date.')
  process.exit(0)
}

fs.writeFileSync(outputPath, generated, 'utf8')
console.log(`Generated ${outputPath} (${Object.keys(spec.paths || {}).length} paths, ${Object.keys(spec.components?.schemas || {}).length} schemas).`)
