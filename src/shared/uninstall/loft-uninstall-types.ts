/** How this copy of Agent Loft was installed; decides the last step the user takes to delete the app. */
export type LoftUninstallInstallKind =
  | 'mac-app'
  | 'mac-homebrew'
  | 'windows-installer'
  | 'linux-appimage'
  | 'linux-package'
  | 'unknown'

/** One part of the cleanup, run in this order. */
export type LoftUninstallStep =
  | 'agent-hooks'
  | 'cli-command'
  | 'background-service'
  | 'hook-scripts'
  | 'ssh-hosts'
  | 'terminal-daemon'

export const LOFT_UNINSTALL_STEPS: readonly LoftUninstallStep[] = [
  'agent-hooks',
  'cli-command',
  'background-service',
  'hook-scripts',
  'ssh-hosts',
  // Last, so no other step depends on it; it ends the user's open terminals.
  'terminal-daemon'
]

/**
 * `kept-shared`: another Agent Loft build still uses it, so it stays.
 * `needs-user`: Agent Loft can't do it from here (an offline SSH host); the entry names what to run.
 */
export type LoftUninstallEntryState = 'present' | 'removed' | 'kept-shared' | 'needs-user' | 'error'

/** A file Agent Loft changes; `loftData` is set when it sits in Agent Loft's own data folder. */
export type LoftUninstallPath = {
  /** The full path, with the home folder shown as `~`. */
  path: string
  /** `relative` is the part after the account home or the data folder. */
  loftData: { kind: 'codex-account' | 'app-data'; relative: string } | null
}

export type LoftUninstallAgentEntry = {
  agent: string
  /** Every file Agent Loft changes or deletes for this agent. */
  paths: LoftUninstallPath[]
  state: LoftUninstallEntryState
  /** One short line, e.g. "Permission denied". */
  detail: string | null
}

export type LoftUninstallHostEntry = {
  hostId: string
  label: string
  connected: boolean
  state: LoftUninstallEntryState
  detail: string | null
}

export type LoftUninstallSimpleEntry = {
  /** What the row shows on the right: a path, a command name, or a service label. */
  location: string
  state: LoftUninstallEntryState
  detail: string | null
  /** Internal, not rendered: the directory the background service units were found in when planned. */
  unitDirectory?: string
}

/** What would change, and after a step runs, what did. Steps with nothing to do are null or empty. */
export type LoftUninstallPlan = {
  installKind: LoftUninstallInstallKind
  agents: LoftUninstallAgentEntry[]
  cliCommand: (LoftUninstallSimpleEntry & { commandName: string }) | null
  backgroundService: LoftUninstallSimpleEntry | null
  hookScripts: LoftUninstallSimpleEntry | null
  hosts: LoftUninstallHostEntry[]
  /** This machine's terminal daemon, present only while one is running; stopping it ends open terminals. */
  terminalDaemon: LoftUninstallSimpleEntry | null
  /** Set when another Agent Loft build (stable, RC or dev) still uses the shared hooks. */
  otherLoftBuildName: string | null
  /** The app bundle, AppImage or install folder to reveal, when there is one. */
  appPath: string | null
  /** The command that deletes the app when the OS needs one (Homebrew, apt, dnf). */
  removeAppCommand: string | null
}

export type LoftUninstallRunStepArgs = {
  step: LoftUninstallStep
  /** Retry only these agents or hosts. */
  only?: string[]
}

export type LoftUninstallFinishAction = 'quit' | 'reveal-app' | 'open-windows-uninstaller'
