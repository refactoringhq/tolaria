#!/bin/bash
set -euo pipefail

modules="${SRCROOT:?}/../../node_modules"
output="${TARGET_BUILD_DIR:?}/${UNLOCALIZED_RESOURCES_FOLDER_PATH:?}"
mkdir -p "$output"

copy_verified() {
    local source="$modules/$1"
    local fingerprint
    fingerprint="$(/usr/bin/shasum -a 256 "$source")"
    if [[ "${fingerprint%% *}" != "$2" ]]; then
        printf 'error: unexpected offline preview resource %s\n' "$1" >&2
        exit 1
    fi
    /usr/bin/install -m 0644 "$source" "$output/$3"
}

# Match the lockfile. Upgrade both the fingerprint and the renderer tests on a version change.
# KaTeX 0.18.2
copy_verified katex/dist/katex.min.js 90354db602936d813daadda391a4376d071f5d1241d8cfddf091df4c2e38730d katex.min.js
copy_verified katex/LICENSE 766ccc1f306c885aa45542a9846bbd0a505b27a0374f146778171c2254ce18e3 License-KaTeX.txt
# Mermaid 11.17.2
copy_verified mermaid/dist/mermaid.min.js 581ed7d74bd9048d0e3a91363927d72ef22942d7722546b27f7cc29e35390eb8 mermaid.min.js
copy_verified mermaid/LICENSE ec9fb67dcb25eccc416ed56e1aab819222c805a2a4bfe4cb19e7556bf2ffde80 License-Mermaid.txt
