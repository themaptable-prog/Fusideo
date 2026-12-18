# Fusideo v0.01

Fusideo edits media in the browser on the device that opens it. All required libraries, fonts, icons, sample files and encoders are bundled. There is no application server, sign-in, analytics or upload step.

## Run locally

Open the standalone Fusideo-v0.01.html download in a recent desktop Chrome or Edge browser. For this source package, serve the extracted directory on localhost or a static HTTPS host. No package installation or build is needed. Opening the source index directly with a file URL can restrict access to companion files in some browsers.

For GitHub Pages, put the **contents** of this package in a dedicated repository. Keep index.html at the publishing root alongside the scripts and vendor directory. Use the repository's Pages settings to publish the branch and folder containing that file. Only publish these application files. Keep your own footage, projects, metadata and exports outside the repository. On a supported browser, the hosted build caches the application after the first successful load. If you change the hosted code, change the cache version in sw.js too.

For an entirely offline session use the standalone file. Choose folders stored on the device and outside automatic sync and backup services. The app cannot control the operating system's storage providers or sync settings. Browser recovery, layouts and presets use local browser storage. A different browser, origin or file location can have different settings.

## First edit

1. Play the sample with Space. Click **Pacific Drift** at the top and choose **New project** for your own edit. Use **Project settings** to set the name, dimensions, frame rate and speaker layout.
2. Import video, audio, stills or SRT/VTT subtitles. Use the arrow beside **Import** for a folder or voiceover recording. Import again to add another folder. The first source goes onto an empty timeline. Add further items by dragging them from Media.
3. Drag clip edges to trim, press **S** at the playhead to split and drag items between compatible tracks. Use **I** and **O** to mark A and B. **L** toggles looping. The clip menu in Inspector can mute sound or hide the picture inside that range. Separate sound for independent timing, reverse and speed changes.
4. Select an effect to edit its time span, keyframes and easing. Save frequent settings as a variant. Stabilisation corrects horizontal and vertical shake using editable motion keys. Review the edges after applying it.
5. Use **Thumbnail** to choose an image, compare frames or specify a time. Export the image separately when the target player ignores embedded artwork.
6. Use **Export** for the finished media. Test a short A/B range with your preferred codecs before a long render. The acceleration setting is a preference subject to browser and hardware support.

## Studio, Basic and profiles

Studio opens on first launch. Under **Studio**, choose **Basic view** for a compact tool set or **Customise workspace** for colours, sizing, panel order and preview quality. Drag a panel header onto another to swap them, and drag dividers to resize. **Save profile** keeps those settings together with viewer zoom, playback and monitoring options in this browser. **Reset layout & theme** restores Studio defaults.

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

- **Save project** writes an editable .fusideo file that references the original media. Keep the originals. On reopening, use **Relink media** if prompted. Check ambiguous matches manually. Browser autosave keeps only the latest edit and can be cleared or run out of space.
- **Save a copy** writes a separate project. **Archive with media** includes the full bin, including unused items. Archives and ZIP downloads use memory and may fail well below the archive size ceiling of 4.2 GB. For large jobs, prefer linked projects and direct folder output.
- Folder picking, in-place writes, microphones, rendering codecs and GPU acceleration depend on the host browser. Where folder writes are unavailable, use file imports and downloads. Long renders can be interrupted by mobile background suspension.
- Embedded tag and cover support varies by container and player. Save JSON metadata or an image alongside an export to keep fields and artwork that a player may ignore.
- Third-party notices and source references are in vendor/licenses. The bundled Pacific Drift sample uses generated coastal imagery, animated camera moves and synthesised music and ambience.
