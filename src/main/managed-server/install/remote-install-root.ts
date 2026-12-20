import { LEGACY_REMOTE_DIR } from '../../../shared/legacy/orca-persisted-names'
import { LOFT_HOST_INSTALL_NAMES } from '../../../shared/loft-persisted-names'

/** Relays from Orca 1.4.224 and earlier; nothing installs here again, only cleanup reads it. */
export const RELAY_REMOTE_DIR = LEGACY_REMOTE_DIR
/** The managed server's install root from 1.8.0 on. */
export const LOFTD_REMOTE_DIR = LOFT_HOST_INSTALL_NAMES.remoteDir
/** Where 1.7.x installed the managed server; read only to take such a host over. */
export const LEGACY_LOFTD_REMOTE_DIR = LEGACY_REMOTE_DIR
