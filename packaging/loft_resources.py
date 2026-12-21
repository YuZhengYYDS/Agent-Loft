"""Prepare extra Agent Loft resources on the disposable, pre-signing stage."""
import json
import os
import re
import shutil
import subprocess
import tempfile
from hashlib import sha256
from pathlib import Path


def _check_hook_owner(script: Path) -> None:
    # agent-view-binding-plan.ts uses this exact owner for orca-agent-view.json.
    # Changing it would prevent cleanup of shortcuts we previously installed.
    text = script.read_text(encoding="utf-8")
    if (text.count("stablyai/orca") != 1
            or '{owner:"stablyai/orca/claude-agent-view"}' not in text
            or '"orca-agent-view.json"' not in text):
        raise ValueError(f"Recheck Claude shortcut ownership in {script}")


_REPOSITORY = "https://github.com/YuZhengYYDS/Agent-Loft"
# The runtime's catalog index (format 1, the name 1.8.0 stopped reading). Removed from the release.
_UPSTREAM_MARKETPLACE_SHA256 = "fe8e65d2cc44dab0cdaae1232124f24ccb708c5551c04dd4aa94178cb00485d5"
_PUBLISHER = "yuzhengyyds"
_VERIFY_PLUGINS = """
const {LEGACY_PLUGIN_TREE_HASH_DOMAIN, hashPackagedPluginTree, verifyPackagedPluginResources} =
  require('./config/scripts/desktop-distribution/runtime-verification/verify-packaged-plugin-resources.cjs')
const {join} = require('node:path')
const [root, phase] = process.argv.slice(1)
const legacyDomain = phase === 'source'
if (legacyDomain) {
  const entries = require('./src/main/plugins/bootstrap/loft-bundles.json')
  for (const {legacyKey, legacyHash} of entries) {
    const tree = join(root, 'plugins/launch', legacyKey)
    if (hashPackagedPluginTree(tree, LEGACY_PLUGIN_TREE_HASH_DOMAIN) !== legacyHash) {
      throw Error('Unexpected original bundle ' + legacyKey)
    }
  }
}
verifyPackagedPluginResources(root, {legacyDomain})
"""


def _write_json(path: Path, value: dict) -> None:
    # Pinned plugin hashes cover the exact bytes, including LF on Windows.
    path.write_bytes((json.dumps(value, indent=2, ensure_ascii=False) + "\n").encode("utf-8"))


# Upstream recipe reads an env name Agent Loft never sets; ship the source tree's fixed copy.
_FIXED_RECIPES = {"stablyai.orca-multipass-recipes": ("recipes/ubuntu-lts.json",)}


def _publish_plugin(path: Path, key: str) -> None:
    manifest = path / "orca-plugin.json"
    meta = json.loads(manifest.read_bytes())
    if key != f"{_PUBLISHER}.agent-loft-{meta['id'].removeprefix('orca-')}":
        raise ValueError(f"Unexpected plugin identity {key}")
    name = meta["name"].removesuffix(" for Orca") + " for Agent Loft"
    # 1.8.0 removed the old plugin API names; the runtime's bundles still declare engines.orca.
    if list(meta["engines"]) != ["orca"]:
        raise ValueError(f"Unexpected plugin engines in {key}")
    meta.update(id=key.split(".")[1], name=name, version="1.0.2", publisher=_PUBLISHER,
                engines={"agent-loft": meta["engines"]["orca"]},
                repository=_REPOSITORY, homepage=_REPOSITORY, license="MIT",
                author={"name": "Agent Loft contributors", "url": _REPOSITORY})
    manifest = manifest.rename(path / "agent-loft-plugin.json")
    _write_json(manifest, meta)
    readme = path / "README.md"
    if readme.exists():
        text = readme.read_text(encoding="utf-8")
        text = text.replace("for Orca", "for Agent Loft").replace("Orca's default", "Agent Loft's default")
        text = text.replace("[stablyai/orca-plugins](https://github.com/stablyai/orca-plugins)",
                            "the original plugin collection by stablyai")
        text = text.replace("Appearance; its", "Appearance. Its")
    else:
        text = f"# {name}\n\n{meta['description']} Review the VM commands before use.\n"
    readme.write_bytes((text + "\nThis local edition is maintained by "
                      f"[Agent Loft contributors]({_REPOSITORY}). "
                      "It is based on the plugin by stablyai distributed with Orca 1.4.312. "
                      "See [ORCA-LICENSE](ORCA-LICENSE) for the original MIT notice.\n").encode("utf-8"))
    shutil.copyfile(Path(__file__).with_name("ORCA-LICENSE"), path / "ORCA-LICENSE")


# The signed runtime ships the plugin SDK files under the names 1.8.0 removed.
_PLUGIN_SDK = (("plugins/types", ".d.ts"), ("plugins/declarative", ".d.ts"),
               ("app.asar.unpacked/resources/plugins/declarative", ".mjs"))


def _replace_plugin_sdk(resources: Path, core: Path) -> None:
    for relative, suffix in _PLUGIN_SDK:
        target = resources / relative
        source = core / "resources" / relative.removeprefix("app.asar.unpacked/resources/")
        new = sorted(p.name for p in source.iterdir() if p.name.endswith(suffix))
        old = sorted(p.name for p in target.iterdir() if p.name.endswith(suffix))
        if (not new or target.is_symlink() or any((target / name).is_symlink() for name in old)
                or old != sorted(name.replace("agent-loft", "orca", 1) for name in new)):
            raise ValueError(f"Unexpected plugin SDK files in {relative}")
        for name in old:
            (target / name).unlink()
        for name in new:
            shutil.copyfile(source / name, target / name)


def prepare_loft_resources(resources: Path, core: Path) -> None:
    """Publish pinned local derivatives. Preserve program bytes and SDK identities."""
    _check_hook_owner(resources / "relay/wsl/wsl-agent-hook-relay.js")
    target = resources / "plugins/launch/orca-marketplace.json"
    if target.is_symlink() or sha256(target.read_bytes()).hexdigest() != _UPSTREAM_MARKETPLACE_SHA256:
        raise ValueError("Unexpected packaged plugin marketplace")
    root = target.parent
    pins = json.loads((core / "src/main/plugins/bootstrap/loft-bundles.json").read_bytes())
    expected = {pin["legacyKey"] for pin in pins} | {target.name, "bundled-plugins.json"}
    if (len(pins) != 3 or root.is_symlink() or {p.name for p in root.iterdir()} != expected
            or any(p.is_symlink() for p in root.rglob("*"))):
        raise ValueError("Unexpected plugin directory")

    def verify(phase: str):
        subprocess.run(["node", "-e", _VERIFY_PLUGINS, resources.resolve(), phase],
                       cwd=core, check=True)

    verify("source")
    entries = []
    for pin in pins:
        key = pin["pluginKey"]
        directory = root / pin["legacyKey"]
        for relative in _FIXED_RECIPES.get(pin["legacyKey"], ()):
            source = core / "resources/plugins/launch" / pin["legacyKey"] / relative
            shutil.copyfile(source, directory / relative)
        _publish_plugin(directory, key)
        directory.rename(root / key)
        entries.append({"pluginKey": key, "path": key, "contentHash": pin["contentHash"]})
    _write_json(root / "bundled-plugins.json", {"version": 1, "plugins": entries})
    target.unlink()
    _replace_plugin_sdk(resources, core)
    verify("release")


def rename_workspace_packages(resources: Path, core: Path) -> None:
    """Relocate pinned upstream @orca/* runtime packages under @agent-loft/*."""
    node_modules = resources / "node_modules"
    old_scope = node_modules / "@orca"
    new_scope = node_modules / "@agent-loft"
    if not old_scope.is_dir() or old_scope.is_symlink():
        raise ValueError(f"Expected upstream @orca runtime packages at {old_scope}")
    if new_scope.exists() or new_scope.is_symlink():
        raise ValueError(f"Unexpected existing @agent-loft runtime packages at {new_scope}")
    old_scope.rename(new_scope)
    for manifest in sorted(new_scope.glob("*/package.json")):
        meta = json.loads(manifest.read_bytes())
        name = meta.get("name")
        if isinstance(name, str) and name.startswith("@orca/"):
            meta["name"] = "@agent-loft/" + name.removeprefix("@orca/")
            _write_json(manifest, meta)
    registry_index = new_scope / "windows-registry" / "index.js"
    if registry_index.is_file():
        shutil.copyfile(core / "native/windows-registry/index.js", registry_index)
    if not (new_scope / "process-host/package.json").is_file():
        raise ValueError(f"Missing relocated @agent-loft/process-host in {new_scope}")


# Use the upstream slot builders, not the desktop CLI (which has sibling
# dependencies). The launcher embeds the digest of the completed server.
_BUILD = """
import { join } from 'node:path'
import { build } from 'esbuild'
import { LOFTD_LAUNCHER_FILENAME, LOFTD_SERVER_ENTRY_FILENAME }
  from './src/shared/remote-runtime/loftd-distribution/loftd-artifacts.ts'
import { buildLoftdEntry, buildLoftdCli, buildLoftdLauncher, loftdChildOutputFilename,
  LOFTD_BUNDLE_PLUGINS, LOFTD_COMMONJS_MODULE_OPTIONS, LOFTD_CHILD_ENTRY_POINTS,
  LOFTD_SERVER_BUILD_TARGET, LOFTD_EXTERNAL_MODULES }
  from './config/scripts/loftd-distribution/server-bundle/loftd-entry-build.mjs'
const [out] = process.argv.slice(1)
if (process.versions.node.split('.')[0] !== '24') throw Error('Node 24 required')
const result = await buildLoftdEntry(join(out, LOFTD_SERVER_ENTRY_FILENAME))
const inputs = Object.keys(result.metafile.inputs)
if (!inputs.includes('src/shared/loft-local-only.ts') ||
    inputs.some(name => name.includes('posthog-node/') || name.endsWith('/posthog-transport.ts'))) {
  throw Error('Unexpected cloud dependencies in server build')
}
await buildLoftdLauncher(join(out, LOFTD_LAUNCHER_FILENAME))
await buildLoftdCli(join(out, 'out/cli/index.js'))
// Same flat child entry points and target options as build-orcad.mjs.
// daemonRelay is a standalone-only extra, absent from the schema-5 template.
for (const [key, entry] of Object.entries(LOFTD_CHILD_ENTRY_POINTS)) {
  if (key === 'daemonRelay') continue
  await build({
    ...LOFTD_COMMONJS_MODULE_OPTIONS, entryPoints: [entry], bundle: true,
    platform: 'node', target: LOFTD_SERVER_BUILD_TARGET, format: 'cjs',
    outfile: join(out, loftdChildOutputFilename(entry)),
    external: LOFTD_EXTERNAL_MODULES, plugins: LOFTD_BUNDLE_PLUGINS, minify: true,
    define: {...LOFTD_COMMONJS_MODULE_OPTIONS.define, 'process.env.NODE_ENV': '"production"'}
  })
}
"""

# The upstream combined desktop + mobile verifier requires a page. Use the
# actual deployment verifier for every desktop target, without a cached record.
_VERIFY = """
const assert = require('node:assert/strict')
const {readdirSync, existsSync} = require('node:fs')
const {join} = require('node:path')
const {SERVER_TARGETS, COMPAT_SERVER_TARGETS} = require('./src/shared/node-runtime/node-runtime-pin.ts')
const {loftdTemplateCommonFilenames, loftdTemplateTargetFilenames} =
  require('./src/shared/remote-runtime/loftd-distribution/loftd-artifacts.ts')
const {materializeLoftdArtifact} = require('./src/main/loftd/artifact-slots/loftd-artifact-materializer.ts')
const [templateDir, cacheRoot] = process.argv.slice(1)
const manifest = require(join(templateDir, 'loftd-template.json'))
const targets = [...SERVER_TARGETS, ...COMPAT_SERVER_TARGETS].sort()
assert.deepEqual(Object.keys(manifest.targets).sort(), targets)
assert.deepEqual(readdirSync(join(templateDir,'targets')).sort(), targets)
assert.deepEqual(Object.keys(manifest.commonSha256).sort(), loftdTemplateCommonFilenames([]).sort())
for (const key of Object.keys(manifest.packagedCommonPaths)) {
  assert.ok(!existsSync(join(templateDir, key)), 'duplicate shared file ' + key)
}
async function check() {
  for (const target of targets) {
    assert.deepEqual(Object.keys(manifest.targets[target].files).sort(), loftdTemplateTargetFilenames(target).sort())
    const slot = await materializeLoftdArtifact(target, {templateDir, cacheRoot})
    assert.ok(!existsSync(join(slot,'out/mobile-web')))
  }
}
check().catch(error => { console.error(error); process.exitCode = 1 })
"""

# The pinned template ships 1.7.x slot names; 1.8.0 slots use loftd/agent-loft names.
_NAMES = """
const a = require('./src/shared/remote-runtime/loftd-distribution/loftd-artifacts.ts')
const l = require('./src/shared/legacy/orca-persisted-names.ts')
console.log(JSON.stringify({launcher: a.LOFTD_LAUNCHER_FILENAME, renames: {
  [l.LEGACY_SERVER_LAUNCHER_FILE]: a.LOFTD_LAUNCHER_FILENAME,
  [l.LEGACY_SERVER_ENTRY_FILE]: a.LOFTD_SERVER_ENTRY_FILENAME,
  ['bin/' + l.LEGACY_PROVIDER_EXEC_BINARY]: a.LOFTD_PROVIDER_EXEC_FILENAME,
  ['bin/' + l.LEGACY_TERMINAL_HOST_BINARY]: a.LOFTD_TERMINAL_HOST_FILENAME,
  [l.LEGACY_WINDOWS_CLI_LAUNCHER_FILE]: a.LOFTD_WINDOWS_CLI_LAUNCHER_FILENAME}}))
"""

_PAGE = "out/mobile-web/"


def _digest(file: Path) -> str:
    return sha256(file.read_bytes()).hexdigest()


def _rename_slot_files(template: Path, manifest: dict, renames: dict) -> None:
    """Rename files in place; their digests do not change."""
    def move(root: Path, files: dict) -> None:
        for old, new in renames.items():
            if old in files:
                if new in files or (root / new).exists():
                    raise ValueError(f"Server template already has {new}")
                (root / old).rename(root / new)
                files[new] = files.pop(old)
    move(template, manifest["commonSha256"])
    for target, entry in manifest["targets"].items():
        move(template / "targets" / target, entry["files"])
    text = json.dumps(manifest)
    if any(f'"{old}"' in text for old in renames):
        raise ValueError("Unexpected 1.7.x slot name in server template")


def _desktop_inventory(manifest: dict, resources: Path) -> None:
    # Stage 55 removes the files. Drop only the pinned template's stale references.
    for root in ("app.asar.unpacked", "loftd-template"):
        path = resources / root / _PAGE
        if path.exists() or path.is_symlink():
            raise ValueError(f"Unexpected mobile resources at {path}")
    for mapping in (manifest["commonSha256"], manifest["packagedCommonPaths"]):
        for name in list(mapping):
            if name.startswith(_PAGE):
                del mapping[name]
    if "mobile-web" in json.dumps(manifest):
        raise ValueError("Unexpected mobile reference in server template")


_VISUALS = "native-chat-visuals"
_PLUGIN = ".claude-plugin/plugin.json"
_GUIDE = "skills/agent-loft-chat-visuals/SKILL.md"
# The pinned runtime ships the upstream guide under this name; Agent Loft 1.7.0 ships only _GUIDE.
_UPSTREAM_GUIDE = "skills/orca-chat-visuals/SKILL.md"


def _stage_visuals(resources: Path, core: Path, manifest: dict) -> None:
    """Replace both pinned copies from the branded source before slot verification."""
    template = resources / "loftd-template"
    hashes = manifest["commonSha256"]
    prefix = _VISUALS + "/"
    previous = {key for key in hashes if key.startswith(prefix)}
    if (previous not in ({prefix + _PLUGIN, prefix + _UPSTREAM_GUIDE}, {prefix + _PLUGIN, prefix + _GUIDE})
            or any(key.startswith(prefix) for key in manifest["packagedCommonPaths"])):
        raise ValueError("Unexpected visuals inventory")
    for key in previous:
        if hashes[key] != _digest(template / key):
            raise ValueError(f"Unexpected server template file {key}")

    source = core / "resources" / _VISUALS
    files = {}
    for name in (_PLUGIN, _GUIDE):
        path = source / name
        if path.resolve() != path.absolute() or not path.is_file():
            raise ValueError(f"Unexpected visuals source {path}")
        files[name] = path.read_bytes()
    if ((source / _UPSTREAM_GUIDE).exists()
            or json.loads(files[_PLUGIN])["name"] != "agent-loft-native-chat"
            or b"name: agent-loft-chat-visuals\n" not in files[_GUIDE]
            or b"::agent-loft-visual{" not in files[_GUIDE]):
        raise ValueError("Re-prepare the branded visuals plugin")
    for parent in (resources, template):
        root = parent / _VISUALS
        if root.exists():
            shutil.rmtree(root)
        for name, data in files.items():
            path = root / name
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(data)
    hashes.pop(prefix + _UPSTREAM_GUIDE, None)
    for name in files:
        hashes[prefix + name] = _digest(template / _VISUALS / name)


def _frozen_name(core: Path, name: str) -> str:
    frozen = (core / "src/shared/legacy/orca-persisted-names.ts").read_text(encoding="utf-8")
    match = re.search(rf"^export const {name} = '([^']+)'", frozen, re.M)
    if not match:
        raise ValueError(f"No frozen name for {name}")
    return match.group(1)


def prepare_loft_server_template(resources: Path, core: Path) -> None:
    """Run on the desktop stage after excluding mobile files, before package.cjs."""
    resources, core = resources.resolve(), core.resolve()
    template = resources / "loftd-template"
    # The pinned runtime ships the template under the frozen upstream name; a re-run starts over from it.
    old = _frozen_name(core, "LEGACY_SERVER_TEMPLATE_DIR")
    pinned = resources / old
    if pinned.is_dir():
        if template.exists():
            shutil.rmtree(template)
        pinned.rename(template)
    if (template / f"{old}.json").exists() and not (template / "loftd-template.json").exists():
        (template / f"{old}.json").rename(template / "loftd-template.json")
    index = template / "loftd-template.json"
    manifest = json.loads(index.read_bytes())
    hashes = manifest["commonSha256"]
    if manifest["schemaVersion"] != 5 or manifest.get("runtime", "node") != "node":
        raise ValueError("Expected the pinned Node server template")
    _desktop_inventory(manifest, resources)
    here = Path(__file__).resolve().parent
    lock = json.loads((here / "upstream.json").read_bytes())
    stamp = (core / ".loft-source").read_text().splitlines()
    # The source tree already contains 20-cloud-off, 22-cli-help, 56-loft-server and
    # 84-loft-rename. Require a core exported from it by packaging/build.py.
    if not stamp or not stamp[0].startswith("agent-loft-desktop "):
        raise ValueError("Re-prepare the server source with packaging/build.py")
    package = json.loads((template / "out/package.json").read_bytes())
    if package["version"] != lock["version"] or package["commit"] != lock["commit"]:
        raise ValueError("Incompatible server template")
    package["version"] = json.loads((here / "product.json").read_bytes())["version"]
    with tempfile.TemporaryDirectory(prefix="loft-orcad-") as folder:
        out = Path(folder)
        env = {"HOME": folder, "PATH": os.environ["PATH"], "TMPDIR": folder}
        if os.name == "nt":
            env.update(SystemRoot=os.environ["SystemRoot"], USERPROFILE=folder,
                       TEMP=folder, TMP=folder, LOCALAPPDATA=folder, APPDATA=folder)

        def node(*args):
            subprocess.run(["node", "--disable-warning=MODULE_TYPELESS_PACKAGE_JSON", *args],
                           cwd=core, env=env, check=True)

        names = json.loads(subprocess.run(
            ["node", "--import", "tsx", "-e", _NAMES], cwd=core, env=env, check=True,
            capture_output=True, text=True).stdout)
        _rename_slot_files(template, manifest, names["renames"])
        entries = {p.name for p in template.glob("*.js")}
        rebuilt = sorted(entries | {"out/cli/index.js", "out/package.json"})
        for name in rebuilt:
            path = template / name
            if (path.is_symlink() or name in manifest["packagedCommonPaths"]
                    or hashes[name] != _digest(path)):
                raise ValueError(f"Unexpected server template file {name}")
        node("--input-type=module", "-e", _BUILD, out)
        if {p.name for p in out.glob("*.js")} != entries:
            raise ValueError("Server entry point inventory changed")
        (out / "out/package.json").write_text(json.dumps(package) + "\n")
        node(out / names["launcher"], "--orcad-smoke-load-check")
        node(out / names["launcher"], "--orcad-structured-provider-load-check")
        # Preserve the verified digests for untouched natives and runtime pins.
        for name in rebuilt:
            hashes[name] = _digest(out / name)
            shutil.copyfile(out / name, template / name)
        _stage_visuals(resources, core, manifest)
        index.write_text(json.dumps(manifest, indent=2) + "\n")
        node("--import", "tsx", "-e", _VERIFY, template, out / "verify-slots")
