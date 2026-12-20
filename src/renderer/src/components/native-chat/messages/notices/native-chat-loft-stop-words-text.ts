import { translate } from '@/i18n/i18n'
import {
  NATIVE_CHAT_LOFT_STOP_COPY as COPY,
  type NativeChatLoftStopCopyId,
  type NativeChatLoftStopSay
} from '../../../../../../shared/native-chat/transcript/continuation/native-chat-loft-stop-words'

const PIECES: Record<NativeChatLoftStopCopyId, (machine: string | undefined) => string> = {
  update: (machine) =>
    translate('components.native-chat.notices.orcaStopUpdate', COPY.update, { machine }),
  quit: (machine) =>
    translate('components.native-chat.notices.orcaStopQuit', COPY.quit, { machine }),
  crash: (machine) =>
    translate('components.native-chat.notices.orcaStopCrash', COPY.crash, { machine }),
  reboot: (machine) =>
    translate('components.native-chat.notices.orcaStopReboot', COPY.reboot, { machine }),
  rebootUnnamed: () =>
    translate('components.native-chat.notices.orcaStopRebootUnnamed', COPY.rebootUnnamed),
  remote: (machine) =>
    translate('components.native-chat.notices.orcaStopRemote', COPY.remote, { machine }),
  canContinue: () =>
    translate('components.native-chat.notices.orcaStopCanContinue', COPY.canContinue),
  unnamedServer: () =>
    translate('components.native-chat.notices.orcaStopUnnamedServer', COPY.unnamedServer)
}

export const sayNativeChatLoftStopTranslated: NativeChatLoftStopSay = (id, machine) =>
  PIECES[id](machine)
