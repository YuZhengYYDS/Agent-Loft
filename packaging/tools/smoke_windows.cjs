// Run from a Windows build checkout against an extracted ZIP. Use a disposable, hidden desktop.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { createRequire } = require('node:module')
const { execFileSync } = require('node:child_process')
const core = path.resolve(__dirname, '../../.loft-core')
const fromCore = createRequire(path.join(core, 'package.json'))
const { _electron } = fromCore('playwright')
fromCore('tsx/cjs')
const { closeElectronAppForE2E } =
  fromCore('./tests/e2e/desktop/electron-fixtures/electron-process-shutdown.ts')
const { version } = require('../product.json')
const appDir = path.resolve(process.argv[2])
const screenshot = process.argv[3]
const exe = path.join(appDir, 'Agent Loft.exe')
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'loft-test-'))
const profile = path.join(home, 'Profile 测试')
const key = path.join(profile, '.loft-vault', 'key.dpapi')

function environment() {
  const env = {}
  for (const name of ['SystemRoot', 'WINDIR', 'ComSpec', 'PATHEXT', 'SystemDrive',
    'NUMBER_OF_PROCESSORS', 'PROCESSOR_ARCHITECTURE', 'OS']) {
    if (process.env[name]) env[name] = process.env[name]
  }
  env.PATH = [path.join(env.SystemRoot, 'System32'), env.SystemRoot,
    path.join(env.SystemRoot, 'System32/WindowsPowerShell/v1.0')].join(';')
  for (const name of ['APPDATA', 'LOCALAPPDATA', 'TEMP', 'TMP']) {
    env[name] = path.join(home, name)
    fs.mkdirSync(env[name], { recursive: true })
  }
  fs.mkdirSync(profile, { recursive: true })
  return Object.assign(env, {
    HOME: home, USERPROFILE: home, AGENT_LOFT_USER_DATA_PATH: profile,
    AGENT_LOFT_BACKGROUND_LAUNCH: '1', AGENT_LOFT_E2E_HEADLESS: '1', AGENT_LOFT_E2E_USER_DATA_DIR: profile,
    AGENT_LOFT_E2E_HOME_DIR: home, AGENT_LOFT_E2E_ENFORCE_SINGLE_INSTANCE_LOCK: '1'
  })
}

function cli(env, ...args) {
  return execFileSync(path.join(appDir, 'resources/bin/agent-loft.exe'), args, {
    env, cwd: home, encoding: 'utf8', timeout: 30000, windowsHide: true
  })
}

function checkAntigravityPaths(env) {
  const { resolveCliCommands } =
    fromCore('./src/shared/shell/command-resolution/node-cli-command-resolution.ts')
  const previous = process.env.LOCALAPPDATA
  const find = () =>
    resolveCliCommands(['agy'], { homePath: home, skipPathSearch: true }).get('agy')
  const desktop = path.join(env.LOCALAPPDATA, 'Programs/Antigravity/Antigravity.exe')
  const agy = path.join(env.LOCALAPPDATA, 'agy/bin/agy.exe')
  try {
    process.env.LOCALAPPDATA = env.LOCALAPPDATA
    fs.mkdirSync(path.dirname(desktop), { recursive: true })
    fs.writeFileSync(desktop, '')
    assert.equal(find(), 'agy', 'The desktop app is not the CLI')
    fs.mkdirSync(path.dirname(agy), { recursive: true })
    fs.writeFileSync(agy, '')
    assert.equal(find(), agy, 'Honor redirected LocalAppData before PATH has refreshed')
  } finally {
    fs.rmSync(agy, { force: true })
    if (previous === undefined) delete process.env.LOCALAPPDATA
    else process.env.LOCALAPPDATA = previous
  }
}

async function checkSystemPreview(page, onboarding) {
  await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' })
  await onboarding.getByRole('button', { name: /Appearance|外观/ }).first().click()
  await onboarding.getByRole('radio', { name: /^(System|系统) ·/ }).click()
  await page.locator('html.light').waitFor()
  await onboarding.getByRole('radio', { name: /Dark look|深色外观/i }).click()
  await page.locator('html.dark').waitFor({ timeout: 10000 })
  assert.equal(await page.evaluate(async () => (await window.api.settings.get()).theme), 'system')
  await onboarding.getByRole('button', { name: /Windows Terminal|Windows 终端/i }).first().click()
  await page.locator('html.light').waitFor({ timeout: 10000 })
}

// A fresh profile has no bots: a vacant commander floor above one regular floor of five empty desks.
async function checkTower(page) {
  const view = page.locator('[data-office-view]')
  await view.waitFor({ timeout: 15000 })
  const regular = view.locator('[data-tower-floor-kind="regular"]')
  await regular.first().waitFor({ timeout: 45000 })
  assert.equal(await view.locator('[data-tower-floor-kind="commander"]').count(), 1)
  const floors = await regular.count()
  assert.ok(floors >= 1)
  for (let index = 0; index < floors; index += 1) {
    const seats = regular.nth(index).locator('[data-tower-seat]:not([data-tower-seat="commander"])')
    assert.equal(await seats.count(), 5, 'A regular floor has five desks')
  }
}

async function launch(env, first) {
  const app = await _electron.launch({
    executablePath: exe, cwd: home, env, timeout: 60000,
    args: ['--user-data-dir=' + profile, '--disable-gpu', '--disable-background-networking', '--lang=en-US']
  })
  try {
    const page = await app.firstWindow({ timeout: 60000 })
    await page.setViewportSize({ width: 1360, height: 880 })
    const info = await app.evaluate(({ app }) => ({
      name: app.getName(), version: app.getVersion(), dir: app.getPath('userData'),
      arch: process.arch, platform: process.platform, packaged: app.isPackaged
    }))
    assert.deepEqual(info, {
      name: 'Agent Loft', version, dir: profile, arch: 'x64', platform: 'win32', packaged: true
    })
    const office = page.locator('[data-loft-office]')
    await office.waitFor({ timeout: 60000 })
    const onboarding = page.locator('[data-onboarding-overlay]')
    if (first) {
      await onboarding.waitFor({ timeout: 20000 })
      assert.equal(await page.evaluate(() => window.api.preflight.hasAntigravityDesktop()), true)
      await checkSystemPreview(page, onboarding)
      await onboarding.locator('footer > button').click({ timeout: 20000 })
    }
    await onboarding.waitFor({ state: 'hidden', timeout: 10000 })
    await office.click({ timeout: 10000 })
    await checkTower(page)
    const status = JSON.parse(cli(env, 'status', '--json'))
    assert.ok(status.ok && status.result.runtime.reachable)
    // Playwright may return the Windows cmd.exe wrapper from app.process().
    assert.equal(status.result.app.pid, await app.evaluate(() => process.pid))
    assert.equal(status.result.app.desktopWindowStatus, 'available')
    assert.equal(status.result.runtime.appVersion, version)
    const terminals = JSON.parse(cli(env, 'terminal', 'list', '--json'))
    assert.ok(terminals.ok && Array.isArray(terminals.result.terminals))
    if (first && screenshot) {
      await page.waitForTimeout(750)
      await page.screenshot({ path: screenshot })
    }
    assert.equal(fs.existsSync(path.join(profile, '.loft-vault', 'key')), false)
    return fs.readFileSync(key)
  } finally {
    await closeElectronAppForE2E(app, { cleanupDaemonsForUserDataDir: profile })
  }
}

async function main() {
  try {
    const env = environment()
    checkAntigravityPaths(env)
    assert.equal(cli(env, '--version').trim(), version)
    assert.match(cli(env, '--help'), /Usage: agent-loft /)
    const original = await launch(env, true)
    assert.ok(original.length > 32)
    const reopened = await launch(env, false)
    assert.ok(reopened.equals(original), 'The protected key changed after restart')
    // Offline hook commands load main-process modules the packaged CLI must find unpacked.
    const hooks = JSON.parse(cli(env, 'agent', 'hooks', 'status', '--json'))
    assert.ok(hooks.ok && hooks.result.appliedBy === 'offline')
    console.log('Windows x64 packaged CLI, desktop, pixel tower and profile restart passed')
  } finally {
    fs.rmSync(home, { recursive: true, force: true, maxRetries: 5, retryDelay: 400 })
  }
}
main().catch(error => { console.error(error); process.exitCode = 1 })
