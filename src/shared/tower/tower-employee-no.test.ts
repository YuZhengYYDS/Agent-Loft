import { expect, it } from 'vitest'
import { formatTowerEmployeeNo } from './tower-employee-no'

it('pads to four digits and grows past them', () => {
  expect(formatTowerEmployeeNo(1)).toBe('AL-0001')
  expect(formatTowerEmployeeNo(9999)).toBe('AL-9999')
  expect(formatTowerEmployeeNo(12345)).toBe('AL-12345')
})
