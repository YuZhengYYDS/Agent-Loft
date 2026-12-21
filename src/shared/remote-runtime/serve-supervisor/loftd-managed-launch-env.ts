/** Managed launches alone enable idle exit and name the activation fence that keeps updates/rollbacks alive.
 * Dependency-free so the orcad launcher can read it. */
export const LOFTD_MANAGED_ACTIVATION_ROOT_ENV = 'AGENT_LOFT_LOFTD_MANAGED_ACTIVATION_ROOT'

/** Host login env naming a machine's own managed-server data on a shared home; clones copy /etc/machine-id. */
export const AGENT_LOFT_MACHINE_NAME_ENV = 'AGENT_LOFT_MACHINE_NAME'
