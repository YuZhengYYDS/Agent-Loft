import type { RuntimeAutomationController } from '../../integrations/automations/runtime-automation-controller'
import { LoftRuntimeWithOrchestrationDatabaseBinding } from './orchestration-database-binding'

export abstract class LoftRuntimeWithWebhookOperations extends LoftRuntimeWithOrchestrationDatabaseBinding {
  /** A serve or loftd host (session-window-graph.ts), whose signed-out copy names it. */
  abstract servesWithoutWindow: () => boolean

  /** A connector event for a bot automation; null once the automation no longer takes it. */
  runAutomationForEvent(...args: Parameters<RuntimeAutomationController['runForEvent']>) {
    return this.automation.withExternalProbePriority(() => this.automation.runForEvent(...args))
  }
}
