"""Install an extracted Fusideo package for the current account."""

import argparse
import json
import os
import re
import shlex
import shutil
import sys
import tempfile
from html.parser import HTMLParser
from pathlib import Path

from common import (
    BASE, CONFIG_FILE, CURRENT, DATA, HOME, TERMUX, VERSION, activate, active,
    address_args, control_lock, digest, display_address, endpoint, inspect_release,
    read_settings, save_json,
)


class AssetParser(HTMLParser):
    def __init__(self):
        super().__init__()
        self.paths = set()

    def handle_starttag(self, tag, attrs):
        attribute = {"script": "src", "link": "href", "img": "src"}.get(tag)
        name = dict(attrs).get(attribute)
        if not name or name.startswith(("data:", "blob:", "#")):
            return
        self.paths.add(name.split("?")[0].split("#")[0].removeprefix("./"))


def web_files():
    required = {"index.html", "sw.js", "manifest.webmanifest", "Fusideo-Cover.png", "mark.svg"}
    document = AssetParser()
    document.feed((BASE / "index.html").read_text())
    required |= document.paths
    manifest = json.loads((BASE / "manifest.webmanifest").read_text())
    for entries in (manifest.get("icons", []), manifest.get("screenshots", [])):
        required.update(item["src"].removeprefix("./") for item in entries)
    for path in BASE.iterdir():
        if path.suffix in (".css", ".js"):
            required.add(path.name)
        if path.suffix == ".css":
            for name in re.findall(r"""url\(\s*['"]?([^'")]+)""", path.read_text()):
                if not name.startswith(("data:", "blob:")):
                    required.add(name.removeprefix("./"))
    for path in (BASE / "vendor").rglob("*"):
        vendor_file = path.suffix in (".css", ".js", ".mjs", ".wasm", ".woff", ".woff2", ".ttf")
        if path.is_file() and ("licenses" in path.parts or vendor_file):
            required.add(path.relative_to(BASE).as_posix())
    for entry in sorted(required):
        path = BASE / entry
        if not entry or entry.startswith("/") or ".." in Path(entry).parts:
            raise RuntimeError("Invalid asset path in this build: " + entry)
        if not path.is_file() or path.is_symlink() or path.resolve() != path:
            raise RuntimeError("Missing or linked application asset: " + entry)
        if Path(entry).parts[0] in ("local", ".git") or path.suffix in (".py", ".sh"):
            raise RuntimeError("Unexpected reference to installer files.")
    return sorted(required)


def install_release():
    web = web_files()
    sources = ["common.py", "fusideo.py", "server.py", "media.py", "transcribe.py"]
    inventory = {
        "version": VERSION,
        "web": {name: digest(BASE / name) for name in web},
        "local": {name: digest(BASE / "local" / name) for name in sources},
    }
    # Generate a native shebang, including on Android where /usr/bin/env is absent.
    python = str(Path(sys.executable).resolve())
    if " " in python or len(python.encode()) > 230:
        raise RuntimeError("Run setup using the system Python package.")
    start_line = f"#!{python} -B\n".encode()
    releases = DATA / "releases"
    releases.mkdir(mode=0o700, parents=True, exist_ok=True)
    temporary = Path(tempfile.mkdtemp(prefix=VERSION + "-", dir=releases))
    try:
        for name in web:
            target = temporary / "web" / name
            target.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(BASE / name, target)
        (temporary / "local").mkdir()
        for name in sources:
            target = temporary / "local" / name
            shutil.copyfile(BASE / "local" / name, target)
            if name == "fusideo.py":
                target.write_bytes(start_line + target.read_bytes())
                target.chmod(0o755)
                inventory["local"][name] = digest(target)
        save_json(temporary / "release.json", inventory)
        inspect_release(temporary)
        if CURRENT.exists():
            try:
                if inspect_release(CURRENT) == inventory:
                    shutil.rmtree(temporary)
                    return CURRENT.resolve()
            except (RuntimeError, ValueError, OSError, KeyError):
                pass  # A damaged installation is repaired by switching to this fresh copy.
        return temporary
    except BaseException:
        shutil.rmtree(temporary, ignore_errors=True)
        raise


def bin_directory(custom):
    if custom:
        return Path(custom).expanduser().resolve()
    if TERMUX and os.environ.get("PREFIX"):
        return Path(os.environ["PREFIX"]) / "bin"
    saved = DATA / "source.json"
    if saved.is_file():
        return Path(json.loads(saved.read_text())["bin"])
    if os.geteuid() == 0:
        return Path("/usr/local/bin")
    return HOME / ".local/bin"


def is_owned(path):
    return path.is_symlink() and Path(os.readlink(path)) == CURRENT / "local" / "fusideo.py"


def reserve_commands(folder):
    names = []
    for name in ("fusideo", "fu", "fum"):
        found = shutil.which(name)
        destination = folder / name
        conflict = None
        if found and not is_owned(Path(found)):
            conflict = found
        if os.path.lexists(destination) and not is_owned(destination):
            conflict = destination
        if conflict:
            if name == "fusideo":
                raise RuntimeError(f"Command name already in use at {conflict}. Choose another --bin-dir or PATH.")
            print(f"Keeping existing command {conflict}. Use fusideo {'menu' if name == 'fum' else 'start'}.")
        else:
            names.append(name)
    return names


def desktop_entry(folder):
    applications = DATA.parent / "applications"
    applications.mkdir(mode=0o755, parents=True, exist_ok=True)
    path = applications / "fusideo-local.desktop"
    if path.is_symlink() or (path.exists() and "X-Fusideo-Installer=true" not in path.read_text().splitlines()):
        print("Keeping the existing desktop file at", path)
        return
    binary = str(folder / "fusideo")
    icon = CURRENT / "web" / "icon-512.png"
    if not icon.exists():
        icon = CURRENT / "web" / "mark.svg"
    if any(ch in binary + str(icon) for ch in ("\r", "\n")):
        print("The installation path cannot be represented in a desktop shortcut.")
        return
    # Quote paths twice where the desktop file format also consumes an escape.
    command = re.sub(r'(["$`\\])', r'\\\1', binary).replace("\\", "\\\\").replace("%", "%%")
    contents = f"""[Desktop Entry]
Type=Application
Version=1.0
Name=Fusideo
Comment=Edit video and audio on this device
Exec="{command}" start
Icon={icon}
Terminal=false
Categories=AudioVideo;AudioVideoEditing;
Keywords=Video;Audio;Editing;Mixing;
StartupNotify=false
X-Fusideo-Installer=true
"""
    with tempfile.NamedTemporaryFile(mode="w", dir=applications, delete=False) as target:
        target.write(contents)
    temporary = Path(target.name)
    try:
        temporary.chmod(0o644)
        os.replace(temporary, path)
    finally:
        temporary.unlink(missing_ok=True)
    print("Applications menu:", path)


def main():
    os.umask(0o077)
    parser = argparse.ArgumentParser()
    parser.add_argument("--bin-dir")
    parser.add_argument("--offline", action="store_true")
    parser.add_argument("--with-ffmpeg", action="store_true")
    parser.add_argument("--no-desktop", action="store_true")
    address_args(parser)
    args = parser.parse_args()
    if sys.version_info < (3, 9):
        raise RuntimeError("Fusideo requires Python 3.9 or later.")
    with control_lock():
        folder = bin_directory(args.bin_dir)
        folder.mkdir(mode=0o755, parents=True, exist_ok=True)
        commands = reserve_commands(folder)
        settings = endpoint(args, read_settings())
        fresh = install_release()
        created = []
        try:
            for name in commands:
                dest = folder / name
                if not is_owned(dest):
                    dest.symlink_to(CURRENT / "local" / "fusideo.py")
                    created.append(dest)
            activate(fresh)
        except BaseException:
            for dest in created:
                dest.unlink(missing_ok=True)
            raise
        saved = DATA / "source.json"
        previous = json.loads(saved.read_text()) if saved.is_file() else {}
        desktop = not TERMUX and not args.no_desktop and previous.get("desktop", True)
        save_json(saved, {"path": str(BASE), "bin": str(folder), "desktop": desktop})
        save_json(CONFIG_FILE, settings)
        print(f"Fusideo v{VERSION} installed for this account. Default URL {display_address(settings)}")
        print(f"Checked {len(inspect_release(fresh)['web'])} local assets.")
        if desktop:
            try:
                desktop_entry(folder)
            except (OSError, ValueError) as error:
                print("Could not add an application menu entry:", error)
        running = active()
        if running and running["release"] != str(fresh):
            print("A previous release is still running. Use fusideo restart when ready to switch.")
    if folder.resolve() not in {Path(entry).resolve() for entry in os.get_exec_path()}:
        if os.environ.get("FUSIDEO_SOURCE_SETUP"):
            print("Your current shell now has the launchers. For other shells add to your profile:")
        else:
            print("Add this line to your shell profile and run it now in this terminal:")
        print(f'export PATH={shlex.quote(str(folder))}:"$PATH"')
        print(f"Immediate launch: {shlex.quote(str(folder / 'fusideo'))} start")
    start = "fu" if "fu" in commands else "fusideo start"
    menu = "fum" if "fum" in commands else "fusideo menu"
    print(f"Open editor: {start}    Launch menu: {menu}    Check installation: fusideo doctor")


if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError, RuntimeError, KeyError) as exc:
        sys.exit(f"Setup failed: {exc}")
