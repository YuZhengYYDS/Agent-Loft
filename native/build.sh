#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
export COPYFILE_DISABLE=1
work="$(mktemp -d /tmp/agent-loft.XXXXXXXX)"
cleanup() {
    if [[ "$work" == /tmp/agent-loft.???????? && -d "$work" ]]; then
        /usr/bin/find "$work" -depth -delete
    fi
}
trap cleanup EXIT
bundle="$work/Agent Loft.app"
target="../Agent Loft.app"
mkdir -p "$bundle/Contents/MacOS" "$bundle/Contents/Resources"
/usr/bin/plutil -lint Info.plist
cp Info.plist "$bundle/Contents/"
cp AppIcon.icns "$bundle/Contents/Resources/"
backend="$bundle/Contents/Resources/Backend"
mkdir -p "$backend"
cp ../{launch,server,runner,desk,model_catalog}.py "$backend/"
cp -R ../web ../licenses "$backend/"
cp ../LICENSE "$backend/"
find "$backend" -name .DS_Store -delete
for arch in arm64 x86_64; do
    xcrun swiftc -parse-as-library -swift-version 5 -O -whole-module-optimization -target "$arch-apple-macosx13.0" \
        -file-prefix-map "$PWD"=native -module-cache-path "$work/modules" -module-name AgentLoft Service.swift main.swift -o "$work/$arch"
done
xcrun lipo -create "$work/arm64" "$work/x86_64" -output "$bundle/Contents/MacOS/AgentLoft"
codesign --force --sign - --timestamp=none "$bundle"
codesign --verify --deep --strict "$bundle"
if [[ -e "$target" ]]; then
    mv "$target" "$work/previous.app"
fi
if ! mv "$bundle" "$target"; then
    if [[ -e "$work/previous.app" ]]; then mv "$work/previous.app" "$target"; fi
    exit 1
fi
# A synced Documents folder may attach FinderInfo after the move. The staged
# bundle passed strict validation above. Recheck the installed code signature.
codesign --verify --deep "$target"
echo '已构建 Agent Loft.app'
