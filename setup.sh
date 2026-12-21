#!/usr/bin/env bash
# Fusideo local setup. Run from an extracted release with bash setup.sh.
if [[ ${BASH_SOURCE[0]} != "$0" ]]; then
    # Sourcing lets Bash add an otherwise missing bin directory to this shell.
    # Keep setup options and temporary variables isolated in the child shell.
    FUSIDEO_SOURCE_SETUP=1 bash "${BASH_SOURCE[0]}" "$@" || return "$?"
    if [[ -f "${XDG_DATA_HOME:-$HOME/.local/share}/fusideo/source.json" ]]; then
        PATH=$(python3 -I - "${XDG_DATA_HOME:-$HOME/.local/share}/fusideo/source.json" <<'PY'
import json
import os
import sys

with open(sys.argv[1]) as settings:
    folder = json.load(settings)["bin"]
paths = os.get_exec_path()
if folder not in paths:
    paths.append(folder)
print(os.pathsep.join(paths))
PY
        ) || return "$?"
        export PATH
        hash -r
    fi
    return 0
fi
set -euo pipefail
base=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd -P)
offline=0
with_media=0
for option in "$@"; do
    case "$option" in
        --offline) offline=1 ;;
        --with-ffmpeg) with_media=1 ;;
        -h|--help)
            cat <<'HELP'
Fusideo local installer
  bash setup.sh [--offline] [--with-ffmpeg] [--bin-dir PATH] [--ip IP] [--port PORT] [--no-desktop]
  --offline       Only use dependencies already installed on this device.
  --with-ffmpeg   Include the optional offline video and audio command line tools.
  --bin-dir PATH  Choose a writable directory for fu, fum and fusideo.
  --ip IP         Save a custom listening address. Default 127.0.0.9.
  --port PORT     Save a custom port. Default 8008.
  --no-desktop    Skip the optional Debian applications menu entry.
HELP
            exit 0 ;;
    esac
done
if [[ ! -f "$base/local/install.py" || ! -f "$base/index.html" ]]; then
    echo "Extract the complete Fusideo release before running setup." >&2
    exit 1
fi
if [[ -n "${TERMUX_VERSION:-}" || "${PREFIX:-}" == */com.termux*/files/usr ]]; then
    platform=termux
    python_package=python
else
    platform=debian
    python_package=python3
fi
packages=()
if ! command -v python3 >/dev/null; then
    packages+=("$python_package")
fi
if (( with_media )) && { ! command -v ffprobe >/dev/null || ! command -v ffmpeg >/dev/null; }; then
    packages+=(ffmpeg)
fi
if (( ${#packages[@]} )); then
    echo "Required packages: ${packages[*]}"
    if (( offline )); then
        echo "Install the listed packages first or run setup without --offline." >&2
        exit 1
    fi
    if [[ $platform == termux ]]; then
        pkg install -y "${packages[@]}"
    else
        elevate=()
        if (( EUID != 0 )); then
            if ! command -v sudo >/dev/null; then
                echo "Ask your administrator to install ${packages[*]} using apt, then run setup again." >&2
                exit 1
            fi
            elevate=(sudo)
        fi
        "${elevate[@]}" apt-get update
        "${elevate[@]}" apt-get install -y "${packages[@]}"
    fi
fi
# Avoid writing bytecode into a checkout or a phone's shared Downloads folder.
exec python3 -B "$base/local/install.py" "$@"
