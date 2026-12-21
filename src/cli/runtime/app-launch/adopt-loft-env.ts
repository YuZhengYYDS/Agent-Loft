import { adoptAgentLoftEnv } from '../../../shared/loft-env'

// First import of the CLI: every later module-level read sees names set by 1.7.x panes and orca.exe.
adoptAgentLoftEnv(process.env)
