import { describe, expect, it } from 'vitest'
import {
  LEGACY_IDEA_DIRECTIVE_MARKER,
  LEGACY_VISUAL_DIRECTIVE_MARKER
} from '../../legacy/orca-persisted-names'
import {
  isNativeChatVisualFileName,
  parseNativeChatVisualDirectiveLine,
  withLegacyNativeChatIdeasAsList
} from './native-chat-visual-directive'

describe('native chat visual file names', () => {
  it('accepts Unicode letters and marks but not full-width separators or format chars', () => {
    expect(isNativeChatVisualFileName('行程地图.html')).toBe(true)
    expect(isNativeChatVisualFileName('नक्शा.html')).toBe(true)
    expect(isNativeChatVisualFileName('行程\uff0f地图.html')).toBe(false)
    expect(isNativeChatVisualFileName('行程\u202e地图.html')).toBe(false)
  })
})

describe('directive markers saved by older builds', () => {
  it('reads visual lines under both names and idea lines as a list', () => {
    const visual = { file: 'chart.html', title: 'Usage' }
    expect(
      parseNativeChatVisualDirectiveLine('::agent-loft-visual{file="chart.html" title="Usage"}')
    ).toEqual(visual)
    expect(
      parseNativeChatVisualDirectiveLine(
        `${LEGACY_VISUAL_DIRECTIVE_MARKER}file="chart.html" title="Usage"}`
      )
    ).toEqual(visual)
    expect(
      withLegacyNativeChatIdeasAsList(`Try:\n${LEGACY_IDEA_DIRECTIVE_MARKER}text="Plan a trip"}`)
    ).toBe('Try:\n- Plan a trip')
  })
})
