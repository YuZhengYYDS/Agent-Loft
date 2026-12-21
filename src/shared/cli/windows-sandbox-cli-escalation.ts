/** Codex's Windows sandbox account cannot read Agent Loft's install (#49301) or its runtime metadata (#56562),
 *  so its shell cannot run the CLI or reach Agent Loft. `laterCommand` names the command the agent most needs
 *  to keep working, such as worker_done. */
export function windowsSandboxCliEscalationRule(cli: string, laterCommand: string): string {
  return `On Windows, if a sandboxed shell reports \`${cli}\` as not recognized or access denied before Agent Loft itself runs, or \`${cli}\` reports permission denied reading Agent Loft runtime metadata or connecting to Agent Loft, the sandbox cannot reach Agent Loft: re-run that command, and later \`${cli}\` commands including ${laterCommand}, with escalated permissions.`
}
