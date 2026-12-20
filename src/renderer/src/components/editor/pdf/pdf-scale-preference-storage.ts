import type { PdfScalePreference } from './pdf-scale-preference'
import {
  readFileViewPreference,
  writeFileViewPreference
} from '../view-mode/file-view-preference-storage'
import { LEGACY_STORAGE_PDF_SCALE_PREFERENCES_V1 } from '../../../../../shared/legacy/orca-persisted-names'

export const PDF_SCALE_PREFERENCES_STORAGE_KEY = LEGACY_STORAGE_PDF_SCALE_PREFERENCES_V1

export function readPdfScalePreference(preferenceKey: string): PdfScalePreference | null {
  const value = readFileViewPreference(PDF_SCALE_PREFERENCES_STORAGE_KEY, preferenceKey)
  return value === 'page-width' || (typeof value === 'number' && Number.isFinite(value))
    ? value
    : null
}

export function writePdfScalePreference(
  preferenceKey: string,
  preference: PdfScalePreference
): void {
  writeFileViewPreference(PDF_SCALE_PREFERENCES_STORAGE_KEY, preferenceKey, preference)
}
