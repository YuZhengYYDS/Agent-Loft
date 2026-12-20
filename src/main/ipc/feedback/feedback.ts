import { ipcMain } from 'electron'
import type { IpcHandleRegistrar } from '../lazy-ipc-handle-group'
import { validateFeedbackImages } from './feedback-image-attachments'
import type {
  FeedbackSubmitArgs,
  FeedbackSubmitResult
} from '../../../shared/feedback/feedback-submit-contract'
import type { FeedbackDiagnosticBundleAttachment, FeedbackSubmissionType } from './feedback-request'

type InternalFeedbackSubmitArgs = FeedbackSubmitArgs & {
  submissionType?: FeedbackSubmissionType
  diagnosticBundle?: FeedbackDiagnosticBundleAttachment
  feedbackWithoutDiagnosticBundle?: string
}

// Enrich trusted build/OS identity in main rather than accepting renderer claims.
export async function submitFeedback(
  _args: InternalFeedbackSubmitArgs
): Promise<FeedbackSubmitResult> {
  return { ok: false, status: null, error: 'Feedback upload is unavailable in Agent Loft.' }
}

export function registerFeedbackHandlers(ipc: IpcHandleRegistrar = ipcMain): void {
  if (ipc === ipcMain) {
    ipcMain.removeHandler('feedback:submit')
  }
  ipc.handle('feedback:submit', (_event, args: FeedbackSubmitArgs) => {
    // Validate before typed-array normalization can expand hostile renderer input.
    if (args.images !== undefined) {
      const imageError = validateFeedbackImages(args.images)
      if (imageError) {
        return { ok: false, status: null, error: imageError }
      }
    }
    // Force the public feedback lane at IPC; crash submission is main-only.
    return submitFeedback({
      ...args,
      submissionType: 'feedback'
    })
  })
}
