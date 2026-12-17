#!/usr/bin/env bash
set -euo pipefail

# Reproduce the panic emitted by clipboard-rs 0.3.5 when its X11 error path
# prints to a unwritable stdout, then guard the dependency version containing the fix.
tmp_dir="$(mktemp -d)"
trap 'rm -rf "$tmp_dir"' EXIT
cat > "$tmp_dir/unwritable_stdout.rs" <<'RUST'
fn main() {
    println!("process_server_req error: simulated X11 request failure");
}
RUST
cat > "$tmp_dir/eio.c" <<'C'
#define _GNU_SOURCE
#include <errno.h>
#include <sys/syscall.h>
#include <unistd.h>
ssize_t write(int fd, const void *buf, size_t count) {
    if (fd == STDOUT_FILENO) { errno = EIO; return -1; }
    return syscall(SYS_write, fd, buf, count);
}
C
gcc -shared -fPIC "$tmp_dir/eio.c" -o "$tmp_dir/eio.so"
rustc "$tmp_dir/unwritable_stdout.rs" -o "$tmp_dir/unwritable_stdout"
if LD_PRELOAD="$tmp_dir/eio.so" "$tmp_dir/unwritable_stdout" 2>"$tmp_dir/panic.txt"; then
    echo "Expected the legacy stdout print to panic with stdout closed" >&2
    exit 1
fi
grep -q 'failed printing to stdout: Input/output error (os error 5)' "$tmp_dir/panic.txt"
echo "Legacy unwritable-stdout EIO panic reproduced (os error 5)"
cat "$tmp_dir/panic.txt"

lock_file="$(dirname "$0")/../src-tauri/Cargo.lock"
version="$(awk '
    $0 == "name = \"clipboard-rs\"" { found = 1; next }
    found && /^version = / { print substr($3, 2, length($3) - 2); exit }
' "$lock_file")"
if [[ "$version" != "0.3.6" ]]; then
    echo "Expected clipboard-rs 0.3.6 with non-panicking log output; found ${version:-missing}" >&2
    exit 1
fi
source_files=("${CARGO_HOME:-$HOME/.cargo}"/registry/src/index.crates.io-*/clipboard-rs-"$version"/src/platform/x11.rs)
source_file="${source_files[0]}"
if [[ ! -f "$source_file" ]] || ! rg -q 'log::error!\("process_server_req error:' "$source_file"; then
    echo "clipboard-rs X11 request errors must use the logging facade" >&2
    exit 1
fi
if rg -q 'println!\("process_server_req error:' "$source_file"; then
    echo "clipboard-rs X11 request errors still print to stdout" >&2
    exit 1
fi
echo "clipboard-rs X11 error logging is safe with stdout closed"
