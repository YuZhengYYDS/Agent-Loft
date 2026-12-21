/** Standalone compiled `loftd` executable names used by zero-Node distribution slots. */
export const ORCAD_STANDALONE_POSIX_EXECUTABLE = 'orcad'
export const LOFTD_STANDALONE_WINDOWS_EXECUTABLE = 'orcad.exe'

export function loftdStandaloneExecutable(target: string): string {
  return target === 'win32' || target.startsWith('win32-')
    ? LOFTD_STANDALONE_WINDOWS_EXECUTABLE
    : ORCAD_STANDALONE_POSIX_EXECUTABLE
}
