// From patched core, with an isolated HOME: node -r tsx/cjs config/scripts/loft-runtime-compat.cjs
const assert = require('node:assert/strict')
const { DatabaseSync } = require('node:sqlite')
const { test } = require('node:test')
const src = (path) => require('../../src/' + path)
const codec = src('shared/agent-session/identity/orca-session-address')
const caller = src('shared/agent-session/lifecycle/launch/agent-session-caller-env')
const dbPath = 'main/runtime/orchestration/db/'
const id = 'session_1234'
const old = 'orca_session_id:' + id
const current = 'agent_loft_session_id:' + id

test('session addresses and nested bot targets use the same validated id', () => {
  for (const address of [old, current]) {
    assert.equal(codec.formatLoftSessionAddress(codec.parseLoftSessionAddress(address)), current)
    assert.equal(codec.parseLoftSessionAddress('chat:' + address), null)
    assert.equal(codec.parseBotChatSessionId('chat:' + address), id)
    assert.equal(codec.parseBotChatSessionId('chat:chat:' + address), null)
  }
  for (const bad of [
    'abc',
    'term_12345',
    'structworker_1234',
    id + ':tail',
    old,
    id + ' ',
    'a'.repeat(129)
  ]) {
    for (const prefix of ['orca_session_id:', 'agent_loft_session_id:']) {
      assert.equal(codec.parseLoftSessionAddress(prefix + bad), null)
    }
  }
  assert.equal(codec.parseLoftSessionAddress('x' + old), null)
})

test('inbox reads both generations without rewriting stored addresses or payloads', () => {
  const db = new DatabaseSync(':memory:')
  const { MESSAGE_COLUMN_LIST } = src(dbPath + 'row-column-lists')
  db.exec(`CREATE TABLE messages (${MESSAGE_COLUMN_LIST})`)
  const inbox = src(dbPath + 'messages/message-inbox')
  for (const [i, address] of [old, current, 'x' + old, current + ':tail'].entries()) {
    db.prepare(
      "INSERT INTO messages (from_handle,to_handle,sequence,body,read,delivery_contract) VALUES (?,?,?,?,0,'current_delivery')"
    ).run(address, address, i, old)
  }
  for (const address of [current, old]) {
    const rows = inbox.getUnreadMessages.call({ db }, address)
    assert.deepEqual(
      rows.map((row) => [row.from_handle, row.to_handle, row.body]),
      [
        [current, current, old],
        [current, current, old]
      ]
    )
  }
  assert.equal(db.prepare('SELECT to_handle FROM messages WHERE sequence = 0').get().to_handle, old)
  db.close()
})

test('caller conflicts stay fenced and empty new names mask old values', () => {
  const { refuseConflictingSessionCallerFlags } = src(
    'cli/orchestration/identity/session-caller-flags'
  )
  const env = { ORCA_AGENT_SESSION_ID: id }
  assert.equal(caller.injectedSessionAddress(env), current)
  env.AGENT_LOFT_AGENT_SESSION_ID = ''
  assert.equal(caller.readInjectedAgentSessionId(env), undefined)
  env.AGENT_LOFT_AGENT_SESSION_ID = id
  const check = (value) =>
    refuseConflictingSessionCallerFlags(
      { identityFlagRoles: { from: 'caller' }, path: ['orchestration', 'send'] },
      new Map([['from', value]]),
      env
    )
  check(old)
  check(current)
  assert.throws(() => check('term_another'))
  assert.throws(() => check('x' + current))
})

test('structured spawn isolates reused credentials and pane selectors', () => {
  const seal = src('main/runtime/agent-session/environment/structured-session-child-env')
  const env = {
    AGENT_LOFT_AGENT_SESSION_SPAWN_TOKEN: 'stale',
    AGENT_LOFT_TERMINAL_HANDLE: 'term_other',
    ORCA_AGENT_SESSION_ID: 'other'
  }
  const child = seal.sealStructuredSessionChild({
    sessionId: id,
    spawnToken: 'fixture',
    env,
    inheritedEnvToDelete: []
  })
  assert.equal(child.env.AGENT_LOFT_AGENT_SESSION_ID, id)
  assert.equal(child.env.ORCA_AGENT_SESSION_ID, id)
  assert.equal(child.env.ORCA_AGENT_SESSION_SPAWN_TOKEN, 'fixture')
  assert.ok(!('AGENT_LOFT_AGENT_SESSION_SPAWN_TOKEN' in child.env))
  assert.ok(!('AGENT_LOFT_TERMINAL_HANDLE' in child.env))
  assert.equal(env.ORCA_AGENT_SESSION_ID, 'other')
  const filtered = seal.mergeSessionEnvironment(
    { agent_loft_bot_tools_token: 'stale' },
    {},
    ['ORCA_BOT_TOOLS_TOKEN'],
    'win32'
  )
  assert.deepEqual(filtered.env, {})
})

test('host drops both generations and keeps unrelated user keys', () => {
  const { dropInheritedLoftIdentityEnv } = src('main/ipc/pty/host-env/inherited-orca-identity-env')
  const env = { LOFT_CUSTOM: 'user' }
  for (const prefix of ['ORCA_', 'AGENT_LOFT_'])
    for (const key of [
      'AGENT_SESSION_ID',
      'BOT_TOOLS_TOKEN',
      'PAIRING_CODE',
      'AGENT_HOOK_TOKEN',
      'AGENT_LAUNCH_TOKEN',
      'TERMINAL_HANDLE'
    ])
      env[prefix + key] = 'fixture'
  dropInheritedLoftIdentityEnv(env)
  assert.deepEqual(env, { LOFT_CUSTOM: 'user' })
})

test('pairing labels do not contain codes and empty masks fallback', () => {
  const { describeRemoteServerSelection: select } = src('cli/hosts/remote-server-selection')
  const env = { ORCA_PAIRING_CODE: 'fixture', AGENT_LOFT_PAIRING_CODE: '' }
  assert.equal(select(new Map(), env), undefined)
  env.AGENT_LOFT_PAIRING_CODE = 'second'
  assert.deepEqual(select(new Map(), env), { label: 'AGENT_LOFT_PAIRING_CODE' })
  src('shared/loft-env').singleCredentials(env)
  assert.deepEqual(env, { ORCA_PAIRING_CODE: 'second' })
})

test('launcher parsing leaves quoted arguments unchanged', () => {
  const { loftCliDisplayToolInput: show } = src('shared/cli/orca-cli-display-command')
  for (const exe of ['"${ORCA_CLI_COMMAND:-orca}"', '"${AGENT_LOFT_CLI_COMMAND:-agent-loft}"']) {
    assert.equal(show('Bash', exe + ' agent list'), 'agent-loft agent list')
    assert.equal(show('Bash', "echo '" + exe + "'"), "echo '" + exe + "'")
  }
})

test('shared tools never acquire a second caller or token', () => {
  const { sharedToolProcessSessionEnv } = src(
    'main/runtime/agent-session/environment/shared-tool-process-session-env'
  )
  const { tools, caller } = sharedToolProcessSessionEnv(
    {
      ORCA_AGENT_SESSION_ID: id,
      AGENT_LOFT_BOT_TOOLS_TOKEN: 'new',
      ORCA_BOT_TOOLS_TOKEN: 'stale',
      ORCA_USER_DATA_PATH: 'custom'
    },
    'fixture'
  )
  assert.equal(caller.AGENT_LOFT_AGENT_SESSION_ID, id)
  assert.equal(caller.ORCA_BOT_TOOLS_TOKEN, 'new')
  assert.ok(!('AGENT_LOFT_BOT_TOOLS_TOKEN' in caller))
  assert.equal(tools.AGENT_LOFT_USER_DATA_PATH, 'custom')
  assert.equal(tools.AGENT_LOFT_AGENT_SESSION_ID, null)
  assert.equal(Object.values(tools).filter((x) => x === 'fixture').length, 1)
})

test('worker allowlist and host credentials remain isolated', () => {
  const { buildPluginWorkerEnv } = src('main/plugins/workers/parent-process/plugin-worker-env')
  const env = {
    AGENT_LOFT_GITEA_TOKEN: 'fixture',
    ORCA_GITEA_TOKEN: 'old',
    AGENT_LOFT_USER_DATA_PATH: 'preferred',
    ORCA_USER_DATA_PATH: 'custom',
    AGENT_LOFT_CUSTOM: 'ignore'
  }
  const worker = buildPluginWorkerEnv(env, 'darwin')
  assert.equal(worker.ORCA_USER_DATA_PATH, 'preferred')
  assert.equal(worker.AGENT_LOFT_USER_DATA_PATH, 'preferred')
  assert.ok(!Object.keys(worker).some((k) => /CUSTOM|TOKEN/.test(k)))
  src('shared/agent-launch/startup/parent-agent-session-env').stripInheritedAgentSessionEnv(env)
  assert.ok(!Object.keys(env).some((k) => /TOKEN/.test(k)))
})

test('old and new recovery command overrides retain paths including spaces', () => {
  const { resolveOrchestrationCliExecutable: resolve } = src(
    'cli/orchestration/recovery/orchestration-recovery-command'
  )
  assert.equal(resolve({ ORCA_CLI_COMMAND: '/a b/orca' }, 'darwin'), '/a b/orca')
  assert.equal(
    resolve({ AGENT_LOFT_CLI_COMMAND: '', ORCA_CLI_COMMAND: 'stale' }, 'darwin'),
    'agent-loft'
  )
  assert.equal(
    resolve({ AGENT_LOFT_CLI_COMMAND: '/a b/agent-loft', ORCA_CLI_COMMAND: 'stale' }, 'darwin'),
    '/a b/agent-loft'
  )
})

test('POSIX hook uses a single token and preserves an explicitly empty selector', () => {
  const { hookInputLines } = src('main/agent-hooks/installation/scripts/hook-stdin-contract')
  const { spawnSync } = require('node:child_process')
  const probe = spawnSync(
    '/bin/sh',
    [
      '-c',
      [
        ...hookInputLines(),
        'test "$ORCA_AGENT_HOOK_TOKEN" = fixture && test -z "${AGENT_LOFT_AGENT_HOOK_TOKEN+x}" && test -z "$ORCA_PANE_KEY"'
      ].join('\n')
    ],
    {
      env: {
        AGENT_LOFT_AGENT_HOOK_TOKEN: 'fixture',
        ORCA_AGENT_HOOK_TOKEN: 'old',
        ORCA_PANE_KEY: 'old',
        AGENT_LOFT_PANE_KEY: ''
      }
    }
  )
  assert.equal(probe.status, 0)
  assert.equal(probe.stderr.length + probe.stdout.length, 0)
})

test('WSL bridge forwards only selected pane inputs and one hook token', () => {
  const { addLoftWslInteropEnv } = src('main/pty/shell-startup/wsl-orca-env')
  const env = {
    AGENT_LOFT_USER_DATA_PATH: 'custom',
    AGENT_LOFT_AGENT_HOOK_TOKEN: 'fixture',
    ORCA_AGENT_HOOK_TOKEN: 'old',
    AGENT_LOFT_PAIRING_CODE: 'private',
    AGENT_LOFT_AGENT_SESSION_ID: id,
    AGENT_LOFT_UNKNOWN: 'unrelated'
  }
  addLoftWslInteropEnv(env)
  assert.equal(env.ORCA_USER_DATA_PATH, 'custom')
  assert.equal(env.ORCA_AGENT_HOOK_TOKEN, 'fixture')
  assert.ok(!('AGENT_LOFT_AGENT_HOOK_TOKEN' in env))
  assert.ok(env.WSLENV.includes('ORCA_AGENT_HOOK_TOKEN/u'))
  assert.doesNotMatch(
    env.WSLENV,
    /PAIRING_CODE|AGENT_SESSION_ID|UNKNOWN|AGENT_LOFT_AGENT_HOOK_TOKEN/
  )
})

test('disabled or invalid session signatures cannot acquire a terminal identity', () => {
  const { canonicalSessionAddress } = codec
  assert.equal(canonicalSessionAddress(old), current)
  assert.equal(canonicalSessionAddress('orca_session_id:term_12345'), 'orca_session_id:term_12345')
  assert.equal(canonicalSessionAddress('dispatch:' + old), 'dispatch:' + old)
  const { readSessionRecipient } = src(
    'main/runtime/rpc/methods/orchestration/messaging/session-recipient'
  )
  assert.equal(readSessionRecipient(old, null, null).address, current)
  assert.equal(readSessionRecipient('orca_session_id:term_12345', null, null).sessionId, undefined)
})

test('custom overlay restoration never replaces a newer user directory', () => {
  const { restoreOrStripOverlayEnv } = src('shared/agent-launch/startup/agent-overlay-env')
  const keys = {
    primary: 'OPENCODE_CONFIG_DIR',
    overlay: 'ORCA_OPENCODE_CONFIG_DIR',
    source: 'ORCA_OPENCODE_SOURCE_CONFIG_DIR',
    preserveExplicitPrimary: true
  }
  for (const dir of ['managed', 'custom']) {
    const env = {
      OPENCODE_CONFIG_DIR: dir,
      AGENT_LOFT_OPENCODE_CONFIG_DIR: 'managed',
      ORCA_OPENCODE_CONFIG_DIR: 'old',
      ORCA_OPENCODE_SOURCE_CONFIG_DIR: 'original'
    }
    restoreOrStripOverlayEnv(env, keys, {})
    assert.deepEqual(env, { OPENCODE_CONFIG_DIR: dir === 'managed' ? 'original' : 'custom' })
  }
})

test('bundled banner removes both identities before imports and normalizes retained credentials', () => {
  const {
    createInheritedLoftIdentityDropBanner
  } = require('../build-plugins/inherited-loft-identity-banner')
  const env = {
    AGENT_LOFT_GITEA_TOKEN: 'fixture',
    ORCA_GITEA_TOKEN: 'old',
    AGENT_LOFT_AGENT_HOOK_TOKEN: 'a',
    ORCA_AGENT_SESSION_ID: id,
    AGENT_LOFT_AGENT_SESSION_ID: id
  }
  require('node:vm').runInNewContext(createInheritedLoftIdentityDropBanner(), { process: { env } })
  assert.deepEqual(env, { ORCA_GITEA_TOKEN: 'fixture' })
})

test('a fresh hook token survives daemon stale-name cleanup', () => {
  const { getInheritedAgentHookEnvKeysToDelete } = src('main/ipc/pty/host-env/pi-agent')
  const keys = getInheritedAgentHookEnvKeysToDelete({ ORCA_AGENT_HOOK_TOKEN: 'fixture' })
  assert.ok(keys.includes('AGENT_LOFT_AGENT_HOOK_TOKEN'))
  assert.ok(!keys.includes('ORCA_AGENT_HOOK_TOKEN'))
})
