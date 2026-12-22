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

export const ICON_BASES = partsData.iconBases as Readonly<Record<string, IndexedSprite>>
export const PORTRAIT_BASES = partsData.portraitBases as Readonly<Record<string, IndexedSprite>>
export const BUST_BASES = partsData.bustBases as Readonly<Record<string, IndexedSprite>>
export const SEATED_RIGHT_TORSOS = partsData.seatedRightTorsos as Readonly<
  Record<string, IndexedSprite>
>
export const SEATED_FRONT_TORSOS = partsData.seatedFrontTorsos as Readonly<
  Record<string, IndexedSprite>
>
export const SEATED_RIGHT_HEADS = partsData.seatedRightHeads as Readonly<
  Record<string, IndexedSprite>
>
export const SEATED_FRONT_HEADS = partsData.seatedFrontHeads as Readonly<
  Record<string, IndexedSprite>
>

export const HAIR_ICON = partsData.hair.icon as Readonly<Record<string, IndexedSprite>>
export const HAIR_PORTRAIT = partsData.hair.portrait as Readonly<Record<string, IndexedSprite>>
export const HAIR_BUST = partsData.hair.bust as Readonly<Record<string, IndexedSprite>>
export const HAIR_SEATED_RIGHT = partsData.hair.seatedRight as Readonly<
  Record<string, IndexedSprite>
>

export const SIDE_ARMS = partsData.sideArms as Readonly<Record<string, IndexedSprite>>
export const FRONT_ARMS = partsData.frontArms as Readonly<Record<string, IndexedSprite>>
export const POSES = partsData.poses as Readonly<
  Record<PixelPose, { readonly frames: readonly PoseFrameSpec[] }>
>
export const OUTFITS = outfitsData.outfits as Readonly<Record<string, OutfitSpec>>
export const BUBBLES = bubblesData.bubbles as Readonly<Record<string, readonly IndexedSprite[]>>
export const ROSTER = rosterData.roster as Readonly<Record<string, RosterEntry>>
export const ALL_DESIGNED_MASCOT_IDS = rosterData.allIds as readonly string[]

export const PORTRAIT_SIZES: Readonly<Record<PixelPortraitKind, number>> = {
  icon: partsData.sizes.icon,
  portrait: partsData.sizes.portrait,
  bust: partsData.sizes.bust
}

export const SEATED_SIDE_SIZE = partsData.sizes.seatedSide
export const SEATED_FRONT_SIZE = partsData.sizes.seatedFront
export const BUBBLE_SIZE = bubblesData.size
