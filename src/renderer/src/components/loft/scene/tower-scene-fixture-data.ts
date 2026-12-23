// Deterministic fixture presets for Living Pixel Tower visual verification sheets.
import type { CommanderFloorScene, RegularFloorScene } from './tower-scene-contract'

export const REFERENCE_COMMANDER: CommanderFloorScene = {
  kind: 'commander',
  floor: 2,
  commander: {
    memberId: 'sample-commander',
    person: { mascotId: 'R3', outfit: null },
    status: 'running',
    selected: false
  },
  board: { working: 3, needsInput: 1, failed: 0, completed: 1 }
}

export const COMMANDER_5F: CommanderFloorScene = {
  ...REFERENCE_COMMANDER,
  floor: 5
}

export function makeReferenceRegular(selectedIndex: number | null): RegularFloorScene {
  return {
    kind: 'regular',
    floor: 1,
    seats: [
      {
        memberId: 'sample-r01',
        person: { mascotId: 'L2', outfit: null },
        status: 'running',
        selected: selectedIndex === 0
      },
      null,
      {
        memberId: 'sample-r02',
        person: { mascotId: 'D1', outfit: null },
        status: 'running',
        selected: selectedIndex === 2
      },
      {
        memberId: 'sample-r03',
        person: { mascotId: 'N1', outfit: null },
        status: 'running',
        selected: selectedIndex === 3
      },
      {
        memberId: 'sample-r04',
        person: { mascotId: 'E1', outfit: null },
        status: 'needs-input',
        selected: selectedIndex === 4
      }
    ]
  }
}

export const MULTI_STATUS_COMMANDER: CommanderFloorScene = {
  kind: 'commander',
  floor: 2,
  commander: {
    memberId: 'sample-commander-m2',
    person: { mascotId: 'V1', outfit: 'detective' },
    status: 'completed',
    selected: false
  },
  board: { working: 2, needsInput: 1, failed: 1, completed: 2 }
}

export const MULTI_STATUS_REGULAR: RegularFloorScene = {
  kind: 'regular',
  floor: 1,
  seats: [
    {
      memberId: 'm2-s0',
      person: { mascotId: 'F1', outfit: 'scientist' },
      status: 'thinking',
      selected: false
    },
    {
      memberId: 'm2-s1',
      person: { mascotId: 'H2', outfit: 'hard-hat' },
      status: 'waiting',
      selected: false
    },
    {
      memberId: 'm2-s2',
      person: { mascotId: 'I1', outfit: 'party' },
      status: 'reviewing',
      selected: false
    },
    {
      memberId: 'm2-s3',
      person: { mascotId: 'Y1', outfit: 'artist' },
      status: 'failed',
      selected: true
    },
    {
      memberId: 'm2-s4',
      person: { mascotId: 'U1', outfit: 'security' },
      status: 'offline',
      selected: false
    }
  ]
}

export function makeVariantFloor(floor: number): RegularFloorScene {
  const presets: readonly RegularFloorScene['seats'][] = [
    [
      {
        memberId: 'v1-a',
        person: { mascotId: 'L2', outfit: null },
        status: 'running',
        selected: false
      },
      null,
      {
        memberId: 'v1-b',
        person: { mascotId: 'D1', outfit: null },
        status: 'running',
        selected: false
      },
      {
        memberId: 'v1-c',
        person: { mascotId: 'N1', outfit: null },
        status: 'completed',
        selected: false
      },
      {
        memberId: 'v1-d',
        person: { mascotId: 'E1', outfit: null },
        status: 'needs-input',
        selected: false
      }
    ],
    [
      {
        memberId: 'v2-a',
        person: { mascotId: 'A1', outfit: 'tie' },
        status: 'thinking',
        selected: false
      },
      {
        memberId: 'v2-b',
        person: { mascotId: 'B1', outfit: null },
        status: 'running',
        selected: false
      },
      {
        memberId: 'v2-c',
        person: { mascotId: 'F1', outfit: 'scientist' },
        status: 'reviewing',
        selected: false
      },
      {
        memberId: 'v2-d',
        person: { mascotId: 'J1', outfit: null },
        status: 'waiting',
        selected: false
      },
      null
    ],
    [
      {
        memberId: 'v3-a',
        person: { mascotId: 'H2', outfit: 'hard-hat' },
        status: 'running',
        selected: false
      },
      {
        memberId: 'v3-b',
        person: { mascotId: 'I1', outfit: 'party' },
        status: 'completed',
        selected: false
      },
      {
        memberId: 'v3-c',
        person: { mascotId: 'P3', outfit: 'artist' },
        status: 'thinking',
        selected: false
      },
      null,
      {
        memberId: 'v3-d',
        person: { mascotId: 'T1', outfit: null },
        status: 'idle',
        selected: false
      }
    ],
    [
      {
        memberId: 'v4-a',
        person: { mascotId: 'U1', outfit: null },
        status: 'running',
        selected: false
      },
      {
        memberId: 'v4-b',
        person: { mascotId: 'Y1', outfit: 'reviewer' },
        status: 'reviewing',
        selected: false
      },
      {
        memberId: 'v4-c',
        person: { mascotId: 'X1', outfit: 'security' },
        status: 'running',
        selected: false
      },
      {
        memberId: 'v4-d',
        person: { mascotId: 'B2', outfit: null },
        status: 'failed',
        selected: false
      },
      {
        memberId: 'v4-e',
        person: { mascotId: 'E2', outfit: 'night-shift' },
        status: 'offline',
        selected: false
      }
    ]
  ]
  return { kind: 'regular', floor, seats: presets[(floor - 1) % presets.length] }
}

export const HELP_CUE_COMMANDER: CommanderFloorScene = {
  kind: 'commander',
  floor: 2,
  commander: {
    memberId: 'help-cmd',
    person: { mascotId: 'R3', outfit: null },
    status: 'needs-input',
    selected: false
  },
  board: { working: 2, needsInput: 2, failed: 0, completed: 1 }
}

export const HELP_CUE_REGULAR: RegularFloorScene = {
  kind: 'regular',
  floor: 1,
  seats: [
    {
      memberId: 'help-s0',
      person: { mascotId: 'L2', outfit: null },
      status: 'running',
      selected: false
    },
    {
      memberId: 'help-s1',
      person: { mascotId: 'D1', outfit: null },
      status: 'needs-input',
      selected: false
    },
    {
      memberId: 'help-s2',
      person: { mascotId: 'F1', outfit: 'scientist' },
      status: 'needs-input',
      selected: false
    },
    {
      memberId: 'help-s3',
      person: { mascotId: 'N1', outfit: null },
      status: 'running',
      selected: false
    },
    {
      memberId: 'help-s4',
      person: { mascotId: 'E1', outfit: null },
      status: 'needs-input',
      selected: false
    }
  ]
}
