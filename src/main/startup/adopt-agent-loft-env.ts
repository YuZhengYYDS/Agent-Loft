import { adoptAgentLoftEnv } from '../../shared/loft-env'

// Imported first: the Windows CLI launcher and panes started by 1.7.x still set the old names.
adoptAgentLoftEnv(process.env)
