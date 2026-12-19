---
name: agent-loft-emulator-android
description: >-
  Android device and emulator control from inside Agent Loft over adb, with the live
  device view in Agent Loft's emulator pane. Use when driving an adb-connected emulator
  or phone on Windows, Linux, or macOS: booting AVDs, taps, swipes, typing,
  hardware buttons, rotation, app install and launch, runtime permissions, the
  accessibility tree, and logcat. For an iOS simulator use the iOS emulator
  skill; build the APK with Gradle first.
license: Apache-2.0
---

# Agent Loft Emulator (Android)

`AGENT_LOFT` is a placeholder for the executable you resolved in the stub; substitute it before running.

## Command surface

The Android backend shells out to `adb`, plus the SDK `emulator` for AVDs, so it runs on
Windows, Linux, and macOS. Input uses
`adb shell input`, with no extra streaming server.

`AGENT_LOFT emulator --help` lists the wrapped verbs. Anything else goes through
`AGENT_LOFT emulator exec --command "<adb shell command>"`, which runs
`adb -s <serial> shell <command>` with the string unvalidated.

`install`, `launch`, `permissions`, and `logcat` are Android-only and fail against an iOS
device with `emulator_unsupported`. `tap`, `type`, `gesture`, `button`, `rotate`, `ax`, and
`exec` work on both backends, with backend-specific output for `ax` — a `uiautomator` node
tree on Android, a serve-sim node tree on iOS.

Camera and sensor injection are not wrapped; Android virtual-scene is out of scope. Commands
drive the SDK and devices on the host that runs the Agent Loft runtime, including a headless
`agent-loft serve` or SSH host.

## Prerequisites

- Mobile Emulator enabled in Settings. While it is disabled, `AGENT_LOFT emulator devices` and
  `attach` fail with `emulator_disabled`.
- `adb` from the Android SDK (`ANDROID_HOME`, `ANDROID_SDK_ROOT`, or the per-OS default
  `%LOCALAPPDATA%\Android\Sdk`, `~/Library/Android/sdk`, `~/Android/Sdk`), or a standalone
  `adb` on `PATH` such as a distro `android-tools` package.
- A connected device with USB debugging, or at least one AVD (Android Studio ▸ Device
  Manager). AVDs need the SDK `emulator` package; without it only running devices are listed.
- A booted, adb-visible device before any input or capability command. A shutdown AVD is
  listed with `state: shutdown` and must be started first, by `AGENT_LOFT emulator attach`,
  Android Studio, or `emulator @<avd>`.

Agent Loft returns a clear message when the SDK is missing
(`Android SDK not found. Install Android Studio and set ANDROID_HOME.`).

## Operations

Use `--json` for agent-driven calls. Unqualified commands target the worktree's active
device.

| Goal                 | Command                                                                         | Constraint                                                                                                                |
| -------------------- | ------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| List devices + AVDs  | `AGENT_LOFT emulator devices --json`                                                  | Every backend's devices with a platform column, booted and shutdown.                                                      |
| Attach / make active | `AGENT_LOFT emulator attach <avd-name-or-serial> --json`                              | Given an AVD name, boots it first. Makes the device active for the worktree.                                              |
| Single tap           | `AGENT_LOFT emulator tap <x> <y> --json`                                              | Normalized 0..1 coordinates.                                                                                              |
| Swipe / gesture      | `AGENT_LOFT emulator gesture '<json>' --json`                                         | Follows every point over the stream; the adb fallback swipes first point to last.                                         |
| Type text            | `AGENT_LOFT emulator type "user@example.com" --json`                                  | Any text while attached; without a stream, US-ASCII on one line.                                                          |
| Hardware button      | `AGENT_LOFT emulator button back --json`                                              | `home`, `back`, `recents`, `power`, `volume_up`, `volume_down`.                                                           |
| Rotate               | `AGENT_LOFT emulator rotate landscape_left --json`                                    | Sets `user_rotation` and disables auto-rotate.                                                                            |
| Install an APK       | `AGENT_LOFT emulator install ./app-debug.apk --reinstall --json`                      | `--reinstall` passes `-r`.                                                                                                |
| Launch an app        | `AGENT_LOFT emulator launch com.acme.app --activity .MainActivity --json`             | Omit `--activity` to launch the default LAUNCHER activity.                                                                |
| Runtime permission   | `AGENT_LOFT emulator permissions grant com.acme.app android.permission.CAMERA --json` | Positional order is `<grant\|revoke> <package> <permission>`; `reset` takes no positionals and clears all runtime grants. |
| Accessibility tree   | `AGENT_LOFT emulator ax --json`                                                       | `uiautomator dump` parsed to a node tree.                                                                                 |
| Logcat (one-shot)    | `AGENT_LOFT emulator logcat --lines 200 --json`                                       | Dumps recent lines, parsed to entries.                                                                                    |
| Raw adb shell        | `AGENT_LOFT emulator exec --command "getprop ro.build.version.sdk" --json`            | Runs `adb -s <serial> shell <command>`.                                                                                   |
| Stop the helper      | `AGENT_LOFT emulator kill --json`                                                     | Leaves the device booted.                                                                                                 |
| Stop and power off   | `AGENT_LOFT emulator shutdown --json`                                                 | Stops the helper and shuts the device down.                                                                               |

## Targeting

`attach`, or opening the emulator pane, makes one device active per worktree, and unqualified
commands target it. Pass a selector only to override that or reach a second device.

- `--device <serial>` such as `emulator-5554`, from `AGENT_LOFT emulator devices`. An AVD name
  resolves only once that AVD is booted.
- `--emulator <id>` is an alternative spelling of `--device`: the bridge resolves both
  through the same device lookup.
- `--worktree id:<fullWorktreeId>` or `--worktree active`. The full id is the exact
  `<repo-id>::<path>` value returned by `AGENT_LOFT worktree list --json`; a bare repo id is not
  valid here.
- `--worktree all` drops worktree scoping on every verb, not only on listing, so a mutating
  command passed `all` runs unscoped. Use it only for listing.
- `AGENT_LOFT emulator devices` is global and lists every backend; the other verbs route to the
  backend that owns the resolved device.

## Constraints

- All coordinates are normalized 0..1 with a top-left origin, never pixels. Agent Loft scales them
  to the device's live resolution.
- Prefer `tap` over `gesture` for a single tap.
- `type` goes over the attached emulator's stream: US keyboard text is typed as keys, and any
  other text is pasted through the device clipboard (replacing it). Trailing newlines press Enter.
  Chrome and WebView pages accept such a paste only within about 5 seconds of a tap, so `tap`
  the field right before typing non-ASCII text there. Without a stream, `type` falls back to
  `adb shell input text`, which takes US-ASCII on one line only.
- `gesture` takes a JSON array of 2 to 64 touch points, or `{"points":[...]}`; one point
  object alone is rejected. Each point is `{"type":"begin","x":0.5,"y":0.8}` with `type`
  `begin`, `move`, or `end`: send `begin`, then any `move` points, then `end`. There is no
  delay or duration field. With a stream Agent Loft follows every point; without one, adb swipes
  straight from the first point to the last. Either way it is one finger, not multi-touch.
- Run `kill` when you are done. A helper left running holds the device until Agent Loft quits.

## Examples

```text
AGENT_LOFT emulator devices --json
AGENT_LOFT emulator attach emulator-5554 --json
AGENT_LOFT emulator tap 0.5 0.85 --json
AGENT_LOFT emulator gesture '[{"type":"begin","x":0.5,"y":0.8},{"type":"move","x":0.5,"y":0.4},{"type":"end","x":0.5,"y":0.2}]' --json
AGENT_LOFT emulator type "hello world" --json
AGENT_LOFT emulator button recents --json
AGENT_LOFT emulator install ./app-debug.apk --reinstall --json
AGENT_LOFT emulator launch com.acme.app --json
AGENT_LOFT emulator permissions grant com.acme.app android.permission.CAMERA --json
AGENT_LOFT emulator ax --json
AGENT_LOFT emulator logcat --lines 100 --json
AGENT_LOFT emulator kill --json
```

See also: `agent-loft-emulator` for iOS simulators, `agent-loft-cli` for terminals, worktrees, and the
built-in browser, and `agent-loft-computer-use` for desktop UI outside the emulator.
