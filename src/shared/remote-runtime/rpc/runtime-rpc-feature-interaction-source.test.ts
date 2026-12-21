import { describe, expect, it } from 'vitest'
import {
  isBrowserPaneUiRuntimeRpcParams,
  withBrowserPaneUiRuntimeRpcSource
} from './runtime-rpc-feature-interaction-source'

describe('browser-pane UI source marker across versions', () => {
  it('sends the key a 1.7.x server reads next to the new one', () => {
    expect(withBrowserPaneUiRuntimeRpcSource({ a: 1 })).toEqual({
      a: 1,
      __loftFeatureInteractionSource: 'browser-pane-ui',
      __orcaFeatureInteractionSource: 'browser-pane-ui'
    })
  })

  it.each(['__loftFeatureInteractionSource', '__orcaFeatureInteractionSource'])(
    'reads %s',
    (key) => {
      expect(isBrowserPaneUiRuntimeRpcParams({ [key]: 'browser-pane-ui' })).toBe(true)
      expect(isBrowserPaneUiRuntimeRpcParams({ [key]: 'other' })).toBe(false)
    }
  )
})
