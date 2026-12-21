# Offline captions

The optional speech command runs on the same machine as the source file. Choose a local speech engine below. Initial package and model downloads require a connection or a local copy. The recognition step runs offline.

## From the editor

1. Install the command-line tools from the extracted release with `bash setup.sh --with-ffmpeg`. Set up one of the engines below.
2. Open **Transcript → Transcribe offline** in Fusideo. Select a dialogue track or use the current mix. The export follows the entire project clock so caption times match your edit. Check clip mute settings, then choose **Save speech WAV**.
3. Open a terminal in the folder containing the saved WAV. Use the example for your engine below. Check the filename if the browser added a number to it.
4. Choose **Transcript → Import SRT / VTT** and select the resulting captions. Play the recording and correct the wording and timing. Use **SRT** or **WebVTT** to save the reviewed text.

On Android, allow Termux to read shared files with `termux-setup-storage` if needed. Its downloads folder is usually `~/storage/downloads`.

## English with PocketSphinx

For Debian with a compatible Python 3 binary wheel, install the recogniser and its US English model under your home directory. Use the same Python interpreter as Fusideo. Debian users can install pip from the `python3-pip` package.

```sh
python3 -m pip install --only-binary=:all: --no-deps --target "$HOME/.local/share/fusideo/speech" pocketsphinx==5.0.4
fusideo transcribe Fusideo-speech.wav --english
```

This engine works best on clean, distinct speech. It breaks long recordings into sections near quiet points. Listen closely to phrases at those boundaries. When a binary wheel is unavailable for your system, use whisper.cpp.

## More languages with whisper.cpp

Use a local build of [whisper.cpp](https://github.com/ggml-org/whisper.cpp) and a compatible [GGML model](https://github.com/ggml-org/whisper.cpp/blob/master/models/README.md). For an existing installation, provide the executable path with `--engine` or place `whisper-cli` on your PATH.

To build a local copy from source, install Git, a C++ compiler, Make, CMake and curl. Debian provides `git build-essential cmake curl`. Termux provides `git clang make cmake curl`. Run the following commands from a writable local folder with sufficient free space.

```sh
git clone --depth 1 https://github.com/ggml-org/whisper.cpp.git "$HOME/whisper.cpp"
cmake -S "$HOME/whisper.cpp" -B "$HOME/whisper.cpp/build" -DCMAKE_BUILD_TYPE=Release -DGGML_OPENMP=OFF
cmake --build "$HOME/whisper.cpp/build" --target whisper-cli -j 2
bash "$HOME/whisper.cpp/models/download-ggml-model.sh" base.en "$HOME/whisper.cpp/models"
export FUSIDEO_WHISPER_CLI="$HOME/whisper.cpp/build/bin/whisper-cli"
export FUSIDEO_WHISPER_MODEL="$HOME/whisper.cpp/models/ggml-base.en.bin"
```

The export commands apply to the current shell. Add them to the shell profile to reuse these settings. Choose a multilingual model such as `base` for other languages. Replace `base.en` in both the download and the filename above.

```sh
fusideo transcribe Fusideo-speech.wav
fusideo transcribe interview.mp4 --model "$HOME/whisper.cpp/models/ggml-base.bin" --language es --output interview.vtt
```

The second example expects a local `ggml-base.bin` file. Optional flags include `--translate` for English translation with a multilingual model and `--threads 2` to reduce processor usage.

## Streams and files

- Select the second audio stream with `--stream 1`. The default is the first.
- `--max-length 48` requests shorter cues.
- By default Fusideo writes a new SRT beside the input. Choose a different filename with `--output` when a file already exists. A .vtt extension selects WebVTT.
- FFmpeg creates a temporary mono WAV at 16 kHz. Allow about 115 MB of temporary space per hour of recording. Fusideo removes the working folder on normal completion, errors and keyboard interruption.
- The CLI processes local media only. Use locally stored folders outside automatic cloud sync.
