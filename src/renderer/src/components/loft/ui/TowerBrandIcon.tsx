import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Eye,
  HelpCircle,
  Sparkles,
  Square,
  WifiOff
} from 'lucide-react'
import { cn } from '@/lib/class-names'
import type { TowerStatus } from '../../../../../shared/tower/tower-status-contract'

/** Crisp 16-bit pixel tower mark for the topbar, matching the brand silhouette. */
export function TowerBrandIcon({ className }: { className?: string }): React.JSX.Element {
  return (
    <svg
      viewBox="0 0 16 16"
      width={28}
      height={28}
      aria-hidden="true"
      className={cn('shrink-0 tower-pixelated', className)}
      shapeRendering="crispEdges"
    >
      {/* Building outer outline */}
      <rect x="4" y="1" width="8" height="2" fill="var(--tower-mark-outline)" />
      <rect x="3" y="3" width="10" height="4" fill="var(--tower-mark-outline)" />
      <rect x="1" y="7" width="14" height="8" fill="var(--tower-mark-outline)" />
      {/* Purple tower facade */}
      <rect x="5" y="2" width="6" height="12" fill="var(--tower-mark-facade)" />
      <rect x="4" y="4" width="8" height="10" fill="var(--tower-mark-facade)" />
      <rect x="2" y="8" width="12" height="6" fill="var(--tower-mark-base)" />
      {/* Highlight edge */}
      <rect x="5" y="2" width="1" height="12" fill="var(--tower-mark-hi)" />
      <rect x="2" y="8" width="1" height="6" fill="var(--tower-mark-hi)" />
      {/* Lit warm windows */}
      <rect x="6" y="4" width="1" height="1" fill="var(--tower-mark-win-warm)" />
      <rect x="9" y="4" width="1" height="1" fill="var(--tower-mark-win-warm)" />
      <rect x="6" y="6" width="1" height="1" fill="var(--tower-mark-win-cool)" />
      <rect x="9" y="6" width="1" height="1" fill="var(--tower-mark-win-warm)" />
      <rect x="3" y="9" width="1" height="1" fill="var(--tower-mark-win-warm)" />
      <rect x="6" y="9" width="1" height="1" fill="var(--tower-mark-win-cool)" />
      <rect x="9" y="9" width="1" height="1" fill="var(--tower-mark-win-warm)" />
      <rect x="12" y="9" width="1" height="1" fill="var(--tower-mark-win-warm)" />
      <rect x="3" y="11" width="1" height="1" fill="var(--tower-mark-win-cool)" />
      <rect x="12" y="11" width="1" height="1" fill="var(--tower-mark-win-cool)" />
      {/* Entrance door */}
      <rect x="7" y="12" width="2" height="2" fill="var(--tower-mark-win-warm)" />
    </svg>
  )
}

/** Compact status indicator so every state pairs an unmistakable symbol with text. */
export function TowerStatusGlyph({
  status,
  compact = false,
  onSelectedSurface = false,
  muted = false
}: {
  status: TowerStatus
  compact?: boolean
  onSelectedSurface?: boolean
  muted?: boolean
}): React.JSX.Element {
  const iconClass = cn(
    compact ? 'size-3 shrink-0' : 'size-3.5 shrink-0',
    muted ? 'text-muted-foreground/60' : !onSelectedSurface && 'tower-status-text'
  )

  switch (status) {
    case 'needs-input':
      return <HelpCircle aria-hidden="true" data-status={status} className={iconClass} />
    case 'failed':
      return <AlertCircle aria-hidden="true" data-status={status} className={iconClass} />
    case 'waiting':
      return <Clock aria-hidden="true" data-status={status} className={iconClass} />
    case 'thinking':
      return <Sparkles aria-hidden="true" data-status={status} className={iconClass} />
    case 'reviewing':
      return <Eye aria-hidden="true" data-status={status} className={iconClass} />
    case 'completed':
      return <CheckCircle2 aria-hidden="true" data-status={status} className={iconClass} />
    case 'cancelled':
      return <Square aria-hidden="true" data-status={status} className={iconClass} />
    case 'offline':
      return <WifiOff aria-hidden="true" data-status={status} className={iconClass} />
    case 'running':
    case 'idle':
      return (
        <span
          aria-hidden="true"
          data-status={status}
          className={cn(
            'inline-block shrink-0 rounded-full',
            muted ? 'bg-muted-foreground/45' : 'tower-status-dot',
            compact ? 'size-2' : 'size-2.5'
          )}
        />
      )
  }
}
