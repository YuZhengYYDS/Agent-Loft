import { describe, expect, it } from 'vitest'
import { normalizePrivilegedExternalUrl } from './privileged-window-navigation'

describe('normalizePrivilegedExternalUrl', () => {
  it('allows safe http(s) URLs and rejects upstream Orca support mailto', () => {
    expect(normalizePrivilegedExternalUrl('mailto:help@stably.ai')).toBeNull()
    expect(normalizePrivilegedExternalUrl('  MAILTO:Help@Stably.ai  ')).toBeNull()
    expect(normalizePrivilegedExternalUrl('https://github.com/YuZhengYYDS/Agent-Loft')).toBe(
      'https://github.com/YuZhengYYDS/Agent-Loft'
    )
  })

  it('rejects arbitrary mailto recipients, query headers, and non-http schemes', () => {
    expect(
      normalizePrivilegedExternalUrl('mailto:help@stably.ai?body=hello&attach=/etc/passwd')
    ).toBeNull()
    expect(
      normalizePrivilegedExternalUrl('mailto:help@stably.ai?bcc=attacker@example.com')
    ).toBeNull()
    expect(normalizePrivilegedExternalUrl('mailto:someone-else@example.com')).toBeNull()
    expect(
      normalizePrivilegedExternalUrl('mailto:help@stably.ai%0Abcc:attacker@example.com')
    ).toBeNull()
    expect(normalizePrivilegedExternalUrl('javascript:alert(1)')).toBeNull()
    expect(normalizePrivilegedExternalUrl('file:///etc/passwd')).toBeNull()
  })
})
