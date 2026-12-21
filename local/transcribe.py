"""Generate timed subtitle files using local media, FFmpeg and whisper.cpp."""

import argparse
import os
from pathlib import Path
import re
import shutil
import subprocess
import tempfile


def _run(argv, action):
    status = subprocess.run(argv, stdin=subprocess.DEVNULL, check=False).returncode
    if status:
        raise RuntimeError(f"{action} failed with exit code {status}.")


def _store_captions(captions, output):
    if not captions.is_file():
        raise RuntimeError("whisper-cli returned without writing captions. Check the selected speech model.")
    data = captions.read_bytes()
    if not re.search(rb"\d+:\d\d:\d\d[,.]\d{3}\s+-->\s+\d+:\d\d:\d\d[,.]\d{3}", data):
        raise RuntimeError("No timed speech detected. Check the audio stream and model language.")
    # Exclusive creation works even on Android storage without hard-link support.
    with output.open("xb") as target:
        try:
            target.write(data)
            target.flush()
            os.fsync(target.fileno())
        except BaseException:
            output.unlink(missing_ok=True)
            raise


def _english(wav, target, limit):
    """Bound recognition memory by using short sections split near a quiet point."""
    import sys
    import wave
    from array import array

    folder = Path.home() / ".local/share/fusideo/speech"
    if folder.is_dir():
        sys.path.append(str(folder))
    try:
        from pocketsphinx import Decoder
    except ImportError as error:
        raise RuntimeError(
            'Install English recognition with python3 -m pip install --only-binary=:all: --no-deps '
            '--target "$HOME/.local/share/fusideo/speech" pocketsphinx==5.0.4'
        ) from error
    decoder = Decoder()
    webvtt = target.suffix == ".vtt"

    def stamp(value):
        whole, milliseconds = divmod(round(1000 * value), 1000)
        hours, rest = divmod(whole, 3600)
        minutes, seconds = divmod(rest, 60)
        mark = "." if webvtt else ","
        return f"{hours:02}:{minutes:02}:{seconds:02}{mark}{milliseconds:03}"

    with wave.open(str(wav), "rb") as stream, target.open("w", encoding="utf-8") as out:
        if webvtt:
            out.write("WEBVTT\n\n")
        clock = stream.getframerate()
        count = 0

        def emit(words):
            nonlocal count
            if not words:
                return
            count += 1
            text = " ".join(w[2] for w in words)
            out.write(f"{count}\n{stamp(words[0][0])} --> {stamp(words[-1][1])}\n{text}\n\n")
            words.clear()

        while stream.tell() < stream.getnframes():
            offset = stream.tell()
            data = stream.readframes(clock * 20)
            if not data:
                break
            if stream.tell() < stream.getnframes():
                samples = array("h", data)
                hop = clock // 10
                cut = min(range(16 * clock, len(samples), hop),
                          key=lambda pos: sum(abs(x) for x in samples[pos:pos+hop:4]))
                cut += hop // 2
                stream.setpos(offset + cut)
                data = data[:cut * 2]
            decoder.start_utt()
            decoder.process_raw(data, False, True)
            decoder.end_utt()
            words = []
            for seg in decoder.seg() or ():
                if seg.word.startswith(("<", "[")):
                    continue
                word = re.sub(r"\(\d+\)$", "", seg.word)
                start = offset / clock + seg.start_frame / 100
                end = offset / clock + (seg.end_frame + 1) / 100
                if words and (start - words[-1][1] > .65 or end - words[0][0] > 6
                              or (limit and sum(len(w[2]) + 1 for w in words) + len(word) > limit)):
                    emit(words)
                words.append((start, end, word))
            emit(words)


def transcribe_cli(arguments):
    parser = argparse.ArgumentParser(
        prog="fusideo transcribe",
        description="Generate SRT or WebVTT using local whisper.cpp or PocketSphinx."
    )
    parser.add_argument("source", type=Path, help="input audio or video file")
    parser.add_argument("--english", action="store_true", help="use PocketSphinx for US English instead of whisper.cpp")
    parser.add_argument("--model", "-m", type=Path, default=os.environ.get("FUSIDEO_WHISPER_MODEL"),
                        help="local GGML .bin file (or set FUSIDEO_WHISPER_MODEL)")
    parser.add_argument("--engine", default=os.environ.get("FUSIDEO_WHISPER_CLI", "whisper-cli"),
                        help="path to the whisper.cpp executable")
    parser.add_argument("--output", "-o", type=Path, help="new .srt or .vtt file beside the source by default")
    parser.add_argument("--language", "-l", default=None, help="spoken language code or auto")
    parser.add_argument("--stream", type=int, default=0, help="audio stream index, starting at zero")
    parser.add_argument("--threads", type=int, default=min(4, os.cpu_count() or 1))
    parser.add_argument("--max-length", type=int, default=72, help="target maximum characters per cue")
    parser.add_argument("--translate", action="store_true", help="translate to English with a multilingual model")
    args = parser.parse_args(arguments)
    if args.english and (args.translate or args.language not in (None, "en")):
        parser.error("select a multilingual Whisper model for other languages or translation")
    if not args.english and not args.model:
        parser.error("pass --model with a local GGML file or set FUSIDEO_WHISPER_MODEL")
    source = args.source.expanduser().resolve()
    model = None if args.english else args.model.expanduser().resolve()
    for path in ([source, model] if model else [source]):
        if not path.is_file():
            raise ValueError(f"Choose a local file that exists: {path}")
    output = args.output.expanduser().absolute() if args.output else source.with_suffix(".srt")
    suffix = output.suffix.lower()
    if suffix not in {".srt", ".vtt"}:
        parser.error("choose an output ending in .srt or .vtt")
    if output.exists() or output.is_symlink():
        raise FileExistsError(f"Choose a new output path. {output} already exists.")
    if not output.parent.is_dir():
        raise ValueError(f"Choose an existing destination folder: {output.parent}")
    if args.stream < 0 or not 1 <= args.threads <= 256 or not 0 <= args.max_length <= 1000:
        parser.error("use stream 0 or higher, 1–256 threads and a cue length from 0 to 1000")
    language = args.language or ("en" if model is None or ".en." in model.name or ".en-" in model.name else "auto")
    if not re.fullmatch("[a-z]{2,3}|auto", language):
        parser.error("supply a language code such as en or es, or use auto")
    ffmpeg = shutil.which("ffmpeg")
    engine = shutil.which(os.path.expanduser(args.engine))
    if not ffmpeg:
        raise RuntimeError("Install FFmpeg using the Fusideo media tools option first.")
    if not args.english and not engine:
        raise RuntimeError("Install whisper.cpp or set --engine to its local whisper-cli executable.")

    with tempfile.TemporaryDirectory(prefix="fusideo-speech-") as temporary:
        wav = Path(temporary) / "speech.wav"
        stem = Path(temporary) / "captions"
        _run([ffmpeg, "-nostdin", "-hide_banner", "-loglevel", "error", "-xerror",
              "-protocol_whitelist", "file,pipe", "-i", str(source), "-map", f"0:a:{args.stream}",
              "-ac", "1", "-ar", "16000", "-c:a", "pcm_s16le", str(wav)], "Audio conversion")
        if args.english:
            _english(wav, stem.with_suffix(suffix), args.max_length)
        else:
            command = [engine, "-m", str(model), "-f", str(wav), "-l", language, "-t", str(args.threads),
                       "-ml", str(args.max_length), "-of", str(stem), "-osrt" if suffix == ".srt" else "-ovtt"]
            if args.translate:
                command.append("-tr")
            _run(command, "Speech recognition")
        _store_captions(stem.with_suffix(suffix), output)
    print(f"Captions saved to {output}")
    print("In Fusideo choose Transcript → Import SRT / VTT, then review the timing and words.")
    return 0


if __name__ == "__main__":
    import sys
    try:
        raise SystemExit(transcribe_cli(sys.argv[1:]))
    except (OSError, ValueError, RuntimeError) as error:
        raise SystemExit(str(error)) from error
