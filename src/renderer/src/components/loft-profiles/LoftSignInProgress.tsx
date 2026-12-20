import type { Button } from '../ui/button'

// Restored workspaces can still refer to a sign-in prompt. Never expose its link or action.
export function LoftSignInButton(
  _props: Omit<React.ComponentProps<typeof Button>, 'onClick' | 'type'> & {
    onConnected?: () => void
  }
): null {
  return null
}
export function LoftSignInWaitNotice(_props: { className?: string; cancelLabel?: string }): null {
  return null
}
