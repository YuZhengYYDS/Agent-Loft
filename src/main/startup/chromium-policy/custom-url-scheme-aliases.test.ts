import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  buildDocPreviewUrl,
  isDocPreviewUrl,
  parseDocPreviewUrl
} from '../../../shared/document-preview/doc-preview-scheme'
import { connectorAvatarSrc, connectorAvatarUrlOf } from '../../../shared/connector-avatar-scheme'
import { isMediaPreviewProtocol } from '../../../shared/file-preview/media-preview-scheme'
import { jiraImageReference } from '../../../shared/jira/jira-attachment-image'
import { isBrowserExtensionApiUrl } from '../../../shared/browser/extensions/browser-extension-worker-api'
import {
  parsePluginImageUrl,
  pluginShaImageUrl
} from '../../../shared/plugins/images/plugin-image-url'
import { PRIVILEGED_CUSTOM_SCHEMES } from './privileged-custom-schemes'

const GRANT = 'a'.repeat(32)
const UUID = '0bf61e42-8693-47b2-aabd-40e22e81b930'
const SHA = 'b'.repeat(64)
const OLD = [
  'orca-preview',
  'orca-media',
  'orca-jira-image',
  'orca-plugin-image',
  'orca-connector-avatar',
  'orca-extension-api'
]
const NEW = OLD.map((scheme) => scheme.replace('orca-', 'agent-loft-'))

describe('custom URL schemes keep their pre-1.8.0 aliases', () => {
  it('reads both spellings and mints only the new one', () => {
    expect(buildDocPreviewUrl(GRANT, 'a b/c.html')).toBe(
      `agent-loft-preview://${GRANT}/a%20b/c.html`
    )
    for (const scheme of ['orca-preview', 'agent-loft-preview']) {
      expect(isDocPreviewUrl(` ${scheme}://${GRANT}/x`)).toBe(true)
      expect(parseDocPreviewUrl(`${scheme}://${GRANT}/a%20b/c.html`)).toEqual({
        grantId: GRANT,
        relativePath: 'a b/c.html'
      })
    }
    expect(isMediaPreviewProtocol('orca-media:')).toBe(true)
    expect(isMediaPreviewProtocol('agent-loft-media:')).toBe(true)
    expect(isMediaPreviewProtocol('agent-loft-medias:')).toBe(false)
    for (const scheme of ['orca-jira-image', 'agent-loft-jira-image']) {
      expect(jiraImageReference(`${scheme}://attachment/${UUID}`)).toBe(UUID)
    }
    expect(jiraImageReference(`https://attachment/${UUID}`)).toBeNull()
    expect(pluginShaImageUrl(SHA)).toBe(`agent-loft-plugin-image://sha/${SHA}`)
    for (const scheme of ['orca-plugin-image', 'agent-loft-plugin-image']) {
      expect(parsePluginImageUrl(`${scheme}://sha/${SHA}`)).toEqual({ kind: 'sha', sha256: SHA })
    }
    const avatar = connectorAvatarSrc('https://avatars.slack-edge.com/a.png')
    expect(avatar.startsWith('agent-loft-connector-avatar://image/')).toBe(true)
    const legacyAvatar = avatar.replace('agent-loft-connector-avatar', 'orca-connector-avatar')
    expect(connectorAvatarUrlOf(legacyAvatar)).toBe(connectorAvatarUrlOf(avatar))
    for (const scheme of ['orca-extension-api', 'agent-loft-extension-api']) {
      expect(isBrowserExtensionApiUrl(`${scheme}://api/call`, 'call')).toBe(true)
      expect(isBrowserExtensionApiUrl(`${scheme}://api/events`, 'call')).toBe(false)
    }
  })

  it('registers and allows both spellings in the privileged table and the renderer CSP', () => {
    const registered = PRIVILEGED_CUSTOM_SCHEMES.map((entry) => entry.scheme)
    const html = readFileSync(join(__dirname, '../../../renderer/index.html'), 'utf8')
    for (const scheme of [...OLD, ...NEW]) {
      // The preview scheme is registered by registerDocPreviewSchemePrivileges with this table.
      if (!scheme.endsWith('-preview')) {
        expect(registered).toContain(scheme)
      }
      if (scheme !== 'orca-extension-api' && scheme !== 'agent-loft-extension-api') {
        expect(html).toContain(`${scheme}:`)
      }
    }
  })
})
