import { afterEach, describe, expect, it, vi } from 'vitest'
import { setMainHttpClient } from '../../network/http-client'
import { skillCloudRequest } from './skill-cloud-request'

describe('skillCloudRequest', () => {
  afterEach(() => setMainHttpClient(null))

  it.each([undefined, 'https://example.invalid'])(
    'blocks sharing before any request to %s',
    async (apiUrl) => {
      const sessionFetch = vi.fn(async () => Response.json({ packages: [] }))
      setMainHttpClient({ fetch: sessionFetch, proxySession: () => null })
      const input = { apiUrl, path: '/v1/skill-packages', authToken: 'test-token' }
      const blocked = 'Cloud sharing is unavailable in Agent Loft.'
      await expect(skillCloudRequest(input)).rejects.toThrow(blocked)
      const fetcher = vi.fn(async () => Response.json({ packages: [] }))
      await expect(skillCloudRequest({ ...input, method: 'POST', fetcher })).rejects.toThrow(
        blocked
      )
      expect(sessionFetch).not.toHaveBeenCalled()
      expect(fetcher).not.toHaveBeenCalled()
    }
  )
})
