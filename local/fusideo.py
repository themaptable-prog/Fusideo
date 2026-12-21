"""fu starts the editor. fum opens an interactive launch menu."""

import argparse
import errno
import ipaddress
import json
import os
import shutil
import socket
import subprocess
import sys
from pathlib import Path

from common import (
    BASE, CONFIG_FILE, DATA, DEFAULT, PREVIOUS, TERMUX, VERSION, activate, active,
    address_args, control_lock, display_address, endpoint, inspect_release, ip_address,
    port_number, read_settings, save_json,
)
from server import spawn, stop


def open_browser(address):
    """Pass the numeric URL as one argument, never through a shell."""
    if TERMUX:
        commands = [["termux-open-url"], ["am", "start", "-a", "android.intent.action.VIEW", "-d"]]
    elif os.environ.get("WSL_INTEROP") or os.environ.get("WSL_DISTRO_NAME"):
        commands = [["wslview"], ["explorer.exe"], ["xdg-open"]]
    elif os.environ.get("DISPLAY") or os.environ.get("WAYLAND_DISPLAY"):
        commands = [["xdg-open"], ["gio", "open"], ["sensible-browser"]]
    else:
        commands = []
    for command in commands:
        if not shutil.which(command[0]):
            continue
        try:
            process = subprocess.Popen(
                [*command, address], stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL, start_new_session=True,
            )
            if process.wait(timeout=0.7) == 0 or command[0] == "explorer.exe":
                return
        except subprocess.TimeoutExpired:
            return  # The browser may keep this command alive until the window closes.
        except OSError:
            continue
    print("Open the URL above in a browser on this device.")


def print_url(copy=False):
    state = active()
    if not state:
        print("Stopped. Start with fu. Default URL:", display_address(read_settings()))
        return
    address = display_address(state)
    print(address)
    if not copy:
        return
    for command in [["termux-clipboard-set"], ["wl-copy"], ["xclip", "-selection", "clipboard"],
                    ["xsel", "--clipboard", "--input"], ["clip.exe"]]:
        if shutil.which(command[0]):
            try:
                result = subprocess.run(command, input=address.encode(), timeout=4, stderr=subprocess.DEVNULL)
                if result.returncode == 0:
                    print("Copied to the clipboard.")
                    return
            except (OSError, subprocess.TimeoutExpired):
                pass
    print("Select the URL above to copy it.")


def bind(settings, scan=False):
    host, port = settings["ip"], settings["port"]
    family = socket.AF_INET6 if ":" in host else socket.AF_INET
    for candidate in range(port, min(65536, port + (128 if scan else 1))):
        sock = socket.socket(family, socket.SOCK_STREAM)
        try:
            sock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
            if family == socket.AF_INET6:
                sock.setsockopt(socket.IPPROTO_IPV6, socket.IPV6_V6ONLY, 1)
            sock.bind((host, candidate))
            sock.listen(64)
            return sock
        except OSError as error:
            sock.close()
            if error.errno == errno.EADDRINUSE and scan:
                continue
            raise
    raise RuntimeError("No available port in the requested range. Choose a different starting port.")


def launch(settings, scan, interactive):
    if not ipaddress.ip_address(settings["ip"]).is_loopback:
        print("Serving application assets on the selected interface. Chrome may restrict "
              "installation, folder access and codecs on a LAN HTTP address.")
    try:
        listener = bind(settings, scan)
    except OSError as error:
        if error.errno == errno.EADDRNOTAVAIL and TERMUX and settings["ip"] == DEFAULT["ip"]:
            print("Using 127.0.0.1 on this device. The requested loopback alias was unavailable.")
            return launch(dict(settings, ip="127.0.0.1"), scan, interactive)
        if error.errno != errno.EADDRINUSE:
            raise
        print("Address in use:", display_address(settings))
        if interactive and ask_yes("Try the next free port for this launch?"):
            return launch(settings, True, False)
        raise RuntimeError("Use fu --next-free or fum to select another port.")
    with listener:
        port = listener.getsockname()[1]
        if port != settings["port"]:
            print(f"Temporary port {port}. Browser storage is separate for each IP and port.")
        return spawn(listener, dict(settings, port=port))


def start(args, interactive=False):
    with control_lock():
        requested = endpoint(args, read_settings())
        current = active()
        if current and args.command == "restart":
            stop()
            current = None
        if current:
            if (args.ip and args.ip != current["ip"]) or (args.port and args.port != current["port"]):
                raise RuntimeError(f"Already running at {display_address(current)}. "
                                   "Use fusideo restart with the desired address.")
            print(f"Fusideo v{current['version']} is already running.")
            if current["release"] != str(BASE):
                print("A newer local installation is available. Use fusideo restart to switch.")
        else:
            current = launch(requested, args.next_free, interactive)
        if args.remember:
            save_json(CONFIG_FILE, {key: current[key] for key in DEFAULT})
        address = display_address(current)
        print(address, flush=True)
    if not args.no_browser:
        open_browser(address)


def status():
    state = active()
    if state:
        print(f"Running v{state['version']} on {state['ip']} port {state['port']} · {display_address(state)}")
        if state["release"] != str(BASE):
            print("An installed release is waiting for restart.")
    else:
        print("Stopped")
    saved = read_settings()
    print(f"Default IP {saved['ip']} · port {saved['port']}")


def doctor():
    print(f"Fusideo v{VERSION} · Python {sys.version.split()[0]} · {'Termux' if TERMUX else 'Linux'}")
    print("Launch settings:", CONFIG_FILE)
    print("Active installation:", BASE)
    inventory = inspect_release(BASE)
    print(f"Verified {len(inventory['web'])} offline web assets and {len(inventory['local'])} launcher files.")
    for exe in ("ffprobe", "ffmpeg"):
        print(exe, shutil.which(exe) or "optional · install with bash setup.sh --with-ffmpeg")
    print("whisper-cli", shutil.which("whisper-cli") or "optional · see local/TRANSCRIBE.md in the release")
    print("Browser cache and linked media are checked inside the editor.")
    status()


def switch_back():
    with control_lock():
        if not PREVIOUS.is_symlink() or not PREVIOUS.exists():
            raise RuntimeError("No previous release is available.")
        target = PREVIOUS.resolve()
        inventory = inspect_release(target)
        activate(target)
        print("Switched to v" + inventory["version"] + ". Start again or run fusideo restart.")


def configure(args):
    with control_lock():
        if args.reset:
            saved = DEFAULT.copy()
        elif args.ip or args.port:
            saved = endpoint(args, read_settings())
        else:
            status()
            return
        save_json(CONFIG_FILE, saved)
        print(f"Saved IP {saved['ip']} · port {saved['port']} · {display_address(saved)}")
        print("Changing address selects separate browser storage. Restore the old address to use its profiles.")
        if active():
            print("The new address takes effect on the next restart.")


def ask_yes(prompt):
    return input(prompt + " [y/N] ").strip().lower() in ("y", "yes")


def enter_address(args):
    saved = read_settings()
    host = input(f"IP [{saved['ip']}]: ").strip()
    port = input(f"Port [{saved['port']}]: ").strip()
    args.ip = ip_address(host) if host else saved["ip"]
    args.port = port_number(port) if port else saved["port"]


def menu():
    while True:
        print(f"\nFusideo v{VERSION}  ·  Launch menu")
        try:
            status()
        except RuntimeError as error:
            print(error)
        print("  1  Open in browser       2  Start without browser\n"
              "  3  Set default IP/port   4  Launch once at another address\n"
              "  5  Show and copy URL     6  Restart and open\n"
              "  7  Stop server           8  Verify offline files and tools\n"
              "  9  Restore defaults      0  Exit menu")
        choice = input("Choose [1]: ").strip() or "1"
        if choice.lower() in ("0", "q", "quit"):
            return
        args = argparse.Namespace(command="start", ip=None, port=None, remember=False,
                                  no_browser=(choice == "2"), next_free=False, reset=False)
        try:
            if choice in ("1", "2", "4", "6"):
                if choice == "4":
                    enter_address(args)
                    if active():
                        if not ask_yes("Restart the running server for this one launch?"):
                            continue
                        args.command = "restart"
                if choice == "6":
                    args.command = "restart"
                start(args, interactive=True)
                return
            if choice in ("3", "9"):
                if choice == "3":
                    enter_address(args)
                else:
                    args.reset = True
                configure(args)
                if active() and ask_yes("Restart and open at the saved address now?"):
                    args.command = "restart"
                    start(args, interactive=True)
                    return
            elif choice == "5":
                print_url(copy=True)
            elif choice == "7":
                with control_lock():
                    stop()
            elif choice == "8":
                doctor()
            else:
                print("Enter one of the numbered options.")
        except (OSError, RuntimeError, argparse.ArgumentTypeError) as error:
            print(error)


def update(source):
    origin = json.loads((DATA / "source.json").read_text())
    installer = Path(source or origin["path"]).expanduser().resolve() / "setup.sh"
    if not installer.is_file():
        raise RuntimeError("Extract the new release. Run fusideo update /path/to/release")
    os.execvp("bash", ["bash", str(installer), "--offline", "--bin-dir", origin["bin"]])


def main():
    os.umask(0o077)
    command_line = sys.argv[1:]
    command_name = Path(sys.argv[0]).name
    if command_name in ("fu", "fum"):
        command_line.insert(0, "start" if command_name == "fu" else "menu")
    if not command_line:
        command_line.append("start")
    if command_line[0] == "media":
        from media import media_cli
        return media_cli(command_line[1:])
    if command_line[0] == "transcribe":
        from transcribe import transcribe_cli
        return transcribe_cli(command_line[1:])
    parser = argparse.ArgumentParser(prog="fusideo", description="Fusideo local editor")
    parser.add_argument("--version", action="version", version="Fusideo " + VERSION)
    tasks = parser.add_subparsers(dest="command")
    for name in ("start", "restart"):
        launch_parser = tasks.add_parser(name)
        address_args(launch_parser)
        launch_parser.add_argument("--no-browser", action="store_true", help="serve and print the URL")
        launch_parser.add_argument("--next-free", action="store_true", help="advance up to 127 ports if busy")
        launch_parser.add_argument("--remember", action="store_true", help="save the actual address")
    config = tasks.add_parser("config", help="show or change saved launch options")
    address_args(config)
    config.add_argument("--reset", action="store_true", help="restore 127.0.0.9:8008")
    tasks.add_parser("menu", help="interactive launch options")
    tasks.add_parser("status")
    tasks.add_parser("stop")
    tasks.add_parser("url").add_argument("--copy", action="store_true")
    tasks.add_parser("doctor", help="check offline application files and local dependencies")
    tasks.add_parser("update", help="install from an extracted update or refreshed clone").add_argument("folder", nargs="?")
    tasks.add_parser("rollback", help="switch to the previous installation")
    tasks.add_parser("media", help="offline FFmpeg jobs, see fusideo media --help")
    tasks.add_parser("transcribe", help="offline speech transcription, see fusideo transcribe --help")
    args = parser.parse_args(command_line)
    if args.command in ("start", "restart"):
        start(args)
    elif args.command == "config":
        configure(args)
    elif args.command == "url":
        print_url(args.copy)
    elif args.command == "stop":
        with control_lock():
            stop()
    elif args.command == "update":
        update(args.folder)
    else:
        {"menu": menu, "status": status, "doctor": doctor, "rollback": switch_back}[args.command]()


if __name__ == "__main__":
    try:
        sys.exit(main())
    except (KeyboardInterrupt, EOFError):
        print()
    except (OSError, ValueError, RuntimeError, argparse.ArgumentTypeError, KeyError) as exc:
        sys.exit(f"Fusideo: {exc}")
