#!/bin/bash
# Build the pinned upstream source outside the application checkout.
# Run with no arguments to prepare a fresh checkout. Optional explicit
# arguments use a pristine local source and leave the result in scratch.
set -euo pipefail

if [[ $# -eq 0 ]]; then
    package_dir=$(cd "$(dirname "$0")" && pwd -L)
    target="$package_dir/CLibgit2.xcframework"
    if [[ -e "$target" || -L "$target" ]]; then
        echo 'A framework is already present. Move it aside before rebuilding.' >&2
        exit 1
    fi
    work=$(mktemp -d)
    trap 'rm -rf "$work"' EXIT
    git clone --quiet --depth 1 --branch v2.0.0 https://github.com/libgit2/libgit2.git "$work/libgit2"
    bash "$0" "$work/libgit2" "$work/build"
    mv "$work/build/CLibgit2.xcframework" "$target"
    exit 0
fi

source_dir=$(cd "${1:?pass a pristine libgit2 v2.0.0 checkout}" && pwd -L)
mkdir -p "${2:?pass a disposable build directory}"
scratch=$(cd "$2" && pwd -L)
fixture=$(cd "$(dirname "$0")" && pwd -L)/GitProbe.swift
cmake=${CMAKE:-cmake}
bundle="$scratch/CLibgit2.xcframework"
revision=b12839275d3de04acc82014fd689c507afd8d416

if [[ $(git -C "$source_dir" rev-parse HEAD) != "$revision" ]]; then
    echo "Expected libgit2 v2.0.0 at $revision" >&2
    exit 1
fi
changes=$(git -C "$source_dir" status --porcelain --ignored)
if [[ -n "$changes" || -e "$bundle" ]]; then
    echo 'Use a pristine source checkout and an unused output path.' >&2
    exit 1
fi

build_slice() {
    local sdk=$1 archs=$2 deployment=$3
    shift 3
    local build="$scratch/build-$sdk" output="$scratch/out-$sdk"
    "$cmake" -S "$source_dir" -B "$build" -G 'Unix Makefiles' \
        -DCMAKE_BUILD_TYPE=Release "-DCMAKE_INSTALL_PREFIX=$output" \
        "-DCMAKE_OSX_SYSROOT=$sdk" "-DCMAKE_OSX_ARCHITECTURES=$archs" \
        "-DCMAKE_OSX_DEPLOYMENT_TARGET=$deployment" "$@" \
        -DBUILD_SHARED_LIBS=OFF -DBUILD_TESTS=OFF -DBUILD_CLI=OFF \
        -DUSE_SSH=OFF -DUSE_AUTH_NTLM=OFF -DUSE_AUTH_NEGOTIATE=OFF \
        -DUSE_HTTPS=SecureTransport -DUSE_COMPRESSION=builtin -DUSE_REGEX=builtin
    "$cmake" --build "$build" --parallel 2 --target install
    printf '%s\n' 'module CLibgit2 { header "git2.h" header "git2/sys/config.h" export * }' > "$output/include/module.modulemap"
}

build_slice iphoneos arm64 17.0 -DCMAKE_SYSTEM_NAME=iOS
build_slice iphonesimulator 'arm64;x86_64' 17.0 -DCMAKE_SYSTEM_NAME=iOS
build_slice macosx arm64 14.0

args=()
for sdk in iphoneos iphonesimulator macosx; do
    args+=(-library "$scratch/out-$sdk/lib/libgit2.a" -headers "$scratch/out-$sdk/include")
done
xcodebuild -create-xcframework "${args[@]}" -output "$bundle"

verify_slice() {
    local sdk=$1 slice=$2 target=$3
    xcrun --sdk "$sdk" swiftc -target "$target" \
        -module-cache-path "$scratch/module-cache" -I "$bundle/$slice/Headers" \
        "$fixture" "$bundle/$slice/libgit2.a" -framework Security -framework CoreFoundation -liconv \
        -o "$scratch/check-$target"
}

verify_slice iphoneos ios-arm64 arm64-apple-ios17.0
verify_slice iphonesimulator ios-arm64_x86_64-simulator arm64-apple-ios17.0-simulator
verify_slice iphonesimulator ios-arm64_x86_64-simulator x86_64-apple-ios17.0-simulator
verify_slice macosx macos-arm64 arm64-apple-macos14.0
"$scratch/check-arm64-apple-macos14.0"
