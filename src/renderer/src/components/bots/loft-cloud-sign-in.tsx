import type { Button } from '@/components/ui/button'
import type { ExecutionHostId } from '../../../../shared/execution-host/execution-host'

// These legacy dialog props still occur in saved conversations and old connector surfaces.
export function OrcaCloudSignInButton(
  _props: Omit<React.ComponentProps<typeof Button>, 'onClick' | 'type'> & {
    onSignedIn?: () => unknown
  }
): null {
  return null
}
export function orcaCloudSignInReason(_what: 'slack' | 'github' | 'linear' | 'discord'): string {
  return 'Cloud connectors are unavailable in Agent Loft.'
}
type SignInDialogProps = {
  title: string
  reason: string
  onCancel: () => void
  onSignedIn?: () => unknown
  onSignInStart?: (attempt: Promise<void>) => void
  corner?: React.ReactNode
}
export function OrcaCloudSignInDialogBody(_props: SignInDialogProps): null {
  return null
}
export function OrcaCloudSignInGate(
  _props: SignInDialogProps & {
    hostId?: ExecutionHostId
    resume?: () => Promise<unknown>
    frame?: (body: React.JSX.Element) => React.ReactNode
    children: React.ReactNode
  }
): null {
  return null
}
export function OrcaCloudSignInLine(_props: {
  text: string
  onSignedIn?: () => unknown
  link?: boolean
  className?: string
}): null {
  return null
}
export function signedOutConnectorFace(): {
  description: string
  status: { label: string; tone: 'neutral' }
} {
  return {
    description: 'Cloud connectors are unavailable in Agent Loft.',
    status: { label: 'Unavailable', tone: 'neutral' }
  }
}
