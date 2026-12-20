/** Where a credential envelope lives and the prefixes it may start with. */
export type CredentialEnvelopeFile = {
  path: string
  /** Written by this build. */
  envelopePrefix: string
  /** Written by 1.7.x; still read until the file is next saved. */
  legacyEnvelopePrefix?: string
}

/** The prefix `text` starts with, current first; null when it starts with neither. */
export function credentialEnvelopePrefixOf(
  text: string,
  file: Pick<CredentialEnvelopeFile, 'envelopePrefix' | 'legacyEnvelopePrefix'>
): string | null {
  if (text.startsWith(file.envelopePrefix)) {
    return file.envelopePrefix
  }
  return file.legacyEnvelopePrefix && text.startsWith(file.legacyEnvelopePrefix)
    ? file.legacyEnvelopePrefix
    : null
}
