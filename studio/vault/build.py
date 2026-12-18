from pathlib import Path
import subprocess as sp

def compile_vault(core, scratch, resources):
    here = Path(__file__).resolve().parent
    headers = next((core / "node_modules/.pnpm").glob("koffi@*/node_modules/koffi/vendor/node-api-headers/include"))
    bridge = scratch / "vault.o"
    target = resources / "LoftVault.node"
    sp.run(["clang", "-arch", "arm64", "-mmacosx-version-min=13.0", "-fvisibility=hidden",
            "-I", headers, "-c", here / "bridge.c", "-o", bridge], check=True)
    sp.run(["swiftc", "-target", "arm64-apple-macos13", "-O", "-emit-library",
            "-Xlinker", "-undefined", "-Xlinker", "dynamic_lookup", "-Xlinker", "-exported_symbol",
            "-Xlinker", "_napi_register_module_v1", "-Xlinker", "-install_name", "-Xlinker",
            "@rpath/LoftVault.node", *sorted(here.glob("*.swift")), bridge, "-o", target], check=True)
    sp.run(["codesign", "--force", "--sign", "-", "--timestamp=none", target], check=True)
    sp.run(["codesign", "--verify", "--deep", "--strict", target], check=True)
