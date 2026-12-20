import type { SkillDiscoveryResult } from '../../shared/skills/discovery/skills'
import type { CommandHandler } from '../dispatch/dispatch'
import { printResult } from '../output/command-result-output'
import { RuntimeClientError } from '../runtime/connection/types'

type InstalledSkillSummary = Pick<
  SkillDiscoveryResult['skills'][number],
  'id' | 'name' | 'description' | 'providers' | 'sourceKind' | 'sourceLabel'
>

function installedSummary(result: SkillDiscoveryResult): InstalledSkillSummary[] {
  return result.skills.map(({ id, name, description, providers, sourceKind, sourceLabel }) => ({
    id,
    name,
    description,
    providers,
    sourceKind,
    sourceLabel
  }))
}

function formatInstalledSkills(skills: InstalledSkillSummary[]): string {
  if (skills.length === 0) {
    return 'No installed skills found.'
  }
  return skills
    .map(
      (skill) =>
        `${skill.name} (${skill.id})\n  ${skill.description ?? 'No description'}\n  ${skill.sourceLabel}`
    )
    .join('\n')
}

export const SKILLS_INSTALLED_HANDLERS: Record<string, CommandHandler> = {
  'skills installed': async (ctx) => {
    // Discovery reads this machine's skill folders, so a forwarded call would list the wrong ones.
    if ((process.env.AGENT_LOFT_CLI_CWD ?? process.env.ORCA_CLI_CWD) || ctx.client.isRemote) {
      throw new RuntimeClientError(
        'invalid_environment',
        'skills installed lists the skills on the machine it runs on. Run it in a terminal on the machine whose skills you want to list.'
      )
    }
    const response = await ctx.client.call<SkillDiscoveryResult>('skills.discover', {
      cwd: ctx.cwd
    })
    const skills = installedSummary(response.result)
    printResult({ ...response, result: { skills } }, ctx.json, (value) =>
      formatInstalledSkills(value.skills)
    )
  }
}
