import { get } from 'node:https'
import { gt, valid } from 'semver'

const releases = 'https://api.github.com/repos/YuZhengYYDS/Agent-Loft/releases'
const day = 86_400_000
const maxBytes = 4 * 1024 * 1024

function releaseTag(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.length <= 128 &&
    /^v?[0-9]+\.[0-9]+\.[0-9]+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/.test(value) &&
    !/[^0-9A-Za-z.+-]/.test(value) &&
    valid(value) !== null
  )
}

export function newestRelease(rows: unknown, current: string): string | undefined {
  if (!Array.isArray(rows) || !releaseTag(current)) {
    throw new Error('invalid release list')
  }
  let best: string | undefined
  for (const row of rows) {
    if (row?.draft === false && releaseTag(row.tag_name) && gt(row.tag_name, best ?? current)) {
      best = row.tag_name
    }
  }
  return best
}

export function openRelease(
  tag: unknown,
  expected: unknown,
  open: (url: string) => Promise<void>
): void {
  if (!releaseTag(tag) || tag !== expected) {
    return
  }
  void open(
    `https://github.com/YuZhengYYDS/Agent-Loft/releases/tag/${encodeURIComponent(tag)}`
  ).catch(() => console.warn('[release] browser unavailable'))
}

// One public list, no Electron session, cookies, credentials or redirect handling.
// Follow pagination by page number only. Never follow a URL from a response.
export async function publicReleases(signal: AbortSignal): Promise<unknown[]> {
  const rows: unknown[] = []
  let remaining = maxBytes
  for (let page = 1; page <= 5; page++) {
    const url = page === 1 ? releases : `${releases}?page=${page}`
    const next = await new Promise<boolean>((resolve, reject) => {
      const request = get(
        url,
        {
          agent: false,
          signal,
          rejectUnauthorized: true,
          headers: { 'User-Agent': 'Release-Checker', Accept: 'application/vnd.github+json' }
        },
        (response) => {
          response.once('error', reject)
          if (response.statusCode !== 200) {
            reject(new Error('release check unavailable'))
            response.destroy()
            return
          }
          const parts: Buffer[] = []
          response.on('data', (chunk: Buffer) => {
            remaining -= chunk.length
            if (remaining < 0) {
              reject(new Error('release list too large'))
              response.destroy()
              return
            }
            parts.push(chunk)
          })
          response.once('end', () => {
            try {
              const data: unknown = JSON.parse(Buffer.concat(parts).toString('utf8'))
              if (!Array.isArray(data) || data.length > 30) {
                throw new Error('invalid release page')
              }
              rows.push(...data)
              resolve(/rel="next"/.test(String(response.headers.link ?? '')))
            } catch (error) {
              reject(error)
            }
          })
        }
      )
      request.once('error', reject)
    })
    if (!next) {
      return rows
    }
  }
  throw new Error('release pagination limit')
}

export class ReleaseChecks {
  private timer?: ReturnType<typeof setTimeout>
  private active?: AbortController
  private nextManual = 0
  private stopped = false

  constructor(
    private readonly version: string,
    private readonly publish: (tag?: string) => void,
    private readonly save: (when: number) => void,
    private readonly load = publicReleases
  ) {}

  start(last?: number | null): void {
    if (this.timer || this.active || this.stopped) {
      return
    }
    const now = Date.now()
    if (last && last <= now && last + day > now) {
      this.nextManual = last + 60_000
      this.schedule(last + day - now)
    } else {
      void this.check()
    }
  }

  private schedule(delay: number): void {
    clearTimeout(this.timer)
    this.timer = setTimeout(() => void this.check(), delay)
    this.timer.unref?.()
  }

  async check(): Promise<void> {
    const now = Date.now()
    if (this.stopped || this.active || now < this.nextManual) {
      return
    }
    const controller = new AbortController()
    this.active = controller
    const deadline = setTimeout(() => controller.abort(), 10_000)
    this.schedule(day)
    this.nextManual = now + 60_000
    let tag: string | undefined
    try {
      this.save(now)
      tag = newestRelease(await this.load(controller.signal), this.version)
    } catch {
      this.nextManual = now + 15 * 60_000
      if (!this.stopped) {
        console.warn('[release] check unavailable')
      }
    } finally {
      clearTimeout(deadline)
      this.active = undefined
    }
    if (!this.stopped) {
      this.publish(tag)
    }
  }

  stop(): void {
    this.stopped = true
    clearTimeout(this.timer)
    this.active?.abort()
  }
}
