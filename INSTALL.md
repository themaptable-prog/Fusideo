# Fusideo v0.02 on Debian and Termux

Extract the whole GitHub release or clone the repository. Open a terminal in the directory that contains `index.html` and `setup.sh`. Use the account that will run Fusideo.

```bash
bash setup.sh
```

| Command | Result |
| --- | --- |
| `fu` | Start the editor, or reuse its running service, then open the default browser and print the URL. |
| `fum` | Open the numbered launch menu. Press Enter for the normal launch. |
| `fusideo status` | Show the active and saved addresses. |
| `fusideo stop` | Stop this account’s Fusideo server. |

Desktop Debian also gets a **Fusideo** entry in the applications menu. Use `bash setup.sh --no-desktop` to skip it. Setup keeps the application in the user’s data directory, so you can move the original download after installation.

Debian usually puts the launchers in `~/.local/bin`. On Termux they go into `$PREFIX/bin`. If the launcher folder is missing from your shell’s search path, setup prints the exact line to add to your shell profile. In Bash you can use **`source ./setup.sh`** for installation and immediate use in the current shell. To choose an existing folder on your path, use `bash setup.sh --bin-dir /path/to/bin`. If a short command belongs to another program, setup preserves it. Use `fusideo start` or `fusideo menu` in its place.

## Address and startup options

The default is **http://127.0.0.9:8008/**. The last IPv4 number and the port are both eight above the common development address 127.0.0.1 on port 8000.

Open `fum` and choose **3** to change the saved IP, port or both. Press Enter on a field to keep it. Option **4** sets a temporary address. Option **9** restores the defaults. The menu can also start without a browser, print and copy the current URL, restart, stop and verify the installed files.

| Task | Command |
| --- | --- |
| Set the default while installing | `bash setup.sh --ip 127.0.0.9 --port 8018` |
| Save a new address | `fusideo config --ip 127.0.0.10 --port 8028` |
| Apply saved changes to a running server | `fusideo restart` |
| Start once on a different port | `fu --port 8038` |
| Advance if the requested port is busy | `fu --next-free` |
| Save the available address after launch | `fu --next-free --remember` |
| Start and print the URL in a headless environment | `fu --no-browser` |
| Print the active URL | `fusideo url` |
| Copy it using the available clipboard utility | `fusideo url --copy` |
| Restore the installation defaults | `fusideo config --reset` |

For a one-time change to an already running instance, use `fusideo restart --port 8038`. The normal launch keeps the current instance. A busy address produces a clear message and leaves the other service alone. The interactive menu offers to advance to the next free port. The search tries up to 128 ports starting at your chosen one, ending at 65535.

**Keep the IP and port stable.** Chrome treats a new IP or port as a separate site for offline storage, profiles, file access and service workers. Switch back to the earlier address to use its browser data. Save projects and export important settings before changing addresses.

Prefer a loopback address such as `127.0.0.9`, `127.0.0.1` or `::1` for fully local operation. If WSL port forwarding or Android cannot reach the alias, try `fusideo restart --ip 127.0.0.1 --port 8008 --remember`. On a graphical Linux desktop the launcher uses the default URL handler. On Termux it uses Android’s URL opener. WSL can use `wslview` or Windows Explorer when available. On a headless system open the printed address on the device running the server.

An explicitly selected LAN IP serves the application files over HTTP on that interface. A wildcard such as `0.0.0.0` makes the app available on all IPv4 interfaces and opens the loopback URL locally. Chrome may restrict installation and some editing features on an ordinary HTTP LAN address. Browser editing runs on the device that opens the editor. The server serves an allowlist of installed assets, with no project directory, file uploads, browser-triggered commands or media-processing endpoint.

## Offline use and updates

The launcher requires Python 3.9 or newer. Setup uses `apt-get` on Debian or `pkg` on Termux to install missing packages. Optional FFmpeg jobs require both `ffmpeg` and `ffprobe`. Installation of missing packages needs a connection to the package repositories.

- Run `bash setup.sh --offline` to use preinstalled Python and packaged assets. Setup reports missing dependencies before proceeding.
- Run `fusideo doctor` to check the local files and optional processing tools. This checks the on-disk installation. Browser caches and the availability of your media are separate.
- For offline browser use, start with `fu` and install the app in Chrome. Once the local runtime and dependencies are installed, you can still run `fu` with no internet connection, even after clearing Chrome’s cache.
- To update from a refreshed local clone, run `fusideo update`. For a new extracted release, run `fusideo update /path/to/new/release`. These commands install from disk. A running service continues using its version until you choose `fusideo restart`.
- `fusideo rollback` selects the previous installation. Restart after the switch. Reload the browser and accept the app’s pending update if prompted.
- If Android suspends Termux, reopen it and run `fu` again. For command-line batches, use `--resume` with the same inputs, options and destination.

## Optional local FFmpeg jobs

Install the command-line tools by running `bash setup.sh --with-ffmpeg`. If everything is already installed, use `bash setup.sh --offline --with-ffmpeg`. These commands operate directly on files accessible to the current account, independently of the editor window.

```bash
fusideo media probe "take 1.mov"
fusideo media verify "take 1.mov"
fusideo media proxy ./footage --recursive --out ./proxies --resume
fusideo media convert ./footage --width 1920 --crf 20 --out ./delivery
fusideo media thumbnail ./footage --time 2.5 --out ./covers
fusideo media audio "take 1.mov" "take 2.mov" --out ./sound
fusideo media normalise ./sound --lufs -16 --out ./balanced
```

- **Probe** prints one JSON object per file. **Verify** decodes audio and video to check for errors.
- **Proxy** and **convert** create H.264 MP4 with AAC when audio is present. Maximum widths default to 960 and 1920 pixels respectively. Both preserve the image aspect and avoid upscaling.
- **Thumbnail** takes a JPEG at a time in seconds. Choose a time within each source.
- **Audio** extracts a 48 kHz 24-bit WAV. **Normalise** uses a single-pass loudness adjustment to a target in LUFS.
- Pass one or more filenames or folders. Folder jobs scan common video and audio extensions. `--recursive` preserves subfolders and skips symbolic links, hidden files and the output directory. Use a separate destination.
- Outputs are checked and existing files are protected. `--resume` skips outputs previously completed with matching command, input path, size, modification time and recorded output statistics. The batch reports failed files and returns a nonzero exit code if any job failed.

## Optional local transcription

Choose PocketSphinx for US English or whisper.cpp for other languages. Both paths need FFmpeg and a locally installed engine. The following example uses a whisper.cpp model on the same device as the source media.

```bash
fusideo transcribe "take 1.mov" --model /path/to/ggml-base.en.bin
```

Import the resulting SRT into Fusideo. Use `fusideo transcribe --help` for options or see [Local transcription](local/TRANSCRIBE.md) for engine and model setup.

## Local paths

| Contents | Default path |
| --- | --- |
| Launch preferences | `~/.config/fusideo/launch.json` |
| Installed application versions and source location | `~/.local/share/fusideo/` |
| Debian desktop entry | `~/.local/share/applications/fusideo-local.desktop` |
| Running service, local server errors and completed-job records | `~/.local/state/fusideo/` |

The corresponding XDG configuration, data and state locations take precedence when set. Browser project files, profiles and autosaves are managed separately.
