import type { Translate } from '@/i18n/use-translate'
import { BOT_CREATED_STATUS_LABEL } from '../../../../../shared/bot-created-kickoff'
import type { TowerStatus } from '../../../../../shared/tower/tower-status-contract'
import {
  TOWER_FLOOR_HEIGHT,
  TOWER_FLOOR_WIDTH,
  TOWER_GROUND_HEIGHT,
  TOWER_ROOF_HEIGHT
} from '../scene/tower-scene-contract'
import type {
  TowerActionFailure,
  TowerMemberView,
  TowerSessionView,
  TowerTaskState
} from '../tower-view-contract'

const DEFAULT_TOWER_ART_DIMENSIONS = {
  floorWidth: TOWER_FLOOR_WIDTH,
  floorHeight: TOWER_FLOOR_HEIGHT,
  roofHeight: TOWER_ROOF_HEIGHT,
  groundHeight: TOWER_GROUND_HEIGHT
} as const

export type IntegerPortraitMetrics = {
  /** Whole device pixels per art pixel, passed to PixelPeople.portraitUrl. */
  scale: number
  /** Exact CSS pixel side so CSS pixels * devicePixelRatio === artSide * scale. */
  cssSize: number
}

export type TowerViewportMetrics = {
  pixelScale: number
  cssScale: number
  cssWidth: number
  floorCssHeight: number
  roofCssHeight: number
  groundCssHeight: number
}

/** Runs an async action with a guaranteed finalizer outside React component/hook bodies. */
export async function runWithFinally<T>(
  work: () => Promise<T>,
  onFinally: () => void
): Promise<T> {
  try {
    return await work()
  } finally {
    onFinally()
  }
}

/** Picks the largest integer device-pixel scale fitting the actual stage inner width (min 1). */
export function computeTowerViewportMetrics(
  stageInnerWidth: number,
  dpr: number,
  pickPixelScale: (availableCssWidth: number, devicePixelRatio: number) => number,
  dimensions: {
    floorWidth: number
    floorHeight: number
    roofHeight: number
    groundHeight: number
  } = DEFAULT_TOWER_ART_DIMENSIONS
): TowerViewportMetrics {
  const safeDpr = Number.isFinite(dpr) && dpr > 0 ? dpr : 1
  const availableWidth = Number.isFinite(stageInnerWidth) ? Math.max(0, stageInnerWidth) : 0
  const pixelScale = Math.max(1, pickPixelScale(availableWidth, safeDpr))
  const cssScale = pixelScale / safeDpr
  return {
    pixelScale,
    cssScale,
    cssWidth: Math.round(dimensions.floorWidth * cssScale),
    floorCssHeight: Math.round(dimensions.floorHeight * cssScale),
    roofCssHeight: Math.round(dimensions.roofHeight * cssScale),
    groundCssHeight: Math.round(dimensions.groundHeight * cssScale)
  }
}

export function computeIntegerPortraitMetrics(
  artSide: number,
  targetCssSize: number,
  devicePixelRatio: number
): IntegerPortraitMetrics {
  const safeArt = Math.max(1, Math.floor(artSide))
  const safeDpr = Number.isFinite(devicePixelRatio) && devicePixelRatio > 0 ? devicePixelRatio : 1
  const targetDevicePx = Math.max(safeArt, Math.floor(targetCssSize * safeDpr))
  const scale = Math.max(1, Math.floor(targetDevicePx / safeArt))
  const cssSize = (safeArt * scale) / safeDpr
  return { scale, cssSize }
}

export type BarcodeBar = { x: number; width: number }

export const BARCODE_VIEWBOX_WIDTH = 180

/** Deterministic decorative barcode bars derived solely from employeeNo. */
export function generateBarcodeBars(employeeNo: string): readonly BarcodeBar[] {
  let hash = 2166136261
  for (let i = 0; i < employeeNo.length; i++) {
    hash ^= employeeNo.charCodeAt(i)
    hash = Math.imul(hash, 16777619) >>> 0
  }

  const bars: BarcodeBar[] = []
  let x = 2
  bars.push({ x, width: 2 })
  x += 4
  bars.push({ x, width: 1.5 })
  x += 3.5

  let state = hash || 0x9e3779b9
  let index = 0
  while (x < BARCODE_VIEWBOX_WIDTH - 12) {
    state ^= state << 13
    state ^= state >>> 17
    state ^= state << 5
    state = state >>> 0
    const ch = employeeNo.charCodeAt(index % Math.max(1, employeeNo.length)) || 48
    const mix = (state ^ (ch * 2654435761)) >>> 0
    const barW = mix % 5 === 0 ? 3 : mix % 3 === 0 ? 2 : 1.25
    const gapW = (mix >>> 4) % 4 === 0 ? 2.75 : (mix >>> 4) % 2 === 0 ? 1.75 : 1.25
    if (x + barW > BARCODE_VIEWBOX_WIDTH - 10) {
      break
    }
    bars.push({ x, width: barW })
    x += barW + gapW
    index += 1
  }

  bars.push({ x: BARCODE_VIEWBOX_WIDTH - 8, width: 1.5 })
  bars.push({ x: BARCODE_VIEWBOX_WIDTH - 4.5, width: 2.5 })
  return bars
}

export function towerStatusLabel(status: TowerStatus, t: Translate): string {
  switch (status) {
    case 'idle':
      return t('tower.status.idle', 'Idle')
    case 'running':
      return t('tower.status.running', 'Working')
    case 'thinking':
      return t('tower.status.thinking', 'Thinking')
    case 'waiting':
      return t('tower.status.waiting', 'Waiting')
    case 'needs-input':
      return t('tower.status.needsInput', 'Needs input')
    case 'reviewing':
      return t('tower.status.reviewing', 'Reviewing')
    case 'completed':
      return t('tower.status.completed', 'Completed')
    case 'failed':
      return t('tower.status.failed', 'Failed')
    case 'cancelled':
      return t('tower.status.cancelled', 'Cancelled')
    case 'offline':
      return t('tower.status.offline', 'Offline')
  }
}

export function towerTaskStateLabel(state: TowerTaskState, t: Translate): string {
  switch (state) {
    case 'running':
      return t('tower.status.running', 'Working')
    case 'needs-input':
      return t('tower.status.needsInput', 'Needs input')
    case 'waiting':
      return t('tower.status.waiting', 'Waiting')
    case 'completed':
      return t('tower.status.completed', 'Completed')
    case 'failed':
      return t('tower.status.failed', 'Failed')
    case 'cancelled':
      return t('tower.status.cancelled', 'Cancelled')
  }
}

export function formatTowerTaskTitle(title: string, t: Translate): string {
  return title === BOT_CREATED_STATUS_LABEL ? t('tower.details.gettingSetUp', 'Onboarding') : title
}

export function towerSessionOriginLabel(
  origin: TowerSessionView['origin'],
  t: Translate
): string | null {
  switch (origin) {
    case 'home':
      return null
    case 'group':
      return t('tower.session.originGroup', 'Group')
    case 'worker':
      return t('tower.session.originWorker', 'Worker')
  }
}

export function towerActionErrorMessage(
  reason: TowerActionFailure,
  message: string | null,
  t: Translate
): string {
  if (message) {
    return message
  }
  switch (reason) {
    case 'cancelled':
      return t('tower.errors.cancelled', 'Action cancelled.')
    case 'gone':
      return t('tower.errors.gone', 'This item is no longer available.')
    case 'seat-taken':
      return t('tower.errors.seatTaken', 'That desk was just taken. Choose another desk.')
    case 'unavailable':
      return t('tower.errors.unavailable', 'This action is unavailable right now.')
    case 'failed':
      return t('tower.errors.failed', 'Could not complete the request. Please try again.')
  }
}

export function formatFloorTitle(
  floor: number,
  kind: 'regular' | 'commander',
  t: Translate
): string {
  return kind === 'commander'
    ? t('tower.floor.commanderTitle', "{{floor}}F Commander's Office", { floor })
    : t('tower.floor.regularTitle', '{{floor}}F Team Office', { floor })
}

export function formatMemberRole(member: TowerMemberView, t: Translate): string | null {
  if (member.role) {
    return member.role
  }
  if (member.isCommander) {
    return t('tower.role.commander', 'Chief Orchestrator')
  }
  return null
}

export function formatMemberLocation(member: TowerMemberView, t: Translate): string {
  if (member.isCommander || member.seat === null) {
    return t('tower.location.commander', "{{floor}}F · Commander's Office", {
      floor: member.floor
    })
  }
  return t('tower.location.regularSeat', '{{floor}}F · Desk {{seat}}', {
    floor: member.floor,
    seat: member.seat + 1
  })
}

export function filterTowerMembers(
  members: readonly TowerMemberView[],
  query: string,
  t?: Translate
): readonly TowerMemberView[] {
  const term = query.trim().toLowerCase()
  if (!term) {
    return members
  }
  const commanderTitle = t
    ? t('tower.role.commander', 'Chief Orchestrator').toLowerCase()
    : 'chief orchestrator'
  return members.filter(
    (member) =>
      member.name.toLowerCase().includes(term) ||
      member.employeeNo.toLowerCase().includes(term) ||
      (member.role?.toLowerCase().includes(term) ?? false) ||
      (member.specialty?.toLowerCase().includes(term) ?? false) ||
      (member.model?.toLowerCase().includes(term) ?? false) ||
      (member.isCommander && commanderTitle.includes(term))
  )
}

export function duplicateMemberNameSet(members: readonly TowerMemberView[]): ReadonlySet<string> {
  const counts = new Map<string, number>()
  for (const member of members) {
    const key = member.name.trim().toLowerCase()
    counts.set(key, (counts.get(key) ?? 0) + 1)
  }
  const duplicates = new Set<string>()
  for (const [key, count] of counts) {
    if (count > 1) {
      duplicates.add(key)
    }
  }
  return duplicates
}

export function readDocumentTheme(): 'light' | 'dark' {
  if (typeof document === 'undefined') {
    return 'light'
  }
  return document.documentElement.classList.contains('dark') ? 'dark' : 'light'
}

export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}
