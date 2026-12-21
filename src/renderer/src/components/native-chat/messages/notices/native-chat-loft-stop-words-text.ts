import { translate } from '@/i18n/i18n'
import {
  NATIVE_CHAT_LOFT_STOP_COPY as COPY,
  type NativeChatLoftStopCopyId,
  type NativeChatLoftStopSay
} from '../../../../../../shared/native-chat/transcript/continuation/native-chat-loft-stop-words'

const PIECES: Record<NativeChatLoftStopCopyId, (machine: string | undefined) => string> = {
  update: (machine) =>
    translate('components.native-chat.notices.loftStopUpdate', COPY.update, { machine }),
  quit: (machine) =>
    translate('components.native-chat.notices.loftStopQuit', COPY.quit, { machine }),
  crash: (machine) =>
    translate('components.native-chat.notices.loftStopCrash', COPY.crash, { machine }),
  reboot: (machine) =>
    translate('components.native-chat.notices.loftStopReboot', COPY.reboot, { machine }),
  rebootUnnamed: () =>
    translate('components.native-chat.notices.loftStopRebootUnnamed', COPY.rebootUnnamed),
  remote: (machine) =>
    translate('components.native-chat.notices.loftStopRemote', COPY.remote, { machine }),
  canContinue: () =>
    translate('components.native-chat.notices.loftStopCanContinue', COPY.canContinue),
  unnamedServer: () =>
    translate('components.native-chat.notices.loftStopUnnamedServer', COPY.unnamedServer)
}

export const sayNativeChatLoftStopTranslated: NativeChatLoftStopSay = (id, machine) =>
  PIECES[id](machine)
