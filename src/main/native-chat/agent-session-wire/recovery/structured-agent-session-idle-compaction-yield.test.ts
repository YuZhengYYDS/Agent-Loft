import { expect, it, vi } from 'vitest'
import { yieldIdleCompactionToInput } from './structured-agent-session-idle-compaction-yield'

function rig(waiting: () => boolean, opened: () => boolean = () => true) {
  let changed: (() => void) | null = null
  const stop = vi.fn(() => {
    changed = null
  })
  const interrupt = vi.fn(async () => opened())
  const release = yieldIdleCompactionToInput({
    observe: (listener) => {
      changed = listener
      return stop
    },
    inputWaiting: async () => waiting(),
    interrupt,
    warn: () => {}
  })
  const commit = async () => {
    changed?.()
    await vi.waitFor(() => Promise.resolve())
    await new Promise((resolve) => setTimeout(resolve, 0))
  }
  return { release, stop, interrupt, commit }
}

it('interrupts a running idle compaction once when input arrives, then stops watching', async () => {
  let input = false
  const r = rig(() => input)
  await r.commit()
  expect(r.interrupt).not.toHaveBeenCalled()

  input = true
  await r.commit()
  await r.commit()
  expect(r.interrupt).toHaveBeenCalledTimes(1)
  expect(r.stop).toHaveBeenCalled()
})

it('interrupts at once when input was already waiting as the compaction started', async () => {
  const r = rig(() => true)
  await r.commit()
  expect(r.interrupt).toHaveBeenCalledTimes(1)
})

it('never interrupts after the compaction ended and the watch was released', async () => {
  let input = false
  const r = rig(() => input)
  await r.commit()
  r.release()
  input = true
  await r.commit()
  expect(r.interrupt).not.toHaveBeenCalled()
})

it('keeps watching while the compaction turn has not opened, then interrupts it once it has', async () => {
  let opened = false
  const r = rig(
    () => true,
    () => opened
  )
  await r.commit()
  expect(r.stop).not.toHaveBeenCalled()
  expect(r.interrupt).toHaveBeenCalled()
  opened = true
  await r.commit()
  expect(r.stop).toHaveBeenCalled()
  const calls = r.interrupt.mock.calls.length
  await r.commit()
  expect(r.interrupt).toHaveBeenCalledTimes(calls)
})
