// @vitest-environment happy-dom

import { expect, it, vi } from 'vitest'
import { render, waitFor } from '@testing-library/react'
import { TooltipProvider } from '@/components/ui/tooltip'
import { NativeChatPaneLifetime } from '../../pane/ownership/native-chat-pane-lifetime'

vi.mock('../images/native-chat-image-visibility', () => ({
  observeTranscriptVisibility: (_el: Element, cb: (visible: boolean) => void) => {
    cb(true)
    return () => {}
  }
}))

vi.mock('./native-chat-visual-read-client', () => ({
  peekCachedNativeChatVisual: (id: { file: string }) => ({
    path: `/repo/${id.file}`,
    html: '<p>chart</p>',
    revision: `rev-${id.file}`
  }),
  readNativeChatVisual: async (id: { file: string }) => ({
    ok: true,
    document: { path: `/repo/${id.file}`, html: '<p>chart</p>', revision: `rev-${id.file}` }
  }),
  isRetryableNativeChatVisualFailure: () => false
}))

vi.mock('./use-native-chat-visual-theme', () => ({
  useNativeChatVisualTheme: () => ({ colorScheme: 'dark', tokens: {} })
}))

vi.mock('../../../browser-pane/host-guest/drag/use-webview-drag-passthrough-active', () => ({
  useWebviewDragPassthroughActive: () => false
}))

vi.mock('@/components/artifacts/ArtifactPublishButton', () => ({
  ArtifactPublishButton: () => null
}))

import CommentMarkdown from '@/components/comment-markdown/CommentMarkdown'
import { useNativeChatVisualMarkdownExtension } from './native-chat-visual-markdown-extension'
import { NativeChatVisualOwnerContext } from './native-chat-visual-owner'

function Transcript() {
  const extension = useNativeChatVisualMarkdownExtension('m')
  const content = [
    '::orca-visual{file="old.html" title="Old"}',
    '::orca-webhook{hook="wh_0123456789abcdef"}',
    '::agent-loft-visual{file="new.html" title="New"}',
    '::agent-loft-visual{file="../unsafe.html"}',
    '::loft-visualx{file="near.html"}',
    '~~~',
    '::orca-visual{file="code.html"}',
    '::orca-webhook{hook="wh_fedcba9876543210"}',
    '~~~'
  ].join('\n\n')
  return <CommentMarkdown content={content} extension={extension} />
}

const TEST_OWNER = { target: { kind: 'local' as const }, sessionId: 's', worktreeId: 'wt' }

it('renders historical and current visuals, hides legacy webhook directives, and leaves invalid or fenced lines alone', async () => {
  const { container, unmount } = render(
    <TooltipProvider>
      <NativeChatPaneLifetime isVisible conversationKey="s">
        <NativeChatVisualOwnerContext.Provider value={TEST_OWNER}>
          <Transcript />
        </NativeChatVisualOwnerContext.Provider>
      </NativeChatPaneLifetime>
    </TooltipProvider>
  )
  try {
    await waitFor(() => expect(container.querySelectorAll('iframe')).toHaveLength(2))
    expect(container.textContent).not.toContain('wh_0123456789abcdef')
    expect(container.querySelector('[data-loft-visual-hook]')).toBeNull()
    for (const file of ['unsafe.html', 'near.html', 'code.html', 'wh_fedcba9876543210']) {
      expect(container.textContent).toContain(file)
    }
  } finally {
    unmount()
  }
})
