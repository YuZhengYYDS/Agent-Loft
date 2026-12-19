import { mirrorAgentLoftEnv } from '../../shared/loft-env'

// Imported first: a launch from an Agent Loft terminal carries AGENT_LOFT_* names only.
mirrorAgentLoftEnv(process.env)
