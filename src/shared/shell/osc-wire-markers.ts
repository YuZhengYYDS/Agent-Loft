import {
  LEGACY_OSC_PLAN_REVIEW_NAME,
  LEGACY_OSC_SHELL_EXIT_NAME,
  LEGACY_OSC_SHELL_READY_NAME,
  LEGACY_OSC_SHELL_START_NAME,
  LEGACY_OSC_WSL_ROOT_NAME
} from '../legacy/orca-persisted-names'
import {
  OSC_7503,
  OSC_777,
  PLAN_REVIEW_OSC_NAME,
  SHELL_EXIT_OSC_NAME,
  SHELL_READY_OSC_NAME,
  SHELL_START_OSC_NAME,
  WSL_ROOT_OSC_NAME
} from './osc-marker-names'

// Shell integration prints these OSC markers and Agent Loft scans for them. Scanners read the new and
// the pre-1.8.0 names (a pane's shell may predate the running daemon); an emitter prints the new
// name only where the scanner is the same process or build, and the legacy name where a WSL guest or
// an installed agent extension may read it.
export const SHELL_READY_MARKER_PREFIXES = [
  `${OSC_777}${SHELL_READY_OSC_NAME}`,
  `${OSC_777}${LEGACY_OSC_SHELL_READY_NAME}`
]
export const SHELL_START_MARKER_PREFIXES = [
  `${OSC_777}${SHELL_START_OSC_NAME}`,
  `${OSC_777}${LEGACY_OSC_SHELL_START_NAME}`
]
export const SHELL_EXIT_MARKER_PREFIXES = [
  `${OSC_777}${SHELL_EXIT_OSC_NAME}`,
  `${OSC_777}${LEGACY_OSC_SHELL_EXIT_NAME}`
]
export const WSL_ROOT_MARKER_NAMES = [WSL_ROOT_OSC_NAME, LEGACY_OSC_WSL_ROOT_NAME]
export const PLAN_REVIEW_ANSWER_PREFIXES = [
  `${OSC_7503}${PLAN_REVIEW_OSC_NAME}`,
  `${OSC_7503}${LEGACY_OSC_PLAN_REVIEW_NAME}`
]
