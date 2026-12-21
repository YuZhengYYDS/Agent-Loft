// Fixture snippets and expected C4b transforms for orca-to-loft.test.mjs.

export const C4B_ALLOWLIST_KEYS = [
  'orcaY',
  'orca-key',
  'orcaQuoted',
  'orcaComputed',
  'orcaCompTpl',
  'orcaMethod',
  'orca-method',
  'orcaGetter',
  'orca-setter',
  'orcaShorthand',
  'orcaProfileAuthStatus',
  'orcaTpl',
  'orca-ro',
  'orcaIfaceMethod',
  'orca-record-key',
  'orcaProp',
  'orca-class-key',
  'orcaClassGetter',
  'orca-class-setter',
  'orcaClassMethod',
  'orcaCtorProp',
  'orcaKey',
  // Safety guards: even if listed, persisted / env / plugin-sdk / keep must NOT be renamed
  'trustedOrcaHooks',
  'ORCA_USER_DATA_PATH',
  'orca',
  'TrustedOrcaApplication'
]

export const C4B_SCRIPT_PAIRS = [
  ["import { orcaY } from './x'", null],
  ["import def, { orcaShorthand } from './y'", null],
  ['export { orcaY }', null],
  ['// Comment prose: orcaY and x.orcaY and { orcaY: 1 }', null],
  ['const orcaY = 1', null],
  ['const orcaShorthand = 2', null],
  ['const standalone = "orcaY"', null],
  ["window.dispatchEvent(new Event('orcaY'))", null],
  ["const arr = ['orcaY']", null],
  ['const obj = {', null],
  ["  orcaY: 'orcaY',", "  loftY: 'orcaY',"],
  ['  orcaOther: orcaY,', null],
  ['  orcaYExtra: 1,', null],
  ["  'orca-key': 'orca-key',", "  'loft-key': 'orca-key',"],
  ["  'orca-other': 1,", null],
  ['  "orcaQuoted": 2,', '  "loftQuoted": 2,'],
  ["  ['orcaComputed']: 3,", "  ['loftComputed']: 3,"],
  ["  ['orca-key' as string]: 3,", "  ['loft-key' as string]: 3,"],
  ['  [`orcaCompTpl`]: 4,', '  [`loftCompTpl`]: 4,'],
  ['  orcaMethod() {},', '  loftMethod() {},'],
  ["  'orca-method'() {},", "  'loft-method'() {},"],
  ['  get orcaGetter() { return orcaY },', '  get loftGetter() { return orcaY },'],
  ["  set 'orca-setter'(_v) {},", "  set 'loft-setter'(_v) {},"],
  ['  orcaShorthand,', '  loftShorthand: orcaShorthand,'],
  ['  orcaProfileAuthStatus: "ok"', '  loftProfileAuthStatus: "ok"'],
  ['}', null],
  [
    "const a = x.orcaY + x?.orcaY + x['orcaY'] + x?.['orca-key'] + x[`orcaTpl`] + x.orcaOther + x.orcaProfileAuthStatus",
    "const a = x.loftY + x?.loftY + x['loftY'] + x?.['loft-key'] + x[`loftTpl`] + x.orcaOther + x.loftProfileAuthStatus"
  ],
  ['interface Foo {', null],
  ['  orcaY: string', '  loftY: string'],
  ['  orcaOther: string', null],
  ["  'orca-key'?: number", "  'loft-key'?: number"],
  ["  readonly 'orca-ro': boolean", "  readonly 'loft-ro': boolean"],
  ['  orcaIfaceMethod(): void', '  loftIfaceMethod(): void'],
  ['}', null],
  ['export type Multi = {', null],
  ['  keepFirst: string', null],
  ['  orcaY: number', '  loftY: number'],
  ['}', null],
  [
    "type Bar = { orcaY: string; 'orca-key': number }",
    "type Bar = { loftY: string; 'loft-key': number }"
  ],
  ["type Rec = Record<'orca-record-key', string>", "type Rec = Record<'loft-record-key', string>"],
  [
    "type Picked = Pick<Foo, 'orcaY' | 'orcaOther'>",
    "type Picked = Pick<Foo, 'loftY' | 'orcaOther'>"
  ],
  [
    "type PickedCoupled = Pick<AppState, 'orcaProfileAuthStatus'>",
    "type PickedCoupled = Pick<AppState, 'loftProfileAuthStatus'>"
  ],
  ["type Omitted = Omit<Foo, 'orcaY'>", "type Omitted = Omit<Foo, 'loftY'>"],
  ["type Indexed = Foo['orcaY']", "type Indexed = Foo['loftY']"],
  ['class Service {', null],
  ['  orcaProp = 1', '  loftProp = 1'],
  ['  orcaOtherProp = 2', null],
  ["  'orca-class-key' = 3", "  'loft-class-key' = 3"],
  ['  get orcaClassGetter() { return 1 }', '  get loftClassGetter() { return 1 }'],
  ["  set 'orca-class-setter'(_v: number) {}", "  set 'loft-class-setter'(_v: number) {}"],
  ['  orcaClassMethod() {}', '  loftClassMethod() {}'],
  [
    '  constructor(public orcaCtorProp: string) {}',
    '  constructor(public loftCtorProp: string) {}'
  ],
  ['}', null],
  [
    "const s = z.object({ orcaY: z.string(), 'orca-key': z.number(), orcaOther: z.boolean() })",
    "const s = z.object({ loftY: z.string(), 'loft-key': z.number(), orcaOther: z.boolean() })"
  ],
  [
    'const z2 = [z.strictObject({ orcaY: z.string() }), s.extend({ orcaY: z.boolean() }), s.pick({ orcaY: true }), s.omit({ orcaY: true })]',
    'const z2 = [z.strictObject({ loftY: z.string() }), s.extend({ loftY: z.boolean() }), s.pick({ loftY: true }), s.omit({ loftY: true })]'
  ],
  ['const { orcaY } = obj', 'const { loftY: orcaY } = obj'],
  ['const { orcaY = 10 } = obj', 'const { loftY: orcaY = 10 } = obj'],
  [
    "const { orcaY: alias, 'orca-key': k, other: orcaY } = obj",
    "const { loftY: alias, 'loft-key': k, other: orcaY } = obj"
  ],
  [
    "function take({ orcaY, 'orca-key': pk }: Bar) { return [orcaY, pk] }",
    "function take({ loftY: orcaY, 'loft-key': pk }: Bar) { return [orcaY, pk] }"
  ],
  [
    'function withInlineType(deps: {\n  first: string\n  orcaY: (id: string) => boolean\n}) { return deps.orcaY }',
    'function withInlineType(deps: {\n  first: string\n  loftY: (id: string) => boolean\n}) { return deps.loftY }'
  ],
  [
    'const ternaryObj = cond ? { a: 1 } : { orcaY }',
    'const ternaryObj = cond ? { a: 1 } : { loftY: orcaY }'
  ],
  [
    'const el = <Comp prop={orcaY} read={x.orcaY} nested={{ orcaY }} />',
    'const el = <Comp prop={orcaY} read={x.loftY} nested={{ loftY: orcaY }} />'
  ],
  ['const persisted = settings.trustedOrcaHooks', null],
  ['const envVal = process.env.ORCA_USER_DATA_PATH', null],
  ['const sdkVal = window.orca', null],
  ['const keepVal = obj.TrustedOrcaApplication', null]
]

export const C4B_JSON =
  '{\n  "orcaKey": "orcaKey",\n  "orcaOther": "orcaKey",\n  "orca-nested": {\n    "orcaKey": 1\n  }\n}'

export const C4B_EXPECTED_JSON =
  '{\n  "loftKey": "orcaKey",\n  "orcaOther": "orcaKey",\n  "orca-nested": {\n    "loftKey": 1\n  }\n}'

export const C4B_DOC =
  'Orca prose mentioning orcaY.\n\nInline `x.orcaY` and `{ orcaY: 1 }`.\n\n```ts\nconst v = { orcaY: 1, orcaShorthand }\n```\n\n```json\n{ "orcaKey": "v" }\n```'
