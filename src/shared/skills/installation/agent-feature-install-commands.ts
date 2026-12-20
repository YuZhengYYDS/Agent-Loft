export type AgentFeatureSkillCommandOptions = {
  /** Full commit the running build was made from. */
  sourceCommit: string
  global?: boolean
}

export function buildAgentFeatureSkillInstallArgs(
  skillNames: readonly string[],
  options: AgentFeatureSkillCommandOptions
): string[] {
  if (skillNames.length === 0) {
    throw new Error('At least one skill name is required.')
  }
  if (skillNames.some((name) => !/^[a-zA-Z0-9][a-zA-Z0-9_-]*$/.test(name))) {
    throw new Error('Invalid bundled skill name.')
  }
  return [
    'skills',
    'install',
    ...skillNames.flatMap((name) => ['--skill', name]),
    ...(options.global === false ? ['--local'] : [])
  ]
}

export function buildAgentFeatureSkillInstallCommand(
  skillNames: readonly string[],
  options: AgentFeatureSkillCommandOptions
): string {
  return `agent-loft ${buildAgentFeatureSkillInstallArgs(skillNames, options).join(' ')}`
}
