// @vitest-environment happy-dom
import { cleanup, render } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  diagnosticsUploadOffered,
  PrivacyDiagnosticBundleControls
} from './PrivacyDiagnosticBundleControls'

const BUNDLE = { bundleSubmissionId: 'bundleabcdefghijklmnop', bytes: 2048, spanCount: 3 }
const STATUS = {
  localFileEnabled: true,
  bundleEnabled: true,
  traceFilePath: '/tmp/trace',
  traceFamilySize: 0
}

function renderControls(
  state: { bundle?: typeof BUNDLE | null; ticketId?: string | null },
  uploadOffered?: boolean
) {
  const handlers = {
    onCollect: vi.fn(async () => {}),
    onOpenPreview: vi.fn(async () => {}),
    onUpload: vi.fn(async () => {}),
    onDiscard: vi.fn(async () => {}),
    onCopyTicket: vi.fn(async () => {}),
    onDeleteUploadedBundle: vi.fn(async () => {}),
    onDismissTicket: vi.fn()
  }
  const view = render(
    <PrivacyDiagnosticBundleControls
      status={STATUS}
      bundle={state.bundle ?? null}
      previewOpened
      ticketId={state.ticketId ?? null}
      collecting={false}
      openingPreview={false}
      uploading={false}
      discarding={false}
      copyingTicket={false}
      deletingTicket={false}
      {...handlers}
      {...(uploadOffered === undefined ? {} : { uploadOffered })}
    />
  )
  const labels = Array.from(view.container.querySelectorAll('button')).map((button) =>
    button.textContent?.trim()
  )
  return { labels }
}

afterEach(() => {
  cleanup()
  vi.unstubAllEnvs()
})

describe('diagnostics controls in a packaged Agent Loft build', () => {
  it('offers no upload in a production (packaged) build', () => {
    vi.stubEnv('DEV', false)
    expect(diagnosticsUploadOffered()).toBe(false)
    const { labels } = renderControls({ bundle: BUNDLE })
    expect(labels).toEqual(['Open review file', 'Discard'])
  })

  it('hides Send to support but keeps opening and discarding a local file', () => {
    const { labels } = renderControls({ bundle: BUNDLE }, false)
    expect(labels).not.toContain('Send to support')
    expect(labels).toEqual(['Open review file', 'Discard'])
  })

  it('hides deleting a sent file', () => {
    const { labels } = renderControls({ ticketId: 'ticket_abcdefghijklmnop' }, false)
    expect(labels).not.toContain('Delete sent file')
  })

  it('still creates a local diagnostic file', () => {
    vi.stubEnv('DEV', false)
    const { labels } = renderControls({})
    expect(labels).toEqual(['Create diagnostic file'])
  })

  it('keeps the upstream flow in a development build', () => {
    vi.stubEnv('DEV', true)
    expect(diagnosticsUploadOffered()).toBe(true)
    expect(renderControls({ bundle: BUNDLE }).labels).toContain('Send to support')
    cleanup()
    expect(renderControls({ ticketId: 'ticket_abcdefghijklmnop' }).labels).toContain(
      'Delete sent file'
    )
  })
})
