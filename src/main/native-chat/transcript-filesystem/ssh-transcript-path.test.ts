import { describe, expect, it } from 'vitest'
import { LEGACY_SSH_TRANSCRIPT_PATH_PREFIX } from '../../../shared/legacy/orca-persisted-names'
import { parseSshTranscriptPath, toSshTranscriptPath } from './ssh-transcript-path'

describe('ssh transcript paths', () => {
  it('writes the new prefix and reads both', () => {
    const built = toSshTranscriptPath('conn:1', '/home/u/t.jsonl')
    expect(built).toBe('loft-ssh-transcript:conn%3A1:/home/u/t.jsonl')
    const expected = { connectionId: 'conn:1', remotePath: '/home/u/t.jsonl' }
    expect(parseSshTranscriptPath(built)).toEqual(expected)
    expect(
      parseSshTranscriptPath(`${LEGACY_SSH_TRANSCRIPT_PATH_PREFIX}conn%3A1:/home/u/t.jsonl`)
    ).toEqual(expected)
    expect(parseSshTranscriptPath('/home/u/t.jsonl')).toBeNull()
  })
})
