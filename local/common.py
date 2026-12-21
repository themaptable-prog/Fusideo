"""Local Fusideo state, file inventory and launch defaults."""

import argparse
import contextlib
import fcntl
import hashlib
import ipaddress
import json
import os
import tempfile
from pathlib import Path

VERSION = "0.02"
BASE = Path(__file__).resolve().parent.parent
HOME = Path.home()
DATA = Path(os.environ.get("XDG_DATA_HOME") or HOME / ".local/share") / "fusideo"
STATE = Path(os.environ.get("XDG_STATE_HOME") or HOME / ".local/state") / "fusideo"
CONFIG = Path(os.environ.get("XDG_CONFIG_HOME") or HOME / ".config") / "fusideo"
CONFIG_FILE = CONFIG / "launch.json"
RUNTIME = STATE / "active.json"
COMMAND_PIPE = STATE / "stop.pipe"
CURRENT = DATA / "current"
PREVIOUS = DATA / "previous"
TERMUX = bool(os.environ.get("TERMUX_VERSION")) or "com.termux" in os.environ.get("PREFIX", "")
DEFAULT = {"ip": "127.0.0.9", "port": 8008}


def ip_address(value):
    if value.lower() == "localhost":
        return "127.0.0.1"
    try:
        ip = ipaddress.ip_address(value.strip("[]"))
        if ip.is_multicast or "%" in str(ip):
            raise ValueError()
        return str(ip)
    except ValueError as error:
        raise argparse.ArgumentTypeError("Enter a local IPv4 or IPv6 address.") from error


def port_number(value):
    try:
        number = int(value)
        if 1 <= number <= 65535:
            return number
    except (ValueError, TypeError):
        pass
    raise argparse.ArgumentTypeError("Enter a port between 1 and 65535.")


def address_args(parser):
    parser.add_argument("--ip", "--host", type=ip_address, help="numeric IP address or localhost")
    parser.add_argument("--port", type=port_number, help="port from 1 to 65535")


def read_settings():
    if not CONFIG_FILE.exists():
        return DEFAULT.copy()
    try:
        data = json.loads(CONFIG_FILE.read_text())
        return {"ip": ip_address(data["ip"]), "port": port_number(data["port"])}
    except (ValueError, KeyError, TypeError, AttributeError, argparse.ArgumentTypeError) as error:
        raise RuntimeError("Invalid address settings. Run fusideo config --reset.") from error


def endpoint(args, original):
    return {"ip": args.ip or original["ip"], "port": args.port or original["port"]}


def url(ip, port):
    addr = ipaddress.ip_address(ip)
    if addr.is_unspecified:
        ip = "::1" if addr.version == 6 else "127.0.0.1"
    if addr.version == 6:
        ip = "[" + ip + "]"
    return f"http://{ip}:{port}/"


def display_address(settings):
    return url(settings["ip"], settings["port"])


def save_json(path, data):
    path.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(mode="w", dir=path.parent, delete=False) as output:
        temporary = Path(output.name)
        try:
            json.dump(data, output, indent=2)
            output.write("\n")
            output.flush()
            os.fsync(output.fileno())
            os.replace(temporary, path)
        finally:
            temporary.unlink(missing_ok=True)


@contextlib.contextmanager
def control_lock():
    """Serialise start, stop, configuration writes and release switches."""
    STATE.mkdir(mode=0o700, parents=True, exist_ok=True)
    with (STATE / "commands.lock").open("a") as handle:
        fcntl.flock(handle.fileno(), fcntl.LOCK_EX)
        yield


def active():
    """A lock held by the server prevents stale process IDs after a crash."""
    if not RUNTIME.exists():
        return None
    with (STATE / "running.lock").open("a") as handle:
        try:
            fcntl.flock(handle.fileno(), fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            return json.loads(RUNTIME.read_text())
    return None


def digest(path):
    checksum = hashlib.sha256()
    with path.open("rb") as handle:
        for part in iter(lambda: handle.read(262144), b""):
            checksum.update(part)
    return checksum.hexdigest()


def inspect_release(root):
    """Check the on-disk build without accessing the network."""
    inventory = json.loads((root / "release.json").read_text())
    issues = []
    for subdir in ("web", "local"):
        for name, expected in inventory[subdir].items():
            path = root / subdir / name
            if not path.is_file() or path.is_symlink() or digest(path) != expected:
                issues.append(name)
    if issues:
        raise RuntimeError("Missing or damaged files: " + ", ".join(issues) + ". Run setup again.")
    return inventory


def activate(release):
    """Atomically switch the launcher. Existing servers keep using their own build."""
    if CURRENT.exists() and CURRENT.resolve() == release:
        return
    link = DATA / ".activate"
    link.unlink(missing_ok=True)
    if CURRENT.exists():
        link.symlink_to(CURRENT.resolve())
        os.replace(link, PREVIOUS)
    link.symlink_to(release)
    os.replace(link, CURRENT)
