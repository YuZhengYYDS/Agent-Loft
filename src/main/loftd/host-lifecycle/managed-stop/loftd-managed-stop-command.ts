// Exit 0 means JSON was printed; read its outcome. Exit 64 is invalid input, 1 is failure without exit proof.
import {
  LOFTD_CANCEL_MANAGED_STOP_FLAG,
  LOFTD_COMPLETE_MANAGED_STOP_FLAG,
  LOFTD_MANAGED_STOP_REQUEST_FILE_FLAG,
  LoftdManagedStopRequestSchema,
  type LoftdManagedStopCancellation,
  type LoftdManagedStopCompletion,
  type LoftdManagedStopRequest
} from '../../../../shared/remote-runtime/loftd-lifecycle/loftd-stop-request'
import { cancelLoftdManagedStop } from './loftd-managed-stop-cancellation'
import { readLoftdCompletedStopReceipt } from './loftd-completed-stop-receipt'
import { readLoftdManagedStopRequest } from './loftd-managed-stop-request'
import { ZodError } from 'zod'
import {
  completeLoftdManagedStop,
  type LoftdManagedStopCompletionOptions
} from './loftd-managed-stop-completion'
import {
  LEGACY_LOFTD_STOP_CANCELLATION_KIND,
  LEGACY_LOFTD_STOP_COMPLETION_KIND
} from '../../../../shared/legacy/orca-persisted-names'

export async function runLoftdManagedStopCommand(
  argv: readonly string[],
  options: LoftdManagedStopCompletionOptions = {}
): Promise<LoftdManagedStopCompletion> {
  const request = parseRequestArgument(argv, LOFTD_COMPLETE_MANAGED_STOP_FLAG)
  const verdict = await completeLoftdManagedStop(request, options)
  const retirement =
    verdict === 'exited' && request.retireIdleDaemon
      ? readLoftdCompletedStopReceipt(request)?.retirement
      : undefined
  const completion: LoftdManagedStopCompletion = {
    ...request,
    kind: LEGACY_LOFTD_STOP_COMPLETION_KIND,
    verdict,
    receiptPersisted: verdict === 'exited',
    ...(retirement ? { retirement } : {})
  }
  process.stdout.write(`${JSON.stringify(completion)}\n`)
  return completion
}

export function runLoftdManagedStopCancelCommand(
  argv: readonly string[]
): LoftdManagedStopCancellation {
  const request = parseRequestArgument(argv, LOFTD_CANCEL_MANAGED_STOP_FLAG)
  const cancellation: LoftdManagedStopCancellation = {
    ...request,
    kind: LEGACY_LOFTD_STOP_CANCELLATION_KIND,
    outcome: cancelLoftdManagedStop(request)
  }
  process.stdout.write(`${JSON.stringify(cancellation)}\n`)
  return cancellation
}

function parseRequestArgument(argv: readonly string[], flag: string): LoftdManagedStopRequest {
  if (argv[0] !== flag) {
    throw new Error('orcad_managed_stop_invalid_arguments')
  }
  if (argv[1] === LOFTD_MANAGED_STOP_REQUEST_FILE_FLAG) {
    if (argv.length !== 3 || !argv[2]) {
      throw new Error('orcad_managed_stop_invalid_arguments')
    }
    return readLoftdManagedStopRequest(argv[2])
  }
  if (argv.length !== 2 || !argv[1]) {
    throw new Error('orcad_managed_stop_invalid_arguments')
  }
  return LoftdManagedStopRequestSchema.parse(JSON.parse(argv[1]))
}

export const LOFTD_MANAGED_STOP_EXIT_VERDICT = 0
export const LOFTD_MANAGED_STOP_EXIT_FAILED = 1
export const LOFTD_MANAGED_STOP_EXIT_USAGE = 64

export async function runLoftdManagedStopCommandAndExit(argv: readonly string[]): Promise<void> {
  let code = LOFTD_MANAGED_STOP_EXIT_VERDICT
  try {
    if (argv[0] === LOFTD_CANCEL_MANAGED_STOP_FLAG) {
      runLoftdManagedStopCancelCommand(argv)
    } else {
      await runLoftdManagedStopCommand(argv)
    }
  } catch (error) {
    console.error('orcad: managed stop failed:', error)
    code =
      error instanceof ZodError ||
      error instanceof SyntaxError ||
      (error instanceof Error && error.message === 'orcad_managed_stop_invalid_arguments')
        ? LOFTD_MANAGED_STOP_EXIT_USAGE
        : LOFTD_MANAGED_STOP_EXIT_FAILED
  }
  // Drain stdout before exit: callers read the result to EOF.
  process.stdout.write('', () => process.exit(code))
}
