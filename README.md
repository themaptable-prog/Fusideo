# Fusideo v0.02

![Fusideo](Fusideo-Cover.png)

Fusideo edits, mixes and exports media on the device running the editor. The sample project **Pacific Drift** is included. App assets, fonts, icons and browser encoders ship with this release. No account or remote media service is required.

## Start on Debian or Termux

Open Bash in the extracted folder containing `setup.sh`. Run the following once.

```bash
source ./setup.sh --with-ffmpeg
```

| Command | What it does |
| --- | --- |
| `fu` | Starts or reuses the local app, opens the default browser and prints the address. |
| `fum` | Opens launch options. Choose 3 to save an IP and port or 4 for a one-time change. |
| `fu --next-free --remember` | On a fresh start, finds an available port at or above your requested port and remembers it. |
| `fusideo stop` | Stops your Fusideo service. |

The default is **http://127.0.0.9:8008/**. This adds eight to both the last part of 127.0.0.1 and the usual Python development port 8000. A busy port does not stop any other service. Keep the address stable because browser recovery, profiles and offline storage are tied to the address. If you are changing an active server use `fusideo restart` after saving. For the complete menu, updates and local folder commands see [INSTALL.md](INSTALL.md).

You can omit `--with-ffmpeg` to use only the browser editor and launcher. Setup may need the system package repositories. The FFmpeg batch and speech commands run separately on files you select locally. The browser cannot run shell commands.

## Other ways to run

- **Portable file** — open `Fusideo-v0.02.html` from the separate download in a recent desktop Chrome or Edge browser. It is self-contained. For Chrome installation and more reliable folder permissions, use the server edition.
- **GitHub Pages** — publish the contents of this package, including `.nojekyll`, to a dedicated repository. Keep `index.html` and `sw.js` at the publishing root alongside `vendor`, scripts, styles and images. Select that branch and folder in Pages settings. No build step is needed. Keep footage, project files, metadata and exports outside the repository.
- **Offline installation** — open the hosted or loopback version in Chrome. Choose the download icon or **Workspace → Offline & setup** and wait for **Ready offline**. Use the install button or Chrome’s install command. Check readiness before disconnecting. Clearing site data can remove the cache and unsaved projects. To update, close all Fusideo windows after saving, then reopen. Change the cache version in `sw.js` when modifying hosted code.
- **Local media** — choose folders on this device outside automatic cloud sync or backup services. Browser storage providers and system backup settings remain under your control. The app loads its own program files from the host. It does not send your selected sources to that host. Keep the app open for long jobs and save the project before changing IP, port or browser. Use **Offline & setup → Export settings** to move preferences between installations.

## First edit

1. Play the sample with Space. Click **Pacific Drift** at the top and choose **New project** for your own edit. Use **Project settings** to set the name, dimensions, frame rate and speaker layout.
2. Import video, audio, stills or SRT/VTT subtitles. Use the arrow beside **Import** for a folder or voiceover recording. Import again to add another folder. The first source goes onto an empty timeline. Add further items by dragging them from Media.
3. Drag clip edges to trim, press **S** at the playhead to split and drag items between compatible tracks. Use **I** and **O** to mark A and B. **L** toggles looping. The clip menu in Inspector can mute sound or hide the picture inside that range. Separate sound for independent timing, reverse and speed changes.
4. Select an effect to edit its time span, keyframes and easing. Save frequent settings as a variant. Stabilisation corrects horizontal and vertical shake using editable motion keys. Review the edges after applying it.
5. Use **Thumbnail** to choose an image, compare frames or specify a time. Export the image separately when the target player ignores embedded artwork.
6. Use **Export** for the finished media. Test a short A/B range with your preferred codecs before a long render. The acceleration setting is a preference subject to browser and hardware support.

## Arrange the workspace

Fusideo opens in **Studio** with Professional controls. Click **Studio** to reveal **Simple**, **Intermediate** and **Professional**. Change the whole layout in **Workspace → Layout presets**. **Story Maker** is a good first edit for children, **Creator** offers the intermediate toolset and **Studio** exposes the full desktop tools. These modes change the controls and preserve the edit.

1. Select **Workspace → Add component** and search by name. Choose a side, tab, new page or new window. Add another timeline to keep separate zoom positions.
2. Click the SVG icon on a panel for controls. Drag that same icon to dock at an edge or group as tabs in the centre. On touch screens use **Move or send to**. Select **Swap with** to exchange positions. Use **Group options** to turn a row into a stack or tab set.
3. **View, size & icon** changes the title, icon, density and size limits. Available views depend on the component. Override the detail level or lock a supported inspector to a selected clip. Pin a position to guard against accidental moves.
4. Use **Workspace map** to find hidden panels and tabs. Layout undo is separate from edit undo. **Save profile** stores your workspace with its appearance, zoom and monitoring choices. The main window remembers individual arrangements for phone, tablet, desktop and ultrawide sizes.
5. Add **Action list** to make a custom navigation strip with sublists. Add **Custom controls** for reusable sliders and commands. Configure shortcuts and supported MIDI devices in **Shortcuts**.

### Several displays

For a super ultrawide, a separate 1440p panel and an upper 1080p panel, open the main editor on the widest display. Choose **Workspace → Displays & windows → Detect displays** and allow the browser to see the screens if desired. Choose **Editing desk** and **Prepare display tabs**. Keep Edit on the main screen, place Clean output on the 1440p display and put Monitor on the upper screen. Assign left and right halves if you want independent windows on the wide display. Use **Open** for each extra window and save the desk.

Chrome can require a separate click for each window. Drag windows manually where display detection or positioning is unavailable. The main editor owns the session and needs to stay open. Use **Dock back** to restore a detached component. If the original group has been removed, Fusideo can return the panel as a tab. The browser and operating system determine outer window sizes.

## Story, motion and speech

- Plan shots, record narration, select takes and assemble story cards. Multicam supports up to four manually aligned angles and a master audio source. Sequences are reusable, independent copies.
- Edit captions, export SRT or WebVTT and add audio description. Automatic transcription uses an optional local engine. Follow [local/TRANSCRIBE.md](local/TRANSCRIBE.md) for PocketSphinx English or whisper.cpp. Review recognition and timing before delivery.
- Adjust colour with scopes and looks, draw masks, track a point and edit motion keys. Tracking, scenes, beats and suggested reframing need human review. LUTs support 2–33 point .cube grids in 8-bit SDR.
- Use **Workspace → Add component** to reach all [80 components](COMPONENTS.md). Some operations, such as export settings, live inside menus and dialogs.

## Sound

Open **Mixer** and choose a clip, track or master output. Use **EQ** for eight parametric bands and **Dynamics** for level processing. The **Channels** tab controls speaker routing and trim. Choose a 5.1 or 7.1 project to use front-to-back depth. In **Automation**, select a clip with sound and choose **Generate a path**. **Predict depth from audio** suggests editable positions from relative level and stereo width. **Follow picture position** uses the layer's animated position. Check the result by ear. Neither mode identifies real-world source locations.

For separately recorded sound, select a reference clip first, then the other clips, and use **Sync by waveform** in the clip menu. Review the proposed offsets. Export a surround WAV for discrete channels. When the browser exposes only stereo, monitoring folds the mix to two channels and omits LFE. Use a compatible audio interface and verify speaker order for a physical surround rig.

## Batch example

1. Select an edited clip and choose **Save as workflow**, or open **Workflows** and select source files.
2. Add a **Pair audio** stage, specify how tracks match and how to deal with different durations. Use **Pass to next stage** to carry the edit forward without an intermediate encode.
3. Add **Edit & convert** and choose MP4. Use the filename and metadata rules to create names, tags and a stage folder. Add a **Thumbnail** stage using a common time or an image. Add a **Quality check** stage as needed.
4. Choose **Review batch** and check the input pairs, conflicts and output paths. Save the workflow. Test on copies of a few files using ZIP output first. Each stage completes across the batch before the next stage runs.
5. For physical moves, use **Add folder** and a writable destination on a supported browser. A move can remove the original after copy verification and confirmation. Keep a backup and use a separate output directory. Keep the tab open and the device awake. Recovery across reloads requires a supported folder run and reselecting the files and destination. Keep ZIP and move runs in the same session.

## Saving and limits

- **Save project** writes an editable .fusideo file that references the original media. Keep the originals. On reopening, use **Relink media** if prompted. Check ambiguous matches manually. Browser autosave can be cleared or run out of space.
- **Save a copy** writes a separate project. **Archive with media** includes the full bin, including unused items. Archives and ZIP downloads use memory and may fail well below the archive size ceiling of 4.2 GB. For large jobs, prefer linked projects and direct folder output.
- Folder picking, in-place writes, microphones, rendering codecs and GPU acceleration depend on the host browser. Where folder writes are unavailable, use file imports and downloads. Long renders can be interrupted by mobile background suspension.
- Embedded tag and cover support varies by container and player. Save JSON metadata or an image alongside an export to keep fields and artwork that a player may ignore.
- Third-party notices and source references are in vendor/licenses. The bundled Pacific Drift sample uses generated coastal imagery, animated camera moves and synthesised music and ambience.
- **Archive builder** can restrict the ZIP to media referenced by the project. It keeps whole source files. **Import tray** shows the latest import and flags possible duplicates by name and size. Check those manually.
- **Recovery** keeps local checkpoints when browser storage is available. It cannot restore deleted originals. Save a project file or archive as a durable backup.
- Move, overwrite and folder operations require the browser to grant write access. The metadata editor works with supported tags, and JSON sidecars retain additional fields. Some metadata and embedded covers may be ignored by a player.
- Speaker assignments, microphone recording, MIDI, hardware acceleration and optional encoders depend on the device. Loudness and true peak readings are estimates. Use a reference meter for compliance work. Automated sound paths are editable suggestions.
