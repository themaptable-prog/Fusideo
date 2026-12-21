"""A read-only HTTP service and a private local control pipe for this user."""

import fcntl
import json
import mimetypes
import os
import select
import shutil
import socket
import subprocess
import sys
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import unquote, urlsplit

from common import (
    BASE, COMMAND_PIPE, RUNTIME, STATE, VERSION, active, inspect_release, save_json,
)

CONTENT_TYPES = {
    ".css": "text/css; charset=utf-8",
    ".html": "text/html; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".wasm": "application/wasm",
    ".webmanifest": "application/manifest+json",
    ".woff2": "font/woff2",
    ".svg": "image/svg+xml",
}


class Files(BaseHTTPRequestHandler):
    server_version = "Fusideo/" + VERSION
    sys_version = ""

    def log_message(self, *args):
        # No request log. A malformed query must never become stored user data.
        pass

    def do_GET(self):
        self.respond(head=False)

    def do_HEAD(self):
        self.respond(head=True)

    def respond(self, head):
        try:
            name = unquote(urlsplit(self.path).path).removeprefix("/") or "index.html"
        except ValueError:
            self.send_error(400)
            return
        # Never join untrusted paths against the user's filesystem.
        path = self.server.assets.get(name)
        if not path or not path.is_file() or path.resolve() != path:
            self.send_error(404)
            return
        try:
            with path.open("rb") as source:
                mime = CONTENT_TYPES.get(path.suffix) or mimetypes.guess_type(name)[0]
                self.send_response(200)
                self.send_header("Content-Type", mime or "application/octet-stream")
                self.send_header("Content-Length", str(os.fstat(source.fileno()).st_size))
                self.send_header("X-Content-Type-Options", "nosniff")
                self.send_header("Cache-Control", "no-cache")
                self.send_header("Referrer-Policy", "no-referrer")
                self.end_headers()
                if not head:
                    shutil.copyfileobj(source, self.wfile)
        except (BrokenPipeError, ConnectionResetError, TimeoutError):
            pass


def serve(listener_fd, ready_fd, lock_fd):
    """Inherit the already-bound socket so two simultaneous launches cannot race."""
    inventory = json.loads((BASE / "release.json").read_text())
    with socket.socket(fileno=listener_fd) as listener, os.fdopen(ready_fd, "w") as ready:
        httpd = ThreadingHTTPServer(listener.getsockname(), Files, bind_and_activate=False)
        httpd.socket.close()
        httpd.socket = listener
        httpd.assets = {name: BASE / "web" / name for name in inventory["web"]}
        stop_fd = os.open(COMMAND_PIPE, os.O_RDWR | os.O_NONBLOCK)
        try:
            ready.write("ready\n")
            ready.flush()
            ready.close()
            with httpd:
                while True:
                    available, _, _ = select.select([listener, stop_fd], [], [])
                    if stop_fd in available:
                        break
                    if listener in available:
                        httpd.handle_request()
        finally:
            os.close(stop_fd)
            os.close(lock_fd)


def spawn(listener, settings):
    inspect_release(BASE)
    COMMAND_PIPE.unlink(missing_ok=True)
    os.mkfifo(COMMAND_PIPE, 0o600)
    with (STATE / "running.lock").open("a") as lock, (STATE / "server.log").open("w") as log:
        fcntl.flock(lock.fileno(), fcntl.LOCK_EX | fcntl.LOCK_NB)
        read_fd, ready_fd = os.pipe()
        fds = (listener.fileno(), ready_fd, lock.fileno())
        with os.fdopen(read_fd, "rb") as pipe:
            try:
                child = subprocess.Popen(
                    [sys.executable, "-B", str(BASE / "local/server.py"), *map(str, fds)],
                    stdin=subprocess.DEVNULL, stdout=log, stderr=log, pass_fds=fds,
                    start_new_session=True, cwd=BASE,
                )
            finally:
                os.close(ready_fd)
            try:
                if not select.select([pipe], [], [], 10)[0] or pipe.readline() != b"ready\n":
                    raise RuntimeError(f"Startup failed. See {STATE / 'server.log'}.")
                state = dict(settings, version=VERSION, release=str(BASE), pid=child.pid)
                save_json(RUNTIME, state)
                return state
            except BaseException:
                if child.poll() is None:
                    child.terminate()
                    child.wait(timeout=5)
                raise


def stop():
    if not active():
        print("Fusideo is stopped.")
        return
    # A process cannot be stopped accidentally via a recycled PID.
    try:
        pipe = os.open(COMMAND_PIPE, os.O_NONBLOCK | os.O_WRONLY)
        try:
            os.write(pipe, b"stop\n")
        finally:
            os.close(pipe)
    except OSError:
        if active():
            raise
    for _ in range(100):
        if not active():
            COMMAND_PIPE.unlink(missing_ok=True)
            RUNTIME.unlink(missing_ok=True)
            print("Fusideo stopped.")
            return
        time.sleep(0.05)
    raise RuntimeError("Stop is still pending. Check fusideo status.")


if __name__ == "__main__":
    serve(*map(int, sys.argv[1:]))
