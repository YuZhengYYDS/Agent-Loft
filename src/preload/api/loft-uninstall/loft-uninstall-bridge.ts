import { ipcRenderer } from 'electron'
import type {
  LoftUninstallFinishAction,
  LoftUninstallPlan,
  LoftUninstallRunStepArgs
} from '../../../shared/uninstall/loft-uninstall-types'
import type { PreloadApi } from '../../api-types'

export const loftUninstallApi = {
  getPlan: (): Promise<LoftUninstallPlan> => ipcRenderer.invoke('orcaUninstall:getPlan'),
  runStep: (args: LoftUninstallRunStepArgs): Promise<LoftUninstallPlan> =>
    ipcRenderer.invoke('orcaUninstall:runStep', args),
  finish: (action: LoftUninstallFinishAction): Promise<void> =>
    ipcRenderer.invoke('orcaUninstall:finish', action)
} satisfies PreloadApi['loftUninstall']
