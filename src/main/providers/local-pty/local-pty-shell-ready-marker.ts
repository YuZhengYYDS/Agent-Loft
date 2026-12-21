import { SHELL_READY_OSC_NAME } from '../../../shared/shell/osc-marker-names'
// Leaf module avoids a cycle between wrapper templates, their fileset builder and content-addressed root.
export const SHELL_READY_MARKER_ESCAPED = `\\033]777;${SHELL_READY_OSC_NAME}\\007`
