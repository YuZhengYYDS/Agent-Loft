#!/bin/zsh
set -eu
umask 077
base=$(mktemp -d /private/tmp/loft-private.XXXXXXXXXXXX)
[[ "$base" == /private/tmp/loft-private.???????????? ]] || exit 1
trap 'rm -rf -- "$base"' EXIT
cd "${0:A:h}/../.."
export HOME="$base" TMPDIR="$base" CFFIXED_USER_HOME="$base"
clang -Wno-deprecated-declarations -c tests/private/Fixture.c -o "$base/fixture.o"
swiftc Files.swift Records.swift Legacy.swift Query.swift Transaction.swift tests/private/main.swift "$base/fixture.o" -o "$base/private-test"
cp "$base/private-test" "$base/fixture"
cat >"$base/sandbox.sb" <<PROFILE
(version 1)
(allow default)
(deny network*)
(deny file-read* file-write* (subpath "/Users") (subpath "/Library/Keychains") (subpath "/private/var/Keychains") (subpath "/private/var/db/keychains"))
(deny file-write* (require-not (subpath "$base")))
(deny process-exec (require-not (literal "$base/fixture")))
(deny mach-lookup (global-name "com.apple.SecurityAgent") (global-name "com.apple.security.agent"))
PROFILE
cd "$base"
execpath="$base/fixture"
/usr/bin/env -i HOME="$base" TMPDIR="$base" CFFIXED_USER_HOME="$base" PATH=/usr/bin:/bin /usr/bin/sandbox-exec -f "$base/sandbox.sb" "$execpath"
