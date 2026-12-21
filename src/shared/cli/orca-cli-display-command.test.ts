import { describe, expect, it } from 'vitest'
import { LOFT_CLI_SHELL_LAUNCHER, loftCliDisplayToolInput } from './orca-cli-display-command'

const launcher = LOFT_CLI_SHELL_LAUNCHER

describe('loftCliDisplayToolInput', () => {
  it.each([
    ['input start', `${launcher} bot item list`, 'agent-loft bot item list'],
    [
      'chain',
      `cd ~/home; ${launcher} a && ${launcher} b\nif ${launcher} c; then { ${launcher} d; }; fi`,
      'cd ~/home; agent-loft a && agent-loft b\nif agent-loft c; then { agent-loft d; }; fi'
    ],
    [
      'env assignment and timeout',
      `FOO=1 ${launcher} a; timeout 30 ${launcher} b`,
      'FOO=1 agent-loft a; timeout 30 agent-loft b'
    ],
    ['quoted env assignment', `FOO="a b" BAR='c' ${launcher} a`, `FOO="a b" BAR='c' agent-loft a`],
    ['launcher in an assignment value', `FOO="${launcher}" ls`, `FOO="${launcher}" ls`],
    ['escaped separator', `echo \\; ${launcher} bot`, `echo \\; ${launcher} bot`],
    [
      'line continuation inside a quoted argument',
      `echo "first\\\n; ${launcher} bot"`,
      `echo "first\\\n; ${launcher} bot"`
    ],
    ['grep pattern', `rg -F '${launcher}' src`, `rg -F '${launcher}' src`],
    ['quoted argument', `echo "x; ${launcher} y"`, `echo "x; ${launcher} y"`],
    ['unclosed quote', `echo 'a; ${launcher} b`, `echo 'a; ${launcher} b`]
  ])('%s', (_case, input, expected) => {
    expect(loftCliDisplayToolInput('Bash', input)).toBe(expected)
  })

  it('rewrites only for shell tools', () => {
    expect(loftCliDisplayToolInput('Grep', `${launcher} bot`)).toBe(`${launcher} bot`)
    expect(loftCliDisplayToolInput('exec_command', `${launcher} bot`)).toBe('agent-loft bot')
  })
})

it('reads the old launcher only in executable positions', () => {
  const old = '"${AGENT_LOFT_CLI_COMMAND:-orca}"'
  expect(loftCliDisplayToolInput('Bash', `echo '${old}'; ${old} bot list`)).toBe(
    `echo '${old}'; agent-loft bot list`
  )
})
