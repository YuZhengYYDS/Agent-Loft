// A startOrcad test that fails partway must not leave latches closed: later tests in the worker would wait 10 s.
import { afterEach } from 'vitest'
import { _resetLoftdFeatureReadinessForTests } from '../../../../src/main/runtime/rpc/startup/loftd-readiness'

afterEach(() => {
  _resetLoftdFeatureReadinessForTests()
})
