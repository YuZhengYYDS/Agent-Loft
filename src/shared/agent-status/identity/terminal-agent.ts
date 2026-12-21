import type { TuiAgent } from '../../agent-launch/catalog/tui-agent'

// Why: recognizing a manually started agent must not register an Agent Loft launcher.
export type TerminalAgent = TuiAgent | 'dsb'
