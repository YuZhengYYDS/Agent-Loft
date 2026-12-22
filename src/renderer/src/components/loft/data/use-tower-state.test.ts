import { describe, expect, it } from 'vitest'
import { emptyTowerState } from '../../../../../shared/tower/tower-state-reducer'
import { newerTowerState } from './use-tower-state'

const at = (revision: number): ReturnType<typeof emptyTowerState> => ({
  ...emptyTowerState(),
  revision
})

describe('newerTowerState', () => {
  it('never goes back to a lower revision, whichever arrives first', () => {
    const eight = at(8)
    expect(newerTowerState(eight, at(5)).revision).toBe(8)
    expect(newerTowerState(newerTowerState(null, eight), at(7)).revision).toBe(8)
    expect(newerTowerState(at(5), eight).revision).toBe(8)
    expect(newerTowerState(null, at(5)).revision).toBe(5)
  })

  it('keeps the state in hand on the same revision', () => {
    const held = at(8)
    expect(newerTowerState(held, at(8))).toBe(held)
  })
})
