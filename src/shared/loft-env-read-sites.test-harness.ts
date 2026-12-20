import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import ts from 'typescript-api'
import {
  agentLoftEnvName,
  jsEnvRead,
  posixEnvRead,
  powerShellEnvRead,
  publishedEnvName
} from './loft-env'
import {
  pathStatus,
  REVIEWED,
  BUNDLED,
  type ReadSite,
  type ReadStatus
} from './loft-env-read-review.test-harness'
import {
  isRenamed,
  NAME_ONLY,
  scanText,
  textReads,
  trackedFiles,
  UNKNOWN
} from './loft-env-read-text.test-harness'

export type { ReadSite, ReadStatus }
export { trackedFiles }

type Consts = Map<string, string | null>

function importedNames(sf: ts.SourceFile): Set<string> {
  const names = new Set<string>()
  for (const statement of sf.statements) {
    const bindings = ts.isImportDeclaration(statement)
      ? statement.importClause?.namedBindings
      : null
    if (bindings && ts.isNamedImports(bindings)) {
      for (const element of bindings.elements) {
        names.add(element.name.text)
      }
    }
  }
  return names
}

// String constants that hold a variable name, per file: its own and the exported ones it imports.
function constantNames(sources: ts.SourceFile[]): Map<ts.SourceFile, Consts> {
  const exported: Consts = new Map()
  const local = new Map<ts.SourceFile, Consts>()
  const visible = (sf: ts.SourceFile): Consts => {
    const own = local.get(sf) ?? new Map()
    const imports = importedNames(sf)
    const out: Consts = new Map([...exported].filter(([id]) => imports.has(id)))
    for (const [id, value] of own) {
      out.set(id, value)
    }
    return out
  }
  const valueOf = (node: ts.Expression, consts: Consts): string | null => {
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
      return NAME_ONLY.test(node.text) ? node.text : null
    }
    if (ts.isIdentifier(node)) {
      return consts.get(node.text) ?? null
    }
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && node.arguments[0]) {
      const value = valueOf(node.arguments[0], consts)
      const helper = HELPERS[node.expression.text]
      const result = value && helper ? helper(value) : null
      return result && /^[A-Z][A-Z0-9_]*$/.test(result) ? result : null
    }
    return null
  }
  for (let pass = 0; pass < 3; pass++) {
    for (const sf of sources) {
      const consts = visible(sf)
      const own: Consts = local.get(sf) ?? new Map()
      const visit = (node: ts.Node): void => {
        if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer) {
          const value = valueOf(node.initializer, consts)
          if (value) {
            own.set(node.name.text, value)
            const statement = node.parent.parent
            if (
              ts.isVariableStatement(statement) &&
              statement.modifiers?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword)
            ) {
              const prev = exported.get(node.name.text)
              exported.set(node.name.text, prev === undefined || prev === value ? value : null)
            }
          }
        }
        ts.forEachChild(node, visit)
      }
      visit(sf)
      local.set(sf, own)
    }
  }
  return new Map(sources.map((sf) => [sf, visible(sf)]))
}

function render(node: ts.Node, consts: Consts): string | null {
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
    return node.text
  }
  if (!ts.isTemplateExpression(node)) {
    return null
  }
  let text = node.head.text
  for (const span of node.templateSpans) {
    const expr = span.expression
    let value: string | null | undefined = null
    if (ts.isIdentifier(expr)) {
      value = consts.get(expr.text)
    } else if (ts.isCallExpression(expr) && ts.isIdentifier(expr.expression)) {
      const helper = HELPERS[expr.expression.text]
      const arg = expr.arguments[0]
      const name = !arg
        ? null
        : ts.isIdentifier(arg)
          ? consts.get(arg.text)
          : ts.isStringLiteral(arg) && NAME_ONLY.test(arg.text)
            ? arg.text
            : null
      const rest = expr.arguments.slice(1).map((a) => (ts.isStringLiteral(a) ? a.text : undefined))
      value = helper && name ? helper(name, ...rest) : null
    }
    text += (value ?? UNKNOWN) + span.literal.text
  }
  return text
}

function codeRead(node: ts.Node, consts: Consts): string | null {
  if (ts.isPropertyAccessExpression(node) && NAME_ONLY.test(node.name.text)) {
    return node.name.text
  }
  if (ts.isElementAccessExpression(node)) {
    const arg = node.argumentExpression
    if (ts.isStringLiteral(arg) && NAME_ONLY.test(arg.text)) {
      return arg.text
    }
    if (ts.isIdentifier(arg)) {
      return consts.get(arg.text) ?? null
    }
  }
  if (ts.isBindingElement(node) && ts.isObjectBindingPattern(node.parent)) {
    const key = node.propertyName ?? node.name
    if (ts.isIdentifier(key) && NAME_ONLY.test(key.text)) {
      return key.text
    }
    if (ts.isComputedPropertyName(key) && ts.isIdentifier(key.expression)) {
      return consts.get(key.expression.text) ?? null
    }
  }
  return null
}

function isWrite(node: ts.Node): boolean {
  const parent = node.parent
  return (
    ts.isDeleteExpression(parent) ||
    (ts.isBinaryExpression(parent) &&
      parent.left === node &&
      parent.operatorToken.kind >= ts.SyntaxKind.FirstAssignment &&
      parent.operatorToken.kind <= ts.SyntaxKind.LastAssignment)
  )
}

function lineOf(sf: ts.SourceFile, node: ts.Node): number {
  return sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1
}

function scanTs(file: string, sf: ts.SourceFile, consts: Consts, out: ReadSite[]): void {
  const visit = (node: ts.Node): void => {
    const rendered = render(node, consts)
    if (rendered !== null && !NAME_ONLY.test(rendered) && rendered.includes('ORCA_')) {
      textReads(file, { text: rendered, line: lineOf(sf, node) }, rendered, out)
    }
    if (ts.isTemplateExpression(node) && (/ORCA_|AGENT_LOFT_/.test(sf.text) || consts.size > 0)) {
      dynamicReads(file, sf, node, consts, out)
    }
    const name = codeRead(node, consts)
    if (name && isRenamed(name) && !isWrite(node)) {
      const expr = ts.isBindingElement(node) ? node.parent.parent : node.parent
      const fallback = [expr, expr.parent].some((n) =>
        n.getText(sf).includes(agentLoftEnvName(name))
      )
      out.push({
        file,
        line: lineOf(sf, node),
        name,
        form: 'process.env',
        status: fallback ? 'fallback' : (pathStatus(file) ?? 'adopted')
      })
    }
    ts.forEachChild(node, visit)
  }
  visit(sf)
}

// `$${name}`, `$env:${name}`, `{env:${name}}`: a variable named at run time. Each one is reviewed.
const DYNAMIC_BEFORE = /(?:\$\{?[#+!]?|\$env:|\{env:|[%!]|env\.|env\[['"])$/
const DYNAMIC_EXPR = /^[A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)*$/

function dynamicReads(
  file: string,
  sf: ts.SourceFile,
  node: ts.TemplateExpression,
  consts: Consts,
  out: ReadSite[]
): void {
  const literals = [node.head, ...node.templateSpans.map((span) => span.literal)]
  node.templateSpans.forEach((span, index) => {
    const expr = span.expression.getText(sf)
    if (
      !DYNAMIC_BEFORE.test(literals[index].text) ||
      /^\s*=[^=]/.test(literals[index + 1].text) ||
      !DYNAMIC_EXPR.test(expr) ||
      (ts.isIdentifier(span.expression) &&
        (consts.has(expr) ||
          new RegExp(`\\bconst ${expr}\\s*(?::[^=]+)?=\\s*['"\`]`).test(sf.text)))
    ) {
      return
    }
    const fixed = pathStatus(file)
    const review = REVIEWED[file] ?? REVIEWED[`${file}#${expr}`]
    out.push({
      file,
      line: lineOf(sf, span.expression),
      name: `\${${expr}}`,
      form: 'dynamic',
      status: fixed ?? review?.status ?? 'missing',
      ...(review && !fixed ? { why: review.why } : {})
    })
  })
}

// Helpers that write a variable's name or a read of it into generated text, run on the real name.
const HELPERS: Partial<Record<string, (name: string, ...rest: (string | undefined)[]) => string>> =
  {
    agentLoftEnvName,
    publishedEnvName: (name) => publishedEnvName(name),
    posixEnvRead: (name, last) => posixEnvRead(name, last),
    powerShellEnvRead,
    jsEnvRead
  }

const TS_FILE = /\.(ts|tsx|mts|cts|js|mjs|cjs)$/

export function scanLoftEnvReadSites(root: string, files = trackedFiles(root)): ReadSite[] {
  const entries: [string, string][] = []
  for (const file of files) {
    if (BUNDLED.test(file) || /(^|\/)node_modules\//.test(file)) {
      continue
    }
    try {
      entries.push([file, readFileSync(join(root, file), 'utf8')])
    } catch {
      // Deleted in the working tree.
    }
  }
  if (entries.length === 0) {
    throw new Error(`no files to scan under ${root} (git ls-files returned nothing)`)
  }
  return scanSources(entries)
}

export function scanSources(entries: readonly [file: string, text: string][]): ReadSite[] {
  const scripts: [string, string][] = []
  const others: [string, string][] = []
  for (const [file, text] of entries) {
    if (TS_FILE.test(file)) {
      scripts.push([file, text])
    } else if (text.includes('ORCA_')) {
      others.push([file, text])
    }
  }
  const parse = ([file, text]: [string, string]): ts.SourceFile =>
    ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true)
  const direct = scripts.filter(([, text]) => text.includes('ORCA_')).map(parse)
  const byFile = constantNames(direct)
  const ids = new Set([...byFile.values()].flatMap((consts) => [...consts.keys()]))
  const usesConst = new RegExp(`\\b(?:${[...ids].join('|')})\\b`)
  const indirect = scripts
    .filter(([, text]) => !text.includes('ORCA_') && ids.size > 0 && usesConst.test(text))
    .map(parse)
  const withImports = constantNames([...direct, ...indirect])
  const out: ReadSite[] = []
  for (const sf of [...direct, ...indirect]) {
    scanTs(sf.fileName, sf, withImports.get(sf)!, out)
  }
  for (const [file, text] of others) {
    scanText(file, text, out)
  }
  return out
}
