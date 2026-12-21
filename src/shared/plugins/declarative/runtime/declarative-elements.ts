/** JSX element factory for the guest `agent-loft` module. Elements are plain data until rendered. */

export const LOFT_ELEMENT = Symbol.for('loft.declarative.element')
export const Fragment = Symbol.for('loft.declarative.fragment')

export type LoftProps = Record<string, unknown>
/** Loosely typed on purpose: author-facing prop types live in the published `agent-loft` typings. */
export type LoftComponent = (props: LoftProps) => unknown
export type LoftElementType = string | typeof Fragment | LoftComponent

export type LoftElement = {
  readonly $$typeof: typeof LOFT_ELEMENT
  readonly type: LoftElementType
  readonly props: LoftProps
  readonly key: string | undefined
}

export function isLoftElement(value: unknown): value is LoftElement {
  return (
    typeof value === 'object' &&
    value !== null &&
    '$$typeof' in value &&
    value.$$typeof === LOFT_ELEMENT
  )
}

function createElement(type: LoftElementType, props: LoftProps, key: unknown): LoftElement {
  return Object.freeze({
    $$typeof: LOFT_ELEMENT,
    type,
    props,
    key: key === undefined || key === null ? undefined : String(key)
  })
}

/** Automatic runtime (`jsx`/`jsxs`/`jsxDEV`): children arrive inside `props`. */
export function jsx(type: LoftElementType, props: LoftProps | null, key?: unknown): LoftElement {
  const { key: propKey, ...rest } = props ?? {}
  return createElement(type, rest, key ?? propKey)
}

/** Classic runtime (`h`, `jsxFactory`): children arrive as trailing arguments. */
export function h(
  type: LoftElementType,
  props: LoftProps | null,
  ...children: unknown[]
): LoftElement {
  const { key, ...rest } = props ?? {}
  if (children.length > 0) {
    rest.children = children.length === 1 ? children[0] : children
  }
  return createElement(type, rest, key)
}
