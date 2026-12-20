import type { Button } from '../ui/button'

// Restored workspaces can still refer to a sign-in prompt. Never expose its link or action.
export function OrcaSignInButton(
  _props: Omit<React.ComponentProps<typeof Button>, 'onClick' | 'type'> & {
    onConnected?: () => void
  }
): null {
  return null
}
export function OrcaSignInWaitNotice(_props: { className?: string; cancelLabel?: string }): null {
  return null
}
