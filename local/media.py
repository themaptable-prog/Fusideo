"""Optional same-device FFmpeg jobs. These commands have no HTTP endpoint."""

import argparse
import hashlib
import json
import math
import os
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

from common import STATE, save_json

EXTENSIONS = {"proxy": "mp4", "convert": "mp4", "audio": "wav", "thumbnail": "jpg", "normalise": "wav"}
LOCAL = ["-protocol_whitelist", "file,pipe"]
VIDEO = set(".avi .flv .m4v .mkv .mov .mp4 .mpeg .mpg .m2ts .mts .ts .webm .wmv .3gp .ogv .mxf".split())
AUDIO = set(".aac .aif .aiff .alac .flac .m4a .mp3 .ogg .oga .opus .wav .wma".split())


def folder_inputs(source, args):
    extensions = VIDEO if args.job in ("convert", "proxy", "thumbnail") else VIDEO | AUDIO
    target = getattr(args, "out", None)
    if target == source:
        raise ValueError("Choose a separate output folder.")
    for folder, children, files in os.walk(source):
        current = Path(folder)
        children[:] = sorted(
            name for name in children if args.recursive and not name.startswith(".")
            and current / name != target and not (current / name).is_symlink()
        )
        for name in sorted(files):
            path = current / name
            if name.startswith(".") or path.is_symlink() or not path.is_file():
                continue
            if path.suffix.lower() in extensions:
                yield path


def expand_inputs(args):
    for value in args.sources:
        source = value.expanduser().resolve()
        if source.is_file():
            yield source, Path(source.stem)
        elif source.is_dir():
            prefix = Path(source.name) if len(args.sources) > 1 else Path()
            found = False
            for path in folder_inputs(source, args):
                # Include the old extension when a folder contains e.g. take.wav and take.mp3.
                found = True
                yield path, prefix / path.relative_to(source)
            if not found:
                raise ValueError("No matching media in " + str(source))
        else:
            raise ValueError("Choose a local file or folder: " + str(value))


def probe(path):
    cmd = ["ffprobe", "-v", "error", *LOCAL, "-show_streams", "-show_format", "-of", "json", str(path)]
    data = json.loads(subprocess.check_output(cmd))
    if not data.get("streams"):
        raise ValueError("No media stream found.")
    return data


def command(args, source):
    cmd = ["ffmpeg", "-nostdin", "-hide_banner", "-v", "error", "-xerror", *LOCAL]
    if args.job == "thumbnail":
        cmd += ["-ss", str(args.time)]
    cmd += ["-i", str(source)]
    if args.job in ("proxy", "convert"):
        limit = args.width or (960 if args.job == "proxy" else 1920)
        cmd += ["-map", "0:v:0", "-map", "0:a:0?", "-vf", f"scale=trunc(min(iw\\,{limit})/2)*2:-2",
                "-c:v", "libx264", "-preset", "veryfast", "-crf", str(args.crf or (26 if args.job == "proxy" else 20)),
                "-pix_fmt", "yuv420p", "-c:a", "aac", "-movflags", "+faststart"]
    elif args.job in ("audio", "normalise"):
        cmd += ["-map", "0:a:0", "-c:a", "pcm_s24le", "-ar", "48000"]
        if args.job == "normalise":
            cmd += ["-af", f"loudnorm=I={args.lufs}:TP=-1.5:LRA=11"]
    elif args.job == "thumbnail":
        cmd += ["-map", "0:v:0", "-frames:v", "1", "-q:v", "2", "-update", "1"]
    elif args.job == "verify":
        cmd += ["-map", "0:v?", "-map", "0:a?", "-f", "null", "-"]
    return cmd


def identity(path):
    info = path.stat()
    return [info.st_size, info.st_mtime_ns]


def render(args, source, dest):
    cmd = command(args, source)
    fingerprint = hashlib.sha256(json.dumps([cmd, identity(source), str(dest)]).encode()).hexdigest()
    marker = STATE / "completed" / (fingerprint + ".json")
    if dest.exists():
        if args.resume and marker.is_file() and json.loads(marker.read_text()) == identity(dest):
            probe(dest)
            print(f"Already complete: {dest}")
            return
        raise FileExistsError(f"Output already exists: {dest}. Choose another folder.")
    if args.job == "thumbnail" and args.time:
        details = probe(source)
        track = next((item for item in details["streams"] if item.get("codec_type") == "video"), None)
        if not track:
            raise ValueError("This file has no picture stream.")
        duration = track.get("duration") or details.get("format", {}).get("duration")
        if duration and duration != "N/A" and args.time >= float(duration):
            raise ValueError(f"Time {args.time:g}s is outside this {float(duration):g}s video.")
    handle, name = tempfile.mkstemp(suffix=dest.suffix, prefix=".fusideo-", dir=dest.parent)
    os.close(handle)
    partial = Path(name)
    try:
        subprocess.run([*cmd, "-y", str(partial)], check=True)
        if partial.stat().st_size == 0:
            raise ValueError("No frames produced. Check the source duration and requested time.")
        probe(partial)
        # Reserve the destination exclusively, including on Android shared storage
        # where hard links are unavailable. Only replace our own reservation.
        with dest.open("xb") as placeholder:
            if not os.path.samestat(os.fstat(placeholder.fileno()), dest.stat()):
                raise RuntimeError("Another job changed the output path.")
            try:
                os.replace(partial, dest)
            except BaseException:
                if dest.exists() and os.path.samestat(os.fstat(placeholder.fileno()), dest.stat()):
                    dest.unlink()
                raise
        save_json(marker, identity(dest))
        print(f"Saved {dest}")
    finally:
        partial.unlink(missing_ok=True)


def media_cli(arguments):
    parser = argparse.ArgumentParser(prog="fusideo media", description="Local FFmpeg batch jobs")
    tasks = parser.add_subparsers(dest="job", required=True)
    for job in ["probe", "verify", *EXTENSIONS]:
        task = tasks.add_parser(job)
        task.add_argument("sources", nargs="+", type=Path, help="files or local folders")
        task.add_argument("--recursive", "-r", action="store_true", help="include subfolders")
        if job in EXTENSIONS:
            task.add_argument("--out", type=Path, required=True, help="output folder")
            task.add_argument("--resume", action="store_true", help="skip previously verified outputs")
        if job in ("proxy", "convert"):
            task.add_argument("--width", type=int, help="maximum width, preserves aspect")
            task.add_argument("--crf", type=int, help="H.264 quality factor, 1 to 51")
        if job == "thumbnail":
            task.add_argument("--time", type=float, default=0, help="seconds into each source")
        if job == "normalise":
            task.add_argument("--lufs", type=float, default=-16, help="single-pass loudness target")
    args = parser.parse_args(arguments)
    if args.job in ("proxy", "convert"):
        if args.width is not None and not 2 <= args.width <= 16384:
            parser.error("Width must be between 2 and 16384.")
        if args.crf is not None and not 1 <= args.crf <= 51:
            parser.error("CRF must be between 1 and 51.")
    if args.job == "thumbnail" and (not math.isfinite(args.time) or args.time < 0):
        parser.error("Enter a non-negative time in seconds.")
    if args.job == "normalise" and not -70 <= args.lufs <= -5:
        parser.error("Enter a loudness target between -70 and -5 LUFS.")
    if not shutil.which("ffmpeg") or not shutil.which("ffprobe"):
        raise RuntimeError("Install the optional tools with bash setup.sh --with-ffmpeg.")
    if args.job in EXTENSIONS:
        args.out = args.out.expanduser().resolve()
        args.out.mkdir(parents=True, exist_ok=True)
    jobs = list(expand_inputs(args))
    failures = 0
    for source, relative in jobs:
        try:
            if args.job == "probe":
                print(json.dumps(probe(source), ensure_ascii=False))
            elif args.job == "verify":
                subprocess.run(command(args, source), check=True)
                print(f"Decoded {source}")
            else:
                dest = args.out / relative.parent / f"{relative.name}-{args.job}.{EXTENSIONS[args.job]}"
                if not dest.parent.resolve().is_relative_to(args.out):
                    raise RuntimeError("An output subfolder points outside the chosen destination.")
                dest.parent.mkdir(parents=True, exist_ok=True)
                render(args, source, dest)
        except (OSError, ValueError, RuntimeError, subprocess.CalledProcessError) as error:
            failures += 1
            print(f"Failed {source}: {error}", file=sys.stderr)
    if len(jobs) > 1:
        print(f"{len(jobs) - failures} of {len(jobs)} jobs complete.", file=sys.stderr)
    return 1 if failures else 0
