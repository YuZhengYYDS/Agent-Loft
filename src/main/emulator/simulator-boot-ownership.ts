import type { EmulatorShutdownOptions } from './backends/emulator-backend'
import { ensureSimulatorBooted, shutdownSimulatorDevice } from './simctl-simulator-devices'

/** The one record of which simulators Agent Loft booted, kept per device rather than per session: a
 *  re-attach or an overlapping attach finds the simulator already Booted, yet Agent Loft still owns it. */
export class SimulatorBootOwnership {
  private readonly bootedByLoft = new Set<string>()

  async boot(udid: string): Promise<void> {
    if (await ensureSimulatorBooted(udid)) {
      this.bootedByLoft.add(udid)
    }
  }

  /** Recycles a wedged boot without changing who owns the simulator. */
  async reboot(udid: string): Promise<void> {
    await shutdownSimulatorDevice(udid)
    await ensureSimulatorBooted(udid)
  }

  async shutdown(udid: string, options: EmulatorShutdownOptions = {}): Promise<void> {
    if (options.onlyIfBootedByLoft && !this.bootedByLoft.has(udid)) {
      return
    }
    await shutdownSimulatorDevice(udid)
    this.bootedByLoft.delete(udid)
  }
}
