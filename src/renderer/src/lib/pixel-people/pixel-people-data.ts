// Static typed accessors for bundled synchronous Living Pixel Tower character, outfit, and bubble JSONs.
import bubblesData from '../../assets/pixel-tower/bubbles.json'
import paletteData from '../../assets/pixel-tower/palette.json'
import outfitsData from '../../assets/pixel-tower/people-outfits.json'
import partsData from '../../assets/pixel-tower/people-parts.json'
import rosterData from '../../assets/pixel-tower/people-roster.json'
import type { PixelPortraitKind, PixelPose } from './pixel-people-contract'
import type { IndexedSprite } from './pixel-sprite-decode'

export type RosterEntry = {
  readonly hairStyle: string
  readonly torsoStyle: string
  readonly legacy: boolean
  readonly designed: boolean
  readonly colors: Readonly<Record<string, string>>
}

export type PoseFrameSpec = {
  readonly sideDx: number
  readonly sideDy: number
  readonly frontDx: number
  readonly frontDy: number
  readonly expr: string
  readonly sideArm: string
  readonly frontArm: string
}

export type OutfitSpec = {
  readonly crownClipY: Readonly<{
    icon: number
    portrait: number
    bust: number
    seatedRight: number
  }>
  readonly iconTorso: IndexedSprite
  readonly iconHead: IndexedSprite
  readonly portraitTorso: IndexedSprite
  readonly portraitHead: IndexedSprite
  readonly bustTorso: IndexedSprite
  readonly bustHead: IndexedSprite
  readonly seatedRightTorso: IndexedSprite
  readonly seatedRightHead: IndexedSprite
  readonly seatedFrontTorso: IndexedSprite
}

export const ART_VERSION = partsData.artVersion
export const PALETTE: Readonly<Record<string, string>> = paletteData.palette
export const OUTLINE_HEX = PALETTE.O ?? '#2E202B'

export const ICON_BASES: Readonly<Record<string, IndexedSprite>> = partsData.iconBases
export const PORTRAIT_BASES: Readonly<Record<string, IndexedSprite>> = partsData.portraitBases
export const BUST_BASES: Readonly<Record<string, IndexedSprite>> = partsData.bustBases
export const SEATED_RIGHT_TORSOS: Readonly<Record<string, IndexedSprite>> =
  partsData.seatedRightTorsos
export const SEATED_FRONT_TORSOS: Readonly<Record<string, IndexedSprite>> =
  partsData.seatedFrontTorsos
export const SEATED_RIGHT_HEADS: Readonly<Record<string, IndexedSprite>> =
  partsData.seatedRightHeads
export const SEATED_FRONT_HEADS: Readonly<Record<string, IndexedSprite>> =
  partsData.seatedFrontHeads

export const HAIR_ICON: Readonly<Record<string, IndexedSprite>> = partsData.hair.icon
export const HAIR_PORTRAIT: Readonly<Record<string, IndexedSprite>> = partsData.hair.portrait
export const HAIR_BUST: Readonly<Record<string, IndexedSprite>> = partsData.hair.bust
export const HAIR_SEATED_RIGHT: Readonly<Record<string, IndexedSprite>> = partsData.hair.seatedRight

type JsonIndexedSprite = {
  readonly w: number
  readonly h: number
  readonly legend: Readonly<Record<string, string | undefined>>
  readonly rows: readonly string[]
}

function normalizeSprite(raw: JsonIndexedSprite): IndexedSprite {
  const legend: Record<string, string> = {}
  for (const [key, value] of Object.entries(raw.legend)) {
    if (value !== undefined) {
      legend[key] = value
    }
  }
  return { w: raw.w, h: raw.h, legend, rows: raw.rows }
}

const RAW_BUBBLES: Readonly<Record<string, readonly JsonIndexedSprite[]>> = bubblesData.bubbles

export const SIDE_ARMS: Readonly<Record<string, IndexedSprite>> = partsData.sideArms
export const FRONT_ARMS: Readonly<Record<string, IndexedSprite>> = partsData.frontArms
export const POSES: Readonly<Record<PixelPose, { readonly frames: readonly PoseFrameSpec[] }>> =
  partsData.poses
export const OUTFITS: Readonly<Record<string, OutfitSpec>> = outfitsData.outfits
export const BUBBLES: Readonly<Record<string, readonly IndexedSprite[]>> = Object.fromEntries(
  Object.entries(RAW_BUBBLES).map(([name, frames]) => [name, frames.map(normalizeSprite)])
)
export const ROSTER: Readonly<Record<string, RosterEntry>> = rosterData.roster
export const ALL_DESIGNED_MASCOT_IDS: readonly string[] = rosterData.allIds

export const PORTRAIT_SIZES: Readonly<Record<PixelPortraitKind, number>> = {
  icon: partsData.sizes.icon,
  portrait: partsData.sizes.portrait,
  bust: partsData.sizes.bust
}

export const SEATED_SIDE_SIZE = partsData.sizes.seatedSide
export const SEATED_FRONT_SIZE = partsData.sizes.seatedFront
export const BUBBLE_SIZE = bubblesData.size
