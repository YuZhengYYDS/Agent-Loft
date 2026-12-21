// Host-advertised: loftAccount.* lets a client sign this host's Agent Loft account in and out.
export const LOFT_ACCOUNT_SERVER_SIGN_IN_RUNTIME_CAPABILITY =
  'loft-account.server-sign-in.v1' as const

// Host-advertised: `loftAccount.signIn.start` takes `approveInBrowser`, so nothing is pasted back.
export const LOFT_ACCOUNT_APPROVE_IN_BROWSER_RUNTIME_CAPABILITY =
  'loft-account.server-sign-in.approve-in-browser.v1' as const
