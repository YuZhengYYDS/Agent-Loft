import { describe, expect, it } from 'vitest'
import {
  BARCODE_VIEWBOX_WIDTH,
  computeIntegerPortraitMetrics,
  generateBarcodeBars
} from './tower-presentation'

describe('computeIntegerPortraitMetrics', () => {
  it('always yields an exact whole device-pixel multiple with no fractional blur', () => {
    for (const artSide of [16, 24, 32, 48]) {
      for (const dpr of [1, 1.5, 2, 3]) {
        const { scale, cssSize } = computeIntegerPortraitMetrics(artSide, 160, dpr)
        expect(Number.isInteger(scale)).toBe(true)
        expect(scale).toBeGreaterThanOrEqual(1)
        expect(Math.round(cssSize * dpr)).toBe(artSide * scale)
        expect(cssSize).toBeLessThanOrEqual(160)
      }
    }
  })

  it('never scales below 1x even when target frame is smaller than artSide', () => {
    const { scale, cssSize } = computeIntegerPortraitMetrics(64, 32, 1)
    expect(scale).toBe(1)
    expect(cssSize).toBe(64)
  })
})

describe('generateBarcodeBars', () => {
  it('is deterministic for the same employeeNo and stays within the viewBox', () => {
    const first = generateBarcodeBars('AL-0001')
    const second = generateBarcodeBars('AL-0001')
    expect(first).toEqual(second)
    expect(first.length).toBeGreaterThan(20)
    for (const bar of first) {
      expect(bar.x).toBeGreaterThanOrEqual(0)
      expect(bar.x + bar.width).toBeLessThanOrEqual(BARCODE_VIEWBOX_WIDTH)
      expect(bar.width).toBeGreaterThan(0)
    }
  })

  it('produces distinct bar patterns for different employee numbers', () => {
    expect(generateBarcodeBars('AL-0001')).not.toEqual(generateBarcodeBars('AL-0002'))
    expect(generateBarcodeBars('AL-0002')).not.toEqual(generateBarcodeBars('AL-0042'))
  })
})
