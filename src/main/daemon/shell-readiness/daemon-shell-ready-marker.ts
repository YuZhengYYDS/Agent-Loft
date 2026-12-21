import { SHELL_READY_OSC_NAME } from '../../../shared/shell/osc-marker-names'
// Keep backslashes literal through wrapper interpolation; printf turns them into ESC/BEL.
export const SHELL_READY_MARKER = `\\033]777;${SHELL_READY_OSC_NAME}\\007`
