# Agent config files written by Agent Loft 1.7.1

`posix.json` and `win.json` hold the hook configuration files that the 1.7.1 release (tag `v1.7.1`, commit
`bcaf49f2f603a87c1d7ef08fe362bcc58dc43fac`) wrote on an empty home folder. They are 1.7.1 output, not
built from the current command builders: 1.8.0 renamed names inside those commands, and a fixture built
from today's builders cannot show that.

- Each agent's own `hook-service` `install()` ran in a `v1.7.1` checkout (`git archive v1.7.1 src/main src/shared`)
  outside this repository, with a temporary `HOME`. `win.json` ran with `process.platform` set to `win32`.
- `<agent>-async`: the managed PermissionRequest entry was set to `"async": true` and `install()` ran again,
  which is how 1.7.1 produced the `export ORCA_HOOK_ASYNC=1; ` form.
- Command strings are verbatim. The JSON hook tables are cut down to a few events to keep the files small.
- `{{HOME}}` stands for the temporary home folder. The base64 PowerShell payloads in `win.json` are not decoded, so they still contain the temporary path used when they were generated (`/tmp/h171/...`).
- `generate-from-1.7.1.ts.txt` is the vitest file that produced them (copy it into the checkout as `gen.test.ts`).
