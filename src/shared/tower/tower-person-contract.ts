import type { BotMascotId } from '../bot-avatar'

// Characters a member without its own pixel avatar is drawn as, picked by hashing its member id.
// Frozen: adding characters to the library never changes this list, so nobody changes face.
export const TOWER_STAND_IN_MASCOT_IDS: readonly BotMascotId[] = [
  'A1',
  'B1',
  'D1',
  'E1',
  'F1',
  'G1',
  'H1',
  'H2',
  'I1',
  'J1',
  'K2',
  'L2',
  'M1',
  'N1',
  'O1',
  'P3',
  'Q1',
  'R3',
  'T1'
]
