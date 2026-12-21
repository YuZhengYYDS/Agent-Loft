/** The host's own Agent Loft account sign-in, which a phone runs on the host it names; spread into the
 *  execution-host routes. Signing in/out needs the same power as running commands on the host. */
export const MOBILE_LOFT_ACCOUNT_RPC_METHODS = [
  'loftAccount.selectOrg',
  'loftAccount.signIn.cancel',
  'loftAccount.signIn.complete',
  'loftAccount.signIn.start',
  'loftAccount.signIn.wait',
  'loftAccount.signOut',
  'loftAccount.status',
  'loftAccount.subscribe',
  'loftAccount.unsubscribe'
] as const
