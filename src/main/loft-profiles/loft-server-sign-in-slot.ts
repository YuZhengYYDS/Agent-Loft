import {
  LOFT_ACCOUNT_APPROVE_IN_BROWSER_RUNTIME_CAPABILITY,
  LOFT_ACCOUNT_SERVER_SIGN_IN_RUNTIME_CAPABILITY
} from '../../shared/loft-account-runtime-capabilities'
import type { LoftServerSignIn } from './loft-server-sign-in'

export type LoftServerSignInSource = LoftServerSignIn | (() => Promise<LoftServerSignIn>)

let installedSource: LoftServerSignInSource | null = null
let resolvedInstance: LoftServerSignIn | null = null
let loadingPromise: Promise<LoftServerSignIn | null> | null = null
let generation = 0

/** One account per host process; the runtime advertises the capability only once installed. */
export function installLoftServerSignIn(server: LoftServerSignInSource | null): void {
  generation += 1
  resolvedInstance?.dispose()
  resolvedInstance = typeof server === 'function' ? null : server
  installedSource = server
  loadingPromise = null
}

export function getLoftServerSignIn(): LoftServerSignIn | null {
  return resolvedInstance
}

export function resolveLoftServerSignIn(): Promise<LoftServerSignIn | null> {
  if (resolvedInstance) {
    return Promise.resolve(resolvedInstance)
  }
  const source = installedSource
  if (!source) {
    return Promise.resolve(null)
  }
  if (typeof source !== 'function') {
    resolvedInstance = source
    return Promise.resolve(source)
  }
  if (!loadingPromise) {
    const loadGeneration = generation
    const loading = source()
      .then((instance) => {
        if (generation !== loadGeneration) {
          instance.dispose()
          return resolvedInstance
        }
        resolvedInstance = instance
        return instance
      })
      .catch((error) => {
        if (loadingPromise === loading) {
          loadingPromise = null
        }
        throw error
      })
    loadingPromise = loading
  }
  return loadingPromise
}

export function hasLoftServerSignInInstalled(): boolean {
  return installedSource !== null
}

/** Only a host that installed its account sign-in can be signed in by a client. */
export function loftAccountRuntimeCapabilities(): string[] {
  return installedSource
    ? [
        LOFT_ACCOUNT_SERVER_SIGN_IN_RUNTIME_CAPABILITY,
        LOFT_ACCOUNT_APPROVE_IN_BROWSER_RUNTIME_CAPABILITY
      ]
    : []
}
