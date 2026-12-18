(() => {
  'use strict';
  const F = window.F;
  const labels = {
    title: 'Title',
    artist: 'Artist',
    album: 'Album',
    albumArtist: 'Album artist',
    genre: 'Genre',
    date: 'Release date',
    creationTime: 'Created (UTC)',
    trackNumber: 'Track',
    tracksTotal: 'Total tracks',
    discNumber: 'Disc',
    discsTotal: 'Total discs',
    beatsPerMinute: 'BPM',
    description: 'Description',
    comment: 'Comment',
    lyrics: 'Lyrics / transcript',
  };
  const common = Object.keys(labels);
  // ISO item-list, ID3 text frame, and Matroska / Vorbis names respectively.
  const nativeTags = {
    composer: ['©wrt', 'TCOM', 'COMPOSER'],
    copyright: ['cprt', 'TCOP', 'COPYRIGHT'],
    publisher: ['©pub', 'TPUB', 'PUBLISHER'],
    grouping: ['©grp', 'TIT1', 'GROUPING'],
    encoder: ['©too', 'TENC', 'ENCODER'],
    language: ['lang', 'TLAN', 'LANGUAGE'],
    location: ['©xyz', '', 'LOCATION'],
    keywords: ['keyw', '', 'KEYWORDS'],
    director: ['©dir', '', 'DIRECTOR'],
  };
  const trackTags = ['audioTrackName', 'videoTrackName', 'audioLanguage', 'videoLanguage'];
  const tagKeys = [...common, ...Object.keys(nativeTags), ...trackTags];
  function tagFamily(format) {
    if (['mp4', 'm4a', 'mov'].includes(format)) return 0;
    if (['mp3', 'aac', 'wav'].includes(format)) return 1;
    return 2;
  }
  const validKey = (key) =>
    !['__proto__', 'constructor', 'prototype'].includes(key) && key.trim() && !key.includes('\0');
  const numeric = new Set(['trackNumber', 'tracksTotal', 'discNumber', 'discsTotal', 'beatsPerMinute']);
  const extensions = ['mp4', 'mov', 'm4a', 'mkv', 'webm', 'wav', 'mp3', 'flac', 'ogg', 'opus', 'aac'];
  const isVideo = (format) => format === 'mp4' || format === 'webm';
  const isStill = (format) => format === 'png' || format === 'jpg';
  const ext = (file) =>
    file.name?.split('.').pop().toLowerCase() ||
    { mpeg: 'mp3', wave: 'wav', 'x-wav': 'wav', quicktime: 'mov', 'x-matroska': 'mkv' }[file.type.split('/')[1]] ||
    file.type.split('/')[1] ||
    '';
  const safeName = (name) =>
    String(name)
      .replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_')
      .trim()
      .replace(/[. ]+$/, '') || 'Fusideo';
  const assertActive = (signal) => {
    if (signal?.aborted) throw new DOMException('Export cancelled', 'AbortError');
  };

  // A BlobSource always reads the supplied file. Exclude playlists that could refer to other locations.
  function inputFile(file) {
    return new MB.Input({ formats: MB.ALL_FORMATS.filter((f) => f !== MB.HLS), source: new MB.BlobSource(file) });
  }

  function normaliseTags(record = {}) {
    const tags = {};
    for (const key of common) {
      const value = record[key];
      if (value == null || String(value).trim() === '') continue;
      if (key === 'creationTime' || key === 'date') {
        const date = new Date(value);
        if (Number.isNaN(date.valueOf()))
          throw new Error('Invalid ' + labels[key].toLowerCase() + '. Use YYYY-MM-DD or ISO time.');
        tags[key] = date;
      } else if (numeric.has(key)) {
        const n = Number(value);
        if (!Number.isInteger(n) || n <= 0 || n > 65535)
          throw new Error(labels[key] + ' must be an integer between 1 and 65535.');
        tags[key] = n;
      } else tags[key] = String(value);
    }
    if (tags.tracksTotal && !tags.trackNumber)
      throw new Error('Include the track number with the total track count.');
    if (tags.discsTotal && !tags.discNumber) throw new Error('Include the disc number with the total disc count.');
    // Avoid adding the wall clock time of a render to the file when no creation date was requested.
    tags.creationTime ??= null;
    return tags;
  }

  async function makeTags(record, cover, format) {
    const tags = normaliseTags(record);
    const family = tagFamily(format);
    const custom = {},
      raw = {};
    for (const [key, value] of Object.entries(record || {})) {
      if (!validKey(key) || common.includes(key) || value == null || value === '') continue;
      const native = Object.hasOwn(nativeTags, key) && nativeTags[key][family];
      if (native) raw[native] = String(value);
      else custom[key] = String(value);
    }
    if (Object.keys(custom).length) {
      if (family === 1) raw.TXXX = custom;
      else raw[family === 0 ? 'FUSD' : 'FUSIDEO_CUSTOM'] = JSON.stringify(custom);
    }
    if (Object.keys(raw).length) tags.raw = raw;
    if (cover) {
      tags.images = [
        {
          kind: 'coverFront',
          mimeType: cover.type || 'image/jpeg',
          data: new Uint8Array(await cover.arrayBuffer()),
        },
      ];
    }
    return tags;
  }

  function trackMetadata(record = {}, kind) {
    const language = String(record[kind + 'Language'] || '')
      .trim()
      .toLowerCase();
    const name = record[kind + 'TrackName'];
    if (language && !/^[a-z]{3}$/.test(language)) throw new Error('Use a three-letter language code such as eng.');
    return { languageCode: language || undefined, name: name ? String(name) : undefined };
  }

  async function readTags(file, trackDetails) {
    const input = inputFile(file);
    try {
      const tags = await input.getMetadataTags();
      if (trackDetails) {
        for (const kind of ['audio', 'video']) {
          const track = kind === 'audio' ? await input.getPrimaryAudioTrack() : await input.getPrimaryVideoTrack();
          if (!track) continue;
          const [name, language] = await Promise.all([track.getName(), track.getLanguageCode()]);
          if (name) trackDetails[kind + 'TrackName'] = name;
          if (language && language !== 'und') trackDetails[kind + 'Language'] = language;
        }
      }
      return tags;
    } finally {
      input.dispose();
    }
  }

  async function probe(file) {
    try {
      const record = {};
      const tags = await readTags(file, record);
      for (const key of common) {
        const value = tags[key];
        if (value instanceof Date && Number.isFinite(value.valueOf())) record[key] = value.toISOString();
        else if (typeof value === 'string' || typeof value === 'number') record[key] = String(value);
      }
      const raw = tags.raw || {};
      const family = tagFamily(ext(file));
      for (const [key, names] of Object.entries(nativeTags)) {
        const native = names[family];
        if (native && typeof raw[native] === 'string') record[key] = raw[native];
      }
      for (const [key, native] of [
        ['location', 'com.apple.quicktime.location.ISO6709'],
        ['copyright', '©cpy'],
      ]) {
        if (typeof raw[native] === 'string') record[key] ??= raw[native];
      }
      let custom = raw.TXXX || {};
      const stored = raw.FUSD || raw.FUSIDEO_CUSTOM;
      if (typeof stored === 'string') {
        try {
          custom = JSON.parse(stored);
        } catch {
          /* Third-party private tags can use other encodings. */
        }
      }
      for (const [key, value] of Object.entries(custom || {})) {
        if (validKey(key) && typeof value === 'string' && !common.includes(key)) record[key] ??= value;
      }
      return record;
    } catch {
      return {};
    }
  }

  async function art(file) {
    const images = (await readTags(file)).images || [];
    const image = images.find((i) => i.kind === 'coverFront') || images[0];
    return image ? new Blob([image.data], { type: image.mimeType }) : null;
  }

  function container(format, large = false) {
    const iso = { fastStart: false, metadataFormat: 'mdir' };
    switch (format) {
      case 'mp4':
      case 'm4a':
        return new MB.Mp4OutputFormat(iso);
      case 'mov':
        return new MB.MovOutputFormat(iso);
      case 'webm':
        return new MB.WebMOutputFormat();
      case 'mkv':
        return new MB.MkvOutputFormat();
      case 'wav':
        return new MB.WavOutputFormat({ metadataFormat: 'id3', large });
      case 'mp3':
        return new MB.Mp3OutputFormat();
      case 'flac':
        return new MB.FlacOutputFormat();
      case 'ogg':
      case 'opus':
        return new MB.OggOutputFormat();
      case 'aac':
        return new MB.AdtsOutputFormat();
      default:
        throw new Error('Unsupported output type ' + format);
    }
  }

  // Copy elementary streams. A discarded track should stop a metadata edit before it produces a partial file.
  async function remux(file, metadata, cover, signal, progress) {
    const format = ext(file);
    const tags = await makeTags(metadata, cover, format);
    const output = new MB.Output({
      format: container(format, file.size > 4294901760),
      target: new MB.BufferTarget(),
    });
    const input = inputFile(file);
    let conversion;
    const cancel = () => {
      conversion.cancel().catch(() => {});
    };
    try {
      assertActive(signal);
      conversion = await MB.Conversion.init({
        input,
        output,
        showWarnings: false,
        copy: { mode: 'forced', shiftTolerance: Infinity },
        tags: (source) => ({
          ...tags,
          images: cover === undefined ? source.images : tags.images,
        }),
      });
      if (!conversion.isValid || conversion.discardedTracks.length) {
        throw new Error('This file contains a stream that cannot be copied. Use a sidecar for its tags.');
      }
      for (const kind of ['audio', 'video']) {
        const track = output.tracks.find((t) => t.type === kind);
        if (track) Object.assign(track.metadata, trackMetadata(metadata, kind));
      }
      assertActive(signal);
      signal?.addEventListener('abort', cancel, { once: true });
      if (progress) conversion.onProgress = progress;
      await conversion.execute();
      assertActive(signal);
      return new Blob([output.target.buffer], { type: file.type || output.format.mimeType });
    } finally {
      signal?.removeEventListener('abort', cancel);
      input.dispose();
    }
  }

  function audioConfig(format, o) {
    if (format === 'wav') {
      return { codec: { 16: 'pcm-s16', 24: 'pcm-s24', 32: 'pcm-f32' }[o.depth] || 'pcm-s24' };
    }
    const codec = format === 'mp3' ? 'mp3' : format === 'webm' ? 'opus' : 'aac';
    const bitrate = o.audioBitrate || (o.channels > 2 ? 640000 : 192000);
    return { codec, quality: new MB.Quality({ bitrate }) };
  }

  function videoConfig(format, o) {
    return {
      codec: format === 'mp4' ? 'avc' : 'vp9',
      quality: new MB.Quality({ bitrate: o.bitrate || 8000000 }),
      hardwareAcceleration: o.hardware || 'no-preference',
    };
  }

  async function canRender(format, o = {}) {
    if (isStill(format)) return true;
    if (!['mp4', 'webm', 'mp3', 'wav', 'm4a'].includes(format))
      throw new Error('Unsupported render format ' + format);
    const channels = o.channels || 2;
    if (isVideo(format)) {
      const config = videoConfig(format, o);
      const supported = await MB.canEncodeVideo(config.codec, {
        width: o.width || 1920,
        height: o.height || 1080,
        frameRate: o.fps || 30,
        quality: config.quality,
        hardwareAcceleration: config.hardwareAcceleration,
      });
      if (!supported) {
        const description = format === 'mp4' ? 'H.264' : 'VP9';
        throw new Error(
          description +
            ' encoding unavailable for these settings. Try a smaller size, Auto acceleration or ' +
            (format === 'mp4' ? 'WebM.' : 'MP4.')
        );
      }
    }
    if (isVideo(format) && o.audio === false) return true;
    if (channels > 2 && (format === 'mp3' || format === 'webm')) {
      throw new Error('Choose stereo, or export a surround mix to WAV, M4A or MP4.');
    }
    const config = audioConfig(format, o);
    const supported = await MB.canEncodeAudio(config.codec, {
      numberOfChannels: channels,
      sampleRate: o.rate || 48000,
      quality: config.quality,
    });
    if (!supported)
      throw new Error(
        config.codec.toUpperCase() + ' encoding unavailable for this layout. Try WAV or a different sample rate.'
      );
    return true;
  }

  async function stillFrame(project, canvas, format, from, signal) {
    const frames = await F.fx.prepare(project);
    try {
      await frames.draw(canvas, from);
      assertActive(signal);
      return await new Promise((resolve, reject) => {
        canvas.toBlob(
          (blob) => (blob ? resolve(blob) : reject(new Error('The frame could not be encoded.'))),
          format === 'jpg' ? 'image/jpeg' : 'image/png',
          0.94
        );
      });
    } finally {
      frames.close();
    }
  }

  // File writes are staged by createWritable(). Keep the final close under our control even if the muxer cancels.
  async function encode(project, o, canvas, stream) {
    const { format, from, to, fps, rate, channels, signal, onProgress } = o;
    const duration = to - from;
    const target = stream
      ? new MB.StreamTarget(new WritableStream({ write: (chunk) => stream.write(chunk) }), {
          chunked: true,
          chunkSize: 2097152,
        })
      : new MB.BufferTarget();
    const large = format === 'wav' && (duration * rate * channels * (o.depth || 24)) / 8 >= 4294901760;
    const output = new MB.Output({ format: container(format, large), target });
    const video = isVideo(format) ? new MB.CanvasSource(canvas, videoConfig(format, o)) : null;
    const audio = o.audio ? new MB.AudioBufferSource(audioConfig(format, o)) : null;
    if (video) output.addVideoTrack(video, { frameRate: fps, ...trackMetadata(o.metadata, 'video') });
    if (audio) output.addAudioTrack(audio, trackMetadata(o.metadata, 'audio'));
    output.setMetadataTags(await makeTags(o.metadata, o.cover, format));
    let frames;
    try {
      if (video) frames = await F.fx.prepare(project);
      await output.start();
      let frame = 0;
      let lastYield = performance.now();
      const count = Math.ceil(duration * fps - 1e-7);
      const blockSeconds = 10;
      for (let offset = 0; offset < duration; offset += blockSeconds) {
        assertActive(signal);
        const end = Math.min(duration, offset + blockSeconds);
        if (audio && Math.round((from + end) * rate) > Math.round((from + offset) * rate)) {
          const buffer = await F.sound.render(project, from + offset, from + end, {
            channels,
            rate,
            signal,
            strict: true,
            onProgress: (p) => onProgress(((offset + (end - offset) * p * (video ? 0.1 : 0.9)) / duration) * 0.99),
          });
          assertActive(signal);
          await audio.add(buffer);
        }
        if (video) {
          while (frame < count && frame / fps < end) {
            assertActive(signal);
            const time = frame / fps;
            await frames.draw(canvas, from + time);
            await video.add(time, Math.min(1 / fps, duration - time));
            frame++;
            const ratio = Math.min(1, (frame / fps - offset) / (end - offset));
            const work = audio ? 0.1 + 0.9 * ratio : ratio;
            onProgress(((offset + work * (end - offset)) / duration) * 0.99);
            if (performance.now() - lastYield > 80) {
              await new Promise((resolve) => setTimeout(resolve, 0));
              lastYield = performance.now();
            }
          }
        }
        onProgress((end / duration) * 0.99);
      }
      assertActive(signal);
      await output.finalize();
      return stream
        ? null
        : new Blob([target.buffer], { type: format === 'm4a' ? 'audio/mp4' : output.format.mimeType });
    } catch (error) {
      if (output.state === 'started') await output.cancel().catch(() => {});
      throw error;
    } finally {
      frames?.close();
    }
  }

  async function render(project, options = {}) {
    const format = options.format || 'mp4';
    const from = Math.max(0, options.from ?? 0);
    const to = options.padEnd ? options.to : Math.min(F.duration(project), options.to ?? Infinity);
    const signal = options.signal;
    assertActive(signal);
    if (!(to > from) && !isStill(format)) throw new Error('Choose a non-empty export range.');
    const progress = options.onProgress || (() => {});
    const o = {
      ...options,
      format,
      from,
      to,
      width: +options.width || project.width || 1920,
      height: +options.height || project.height || 1080,
      fps: +options.fps || project.fps || 30,
      metadata: options.metadata ?? project.metadata,
      channels: +options.channels || F.sound.channels(project),
      rate: +options.rate || 48000,
      audio:
        !isStill(format) && (!isVideo(format) || (options.audio !== false && F.sound.hasAudio(project, from, to))),
      onProgress: progress,
    };
    if (!isStill(format) && !isVideo(format) && !F.sound.hasAudio(project, from, to)) {
      throw new Error('No audible source in this range. Check the track mute and solo controls.');
    }
    if (isVideo(format)) {
      o.width = Math.round(o.width / 2) * 2;
      o.height = Math.round(o.height / 2) * 2;
      if (!(o.width > 0 && o.height > 0 && o.fps > 0 && Number.isFinite(o.fps)))
        throw new Error('Check the resolution and frame rate.');
    }
    progress(0);
    await canRender(format, o);
    assertActive(signal);
    const canvas = document.createElement('canvas');
    if (isVideo(format) || isStill(format)) {
      canvas.width = o.width;
      canvas.height = o.height;
    }
    const stream = o.handle ? await o.handle.createWritable() : null;
    try {
      let result;
      if (isStill(format)) {
        result = await stillFrame(project, canvas, format, from, signal);
        if (stream) await stream.write(result);
      } else result = await encode(project, o, canvas, stream);
      assertActive(signal);
      if (stream) {
        await stream.close();
        result = await o.handle.getFile();
      }
      progress(1);
      return result;
    } catch (error) {
      if (stream) await stream.abort().catch(() => {});
      throw error;
    } finally {
      canvas.width = canvas.height = 0;
    }
  }

  function metadata() {
    const tags = F.p.metadata || {};
    const selected = F.asset(F.clip()?.assetId);
    const fields = (keys) =>
      keys
        .map((key) => {
          const large = ['lyrics', 'description', 'comment'].includes(key);
          const value = F.esc(String(tags[key] ?? ''));
          const control = large
            ? '<textarea name="' + key + '" rows="2">' + value + '</textarea>'
            : '<input name="' +
              key +
              '" value="' +
              value +
              '"' +
              (numeric.has(key) ? ' type="number" min="1" max="65535"' : '') +
              (key === 'date' || key === 'creationTime' ? ' placeholder="YYYY-MM-DD"' : '') +
              '>';
          const label =
            labels[key] ||
            (key[0].toUpperCase() + key.slice(1)).replace(/([A-Z])/g, (c, i) => (i ? ' ' + c.toLowerCase() : c));
          return '<label class="field ' + (large ? 'ex-span' : '') + '">' + label + control + '</label>';
        })
        .join('');
    const body = F.dialog(
      'Project metadata',
      `
      <form class="ex-meta stack">
        <div class="row">
          <button type="button" data-import ${selected?.file ? '' : 'disabled'}>Use selected source</button>
          <button type="button" data-rules>Apply rules</button>
          <button type="button" data-clear>Clear</button>
          <span class="grow"></span>
          <button type="button" data-json>Save JSON</button>
        </div>
        <div class="ex-grid">${fields(common)}</div>
        <details>
          <summary>Credits, location & custom tags</summary>
          <div class="ex-grid">${fields([...Object.keys(nativeTags), ...trackTags])}</div>
          <p class="muted">Use three-letter track language codes such as eng. Source copies apply these fields to the first audio and video tracks.</p>
          <div data-custom class="stack"></div>
          <button type="button" data-add>${F.icon('plus')} Custom tag</button>
        </details>
        <p class="muted">Media tags are written on export. Custom fields use ID3 user text or Fusideo tags. Supported fields vary by format.</p>
        <div class="ex-error" role="alert"></div>
        <div class="row"><span class="grow"></span><button class="primary">Save metadata</button></div>
      </form>`
    );
    const form = body.querySelector('form');
    const extras = form.querySelector('[data-custom]');
    function addField(key, value) {
      const row = document.createElement('div');
      row.className = 'row';
      row.innerHTML =
        '<input aria-label="Custom tag name" placeholder="Tag name" required><input aria-label="Custom tag value" placeholder="Value"><button class="ghost icon" type="button" title="Remove tag">' +
        F.icon('x') +
        '</button>';
      row.children[0].value = key;
      row.children[1].value = value;
      row.querySelector('button').onclick = () => row.remove();
      extras.append(row);
    }
    const fill = (record) => {
      for (const key of tagKeys) form.elements.namedItem(key).value = record[key] ?? '';
      extras.replaceChildren();
      for (const [key, value] of Object.entries(record)) if (!tagKeys.includes(key)) addField(key, value);
      form.querySelector('details').open =
        !!extras.children.length || tagKeys.some((key) => !common.includes(key) && record[key]);
    };
    const values = () => {
      const result = Object.fromEntries([...new FormData(form)].filter(([, value]) => value.trim() !== ''));
      for (const row of extras.children) {
        const key = row.children[0].value.trim();
        if (!validKey(key) || tagKeys.includes(key) || Object.hasOwn(result, key)) {
          throw new Error('Use a distinct name for each custom tag.');
        }
        if (row.children[1].value) result[key] = row.children[1].value;
      }
      return result;
    };
    fill(tags);
    form.querySelector('[data-add]').onclick = () => addField('', '');
    form.querySelector('[data-rules]').onclick = async () => {
      try {
        const ctx = {
          name: selected?.name || F.p.name,
          metadata: values(),
          duration: F.duration(),
          modified: selected?.file?.lastModified,
        };
        const rules = await F.rules.edit(
          [{ target: 'meta', key: 'title', op: 'set', a: '{name}', b: '', when: 'always', left: '', right: '' }],
          ctx
        );
        if (rules) fill(F.rules.apply(rules, ctx).metadata);
      } catch (error) {
        form.querySelector('.ex-error').textContent = error.message;
      }
    };
    form.querySelector('[data-clear]').onclick = () => fill({});
    form.querySelector('[data-import]').onclick = async () => {
      const record = await probe(selected.file);
      if (Object.keys(record).length) fill(record);
      else F.toast('No supported tags in this source');
    };
    form.querySelector('[data-json]').onclick = () => {
      try {
        F.download(
          new Blob([JSON.stringify(values(), null, 2)], { type: 'application/json' }),
          safeName(F.p.name) + '.metadata.json'
        );
      } catch (error) {
        form.querySelector('.ex-error').textContent = error.message;
      }
    };
    form.onsubmit = (event) => {
      event.preventDefault();
      try {
        const tags = values();
        normaliseTags(tags);
        trackMetadata(tags, 'audio');
        trackMetadata(tags, 'video');
        F.p.metadata = tags;
        F.commit('Project metadata');
        body.close();
      } catch (error) {
        form.querySelector('.ex-error').textContent = error.message;
      }
    };
  }

  const formats = {
    mp4: 'MP4 · H.264 / AAC',
    webm: 'WebM · VP9 / Opus',
    wav: 'WAV · PCM',
    m4a: 'M4A · AAC',
    mp3: 'MP3',
    stems: 'Track stems · WAV ZIP',
    png: 'PNG · frame',
    jpg: 'JPEG · frame',
  };
  const channelNames = { 2: 'Stereo', 6: '5.1 surround', 8: '7.1 surround' };
  const mimeTypes = {
    mp4: 'video/mp4',
    webm: 'video/webm',
    wav: 'audio/wav',
    mp3: 'audio/mpeg',
    m4a: 'audio/mp4',
    png: 'image/png',
    jpg: 'image/jpeg',
  };
  const optionsHtml = (record) =>
    Object.entries(record)
      .map(([value, text]) => '<option value="' + F.esc(value) + '">' + F.esc(text) + '</option>')
      .join('');
  const sizeLabel = (size) => (size > 1e9 ? (size / 1e9).toFixed(2) + ' GB' : (size / 1e6).toFixed(2) + ' MB');
  const even = (number) => Math.max(2, Math.round(number / 2) * 2);

  function validStems(project, from, to) {
    const stems = [];
    for (const track of project.tracks) {
      if (track.mute || (project.tracks.some((t) => t.solo) && !track.solo)) continue;
      const isolated = {
        ...project,
        tracks: [track],
        clips: project.clips.filter((clip) => clip.trackId === track.id),
      };
      if (F.sound.hasAudio(isolated, from, to)) stems.push(isolated);
    }
    return stems;
  }

  async function renderStems(project, o) {
    const stems = validStems(project, o.from, o.to);
    if (!stems.length) throw new Error('No active audio tracks in this range.');
    const files = {};
    for (const [index, isolated] of stems.entries()) {
      assertActive(o.signal);
      // Keep the master range even when a stem ends early, so its rendered tail contains silence.
      const result = await render(isolated, {
        ...o,
        format: 'wav',
        padEnd: true,
        cover: undefined,
        onProgress: (value) => o.onProgress((index + value) / stems.length),
      });
      const name = String(index + 1).padStart(2, '0') + ' ' + safeName(isolated.tracks[0].name);
      files[name + '.wav'] = new Uint8Array(await result.arrayBuffer());
    }
    return new Blob([fflate.zipSync(files, { level: 0 })], { type: 'application/zip' });
  }

  function open() {
    F.pause();
    const project = F.p;
    const duration = F.duration(project);
    if (!(duration > 0)) return F.toast('Add media to the timeline before exporting');
    const selected = F.clip();
    const selection = project.clips.filter((clip) => F.selected.has(clip.id));
    const src = selected && F.asset(selected.assetId);
    const at = Math.max(0, Math.min(F.t, Math.max(0, duration - 0.5 / project.fps)));
    const ranges = { full: 'Entire timeline' };
    if (F.a != null && F.b != null && F.b > F.a) ranges.loop = 'A–B range';
    if (selected) {
      ranges.clip = selection.length === 1 ? 'Selected clip only' : 'Selected clips only';
      ranges.region = 'Selection with all layers';
    }
    ranges.manual = 'Custom times';
    const canCopy = src?.file && extensions.includes(ext(src.file));
    const canSave = typeof window.showSaveFilePicker === 'function';
    const body = F.dialog(
      'Export media',
      `
      <form class="ex-form stack">
        <fieldset class="stack">
          <div class="row">
            <label class="field grow">Preset<select name="preset"></select></label>
            <button type="button" class="ex-end" data-save-preset>Save preset</button>
            <button type="button" class="icon ex-end" title="Delete preset" data-remove-preset>${F.icon('trash-2')}</button>
          </div>
          <div class="ex-grid">
            <label class="field">Filename<input name="filename" required></label>
            <label class="field">Format<select name="format">${optionsHtml(formats)}${canCopy ? '<option value="copy">Source copy · tags only</option>' : ''}</select></label>
            <label class="field ex-span" data-range>Range<select name="range">${optionsHtml(ranges)}</select></label>
            <label class="field" data-time>Start (s)<input type="number" name="from" value="0" min="0" max="${duration}" step="any" required></label>
            <label class="field" data-time>End (s)<input type="number" name="to" value="${duration}" min="0" max="${duration}" step="any" required></label>
          </div>
          <div class="ex-grid ex-group" data-picture>
            <div class="ex-span row">
              <strong>Picture</strong>
              <span class="grow"></span>
              <button type="button" class="ghost" data-match>Match project</button>
            </div>
            <label class="field">Width (px)<input type="number" name="width" min="2" max="16384" step="2" required></label>
            <label class="field">Height (px)<input type="number" name="height" min="2" max="16384" step="2" required></label>
            <label class="field" data-movie>Frame rate<input type="number" name="fps" min="1" max="240" step="any" required></label>
            <label class="field" data-movie>Video (Mbps)<input type="number" name="mbps" min="0.01" max="1000" step="any" required></label>
            <label class="field" data-movie>Acceleration<select name="hardware">
              <option value="no-preference">Auto</option><option value="prefer-hardware">Prefer hardware</option><option value="prefer-software">Prefer software</option>
            </select></label>
            <label class="row ex-end" data-movie><input name="audio" type="checkbox" checked> Include audio</label>
          </div>
          <div class="ex-grid ex-group" data-sound>
            <strong class="ex-span">Audio</strong>
            <label class="field">Mix<select name="channels">${optionsHtml(channelNames)}</select></label>
            <label class="field">Sample rate<select name="rate">
              <option value="48000">48 kHz</option><option value="44100">44.1 kHz</option><option value="96000">96 kHz</option>
            </select></label>
            <label class="field" data-bits>Depth<select name="depth">
              <option value="24">24-bit PCM</option><option value="16">16-bit PCM</option><option value="32">32-bit float</option>
            </select></label>
            <label class="field" data-kbps>Audio (kbps)<select name="kbps"></select></label>
          </div>
          <div class="row ex-group" data-tags>
            <button type="button" data-metadata>${F.icon('tags')} Metadata</button>
            <button type="button" data-art>${F.icon('image')} Thumbnail</button>
            <label class="row" data-embed><input name="art" type="checkbox" checked> Embed cover</label>
          </div>
          <div class="muted" data-detail></div>
          <div class="row ex-actions">
            <strong data-estimate></strong>
            <button type="button" class="ghost" data-goal>Target size</button>
            <span class="grow"></span>
            ${canSave ? '<button type="button" data-direct>Save as…</button>' : ''}
            <button class="primary" type="submit" data-render>${F.icon('clapperboard')} Render</button>
          </div>
        </fieldset>
        <div class="row" data-work hidden>
          <progress max="1" value="0" class="grow"></progress><span data-percent></span>
          <button type="button" data-cancel>Cancel</button>
        </div>
        <div class="ex-error" role="alert"></div>
        <div class="stack" data-result hidden></div>
      </form>`
    );
    const form = body.querySelector('form');
    const query = (selector) => form.querySelector(selector);
    const field = (name) => form.elements.namedItem(name);
    const value = (name) => field(name).value;
    const set = (name, val) => {
      field(name).value = String(val);
    };
    const show = (group, visible) => {
      for (const el of form.querySelectorAll('[data-' + group + ']')) el.hidden = !visible;
    };
    const picture = () => ({ width: even(project.width), height: even(project.height), fps: project.fps });
    const defaults = {
      ...picture(),
      format: project.clips.some((clip) => project.tracks.find((t) => t.id === clip.trackId)?.type === 'video')
        ? 'mp4'
        : 'wav',
      channels: F.sound.channels(project),
      rate: 48000,
      depth: 24,
      mbps: 8,
      kbps: 192,
      hardware: 'no-preference',
      audio: true,
      art: true,
    };
    const small = Math.min(1, 1280 / Math.max(project.width, project.height));
    const builtIns = {
      custom: { name: 'Project settings', settings: defaults },
      share: {
        name: 'Compact · up to 1280 px',
        settings: {
          ...defaults,
          format: 'mp4',
          width: even(project.width * small),
          height: even(project.height * small),
          mbps: 3,
          kbps: 128,
          channels: 2,
        },
      },
      master: { name: 'High quality · 24 Mbps', settings: { ...defaults, format: 'mp4', mbps: 24, kbps: 320 } },
      mix: { name: 'Audio master · 24-bit WAV', settings: { ...defaults, format: 'wav', depth: 24 } },
    };
    const presets = F.get('output.presets', {});
    const refreshPresets = (id) => {
      field('preset').innerHTML = optionsHtml(
        Object.fromEntries(Object.entries({ ...builtIns, ...presets }).map(([key, item]) => [key, item.name]))
      );
      set('preset', id);
      query('[data-remove-preset]').disabled = !Object.hasOwn(presets, id);
    };
    const applySettings = (settings) => {
      for (const key of Object.keys(defaults)) {
        if (settings[key] == null) continue;
        if (field(key).type === 'checkbox') field(key).checked = settings[key];
        else set(key, settings[key]);
      }
      refresh(+settings.kbps);
    };
    const readSettings = () =>
      Object.fromEntries(
        Object.keys(defaults).map((key) => [key, field(key).type === 'checkbox' ? field(key).checked : value(key)])
      );
    const chooseTimes = () => {
      switch (value('range')) {
        case 'loop':
          return [F.a, Math.min(duration, F.b)];
        case 'clip':
        case 'region':
          return [Math.min(...selection.map((c) => c.start)), F.duration({ clips: selection })];
        case 'manual':
          return [+value('from'), +value('to')];
        default:
          return [0, duration];
      }
    };
    const activeProject = () => {
      if (value('range') !== 'clip') return project;
      return {
        ...project,
        clips: selection,
        tracks: project.tracks.filter((t) => selection.some((c) => c.trackId === t.id)),
      };
    };
    const currentSettings = () => ({
      width: +value('width'),
      height: +value('height'),
      fps: +value('fps'),
      bitrate: Math.round(+value('mbps') * 1e6),
      hardware: value('hardware'),
      channels: +value('channels'),
      rate: +value('rate'),
      depth: +value('depth'),
      audioBitrate: +value('kbps') * 1000,
      audio: field('audio').checked,
    });
    let revision = 0;
    async function checkSettings(format, from, to) {
      const stamp = ++revision;
      const errorBox = query('.ex-error');
      errorBox.textContent = '';
      const setDisabled = (disabled) => {
        query('[data-render]').disabled = disabled;
        if (canSave) query('[data-direct]').disabled = disabled;
      };
      setDisabled(false);
      if (format === 'copy' || isStill(format) || !(to > from)) return;
      const settings = currentSettings();
      const hasSound = F.sound.hasAudio(activeProject(), from, to);
      if (!isVideo(format) && !hasSound) {
        errorBox.textContent = 'No active audio in this range. Check the track mute and solo controls.';
        setDisabled(true);
        return;
      }
      if (!form.checkValidity()) return;
      try {
        await canRender(format === 'stems' ? 'wav' : format, { ...settings, audio: settings.audio && hasSound });
      } catch (error) {
        if (stamp !== revision) return;
        errorBox.textContent = error.message;
        setDisabled(true);
      }
    }
    function refresh(preferredKbps) {
      const format = value('format');
      const movie = isVideo(format),
        frame = isStill(format),
        copy = format === 'copy';
      const wav = format === 'wav' || format === 'stems';
      const sound = !copy && !frame && (!movie || field('audio').checked);
      show('range', !copy && !frame);
      show('time', !copy && !frame && value('range') === 'manual');
      show('picture', movie || frame);
      show('movie', movie);
      show('sound', sound);
      show('bits', wav);
      show('kbps', !wav);
      show('tags', !frame);
      show('embed', format !== 'stems');
      show('goal', movie);
      show('direct', !copy && format !== 'stems');
      query('[data-save-preset]').disabled = copy;
      const stereoOnly = format === 'mp3' || format === 'webm';
      if (stereoOnly) set('channels', 2);
      for (const option of field('channels').options) option.disabled = stereoOnly && option.value !== '2';
      for (const option of field('rate').options) {
        option.disabled = (option.value === '96000' && !wav) || (format === 'webm' && option.value !== '48000');
      }
      if (field('rate').selectedOptions[0]?.disabled) set('rate', 48000);
      const kbps = preferredKbps || +value('kbps');
      const options = +value('channels') === 2 ? [96, 128, 160, 192, 256, 320] : [384, 512, 640, 768];
      field('kbps').innerHTML = options.map((n) => '<option>' + n + '</option>').join('');
      set('kbps', options.includes(kbps) ? kbps : +value('channels') === 2 ? 192 : 640);
      const [from, to] = chooseTimes();
      const seconds = Math.max(0, to - from);
      let bits = movie ? +value('mbps') * 1e6 : 0;
      const stemCount = format === 'stems' ? validStems(activeProject(), from, to).length : 1;
      if (sound && (!movie || F.sound.hasAudio(activeProject(), from, to))) {
        bits += wav ? +value('depth') * +value('rate') * +value('channels') * stemCount : +value('kbps') * 1000;
      }
      let detail = F.time(from) + ' – ' + F.time(to);
      if (format === 'stems') detail += ' · ' + stemCount + ' active tracks in one ZIP';
      if (frame) detail = 'Current frame · ' + F.time(at);
      if (copy)
        detail =
          'Original ' +
          src.file.name +
          ' with project tags. Timeline edits are excluded. Unrecognised tags can be lost.';
      query('[data-detail]').textContent = detail;
      query('[data-estimate]').textContent = frame
        ? format.toUpperCase()
        : '≈ ' + sizeLabel(copy ? src.file.size : (seconds * bits) / 8);
      // Hidden groups must not block unrelated formats with stale invalid values.
      for (const input of form.querySelectorAll('input[type=number]'))
        input.disabled = !!input.closest('[hidden]');
      checkSettings(format, from, to);
    }
    const result = query('[data-result]');
    let controller, url;
    const clearResult = () => {
      if (url) URL.revokeObjectURL(url);
      url = null;
      result.replaceChildren();
      show('result', false);
    };
    const display = (blob, filename, format, saved) => {
      show('result', true);
      const previewType = isStill(format)
        ? 'img'
        : ['wav', 'mp3', 'm4a', 'aac', 'flac', 'opus', 'ogg'].includes(format)
          ? 'audio'
          : 'video';
      if (format !== 'stems') {
        const preview = document.createElement(previewType);
        preview.controls = true;
        preview.playsInline = true;
        preview.preload = 'metadata';
        url = URL.createObjectURL(blob);
        preview.src = url;
        preview.onerror = () => {
          const notice = document.createElement('span');
          notice.className = 'muted';
          notice.textContent = 'Preview unavailable for this format in this browser.';
          preview.replaceWith(notice);
        };
        result.append(preview);
      }
      const row = document.createElement('div');
      row.className = 'row';
      row.innerHTML =
        '<span class="grow"></span><button type="button" class="primary">' +
        F.icon('download') +
        (saved ? 'Save a copy' : 'Download') +
        '</button>';
      row.firstElementChild.textContent = (saved ? 'Saved · ' : '') + filename + ' · ' + sizeLabel(blob.size);
      row.lastElementChild.onclick = () => F.download(blob, filename);
      result.append(row);
      result.scrollIntoView({ block: 'nearest' });
    };
    async function run(direct) {
      if (controller || !form.reportValidity()) return;
      clearResult();
      const errorBox = query('.ex-error');
      errorBox.textContent = '';
      const format = value('format');
      const outputType = format === 'copy' ? ext(src.file) : format;
      const suffix = format === 'stems' ? 'zip' : outputType;
      const base = safeName(value('filename'));
      const filename = base.toLowerCase().endsWith('.' + suffix) ? base : base + '.' + suffix;
      const [from, to] = chooseTimes();
      if (format !== 'copy' && !isStill(format) && !(to > from)) {
        errorBox.textContent = 'Set the end after the start.';
        return;
      }
      controller = new AbortController();
      const signal = controller.signal;
      query('fieldset').disabled = true;
      const report = (ratio) => {
        query('progress').value = ratio;
        query('[data-percent]').textContent = Math.round(ratio * 100) + '%';
      };
      try {
        let handle;
        if (direct) {
          handle = await window.showSaveFilePicker({
            suggestedName: filename,
            types: [{ description: formats[format], accept: { [mimeTypes[format]]: ['.' + suffix] } }],
          });
        }
        assertActive(signal);
        show('work', true);
        report(0);
        query('[data-work]').scrollIntoView({ block: 'nearest' });
        const cover =
          !isStill(format) && format !== 'stems' && field('art').checked ? await F.poster.cover() : undefined;
        const o = {
          ...currentSettings(),
          format,
          from: isStill(format) ? at : from,
          to,
          metadata: project.metadata,
          signal,
          onProgress: report,
          cover,
          handle,
        };
        let blob;
        if (format === 'copy') {
          blob = await remux(src.file, project.metadata, field('art').checked ? cover : null, signal, report);
        } else if (format === 'stems') {
          blob = await renderStems(activeProject(), o);
        } else {
          blob = await render(isStill(format) ? project : activeProject(), o);
        }
        assertActive(signal);
        display(blob, handle?.name || filename, outputType, !!handle);
      } catch (error) {
        if (!signal.aborted && error.name !== 'AbortError') {
          errorBox.textContent = error.message || 'Unable to complete the export.';
          errorBox.scrollIntoView({ block: 'nearest' });
        }
      } finally {
        controller = null;
        query('fieldset').disabled = false;
        show('work', false);
      }
    }

    query('[data-save-preset]').onclick = async () => {
      const name = (await F.ask('Name this export preset', 'My export'))?.trim();
      if (!name) return;
      const id = F.id();
      presets[id] = { name, settings: readSettings() };
      F.set('output.presets', presets);
      refreshPresets(id);
    };
    query('[data-remove-preset]').onclick = async () => {
      const id = value('preset');
      if (!Object.hasOwn(presets, id) || !(await F.confirm('Remove the saved export preset?'))) return;
      delete presets[id];
      F.set('output.presets', presets);
      refreshPresets('custom');
      applySettings(defaults);
    };
    query('[data-match]').onclick = () => {
      for (const [key, val] of Object.entries(picture())) set(key, val);
      refresh();
    };
    query('[data-goal]').onclick = async () => {
      const [from, to] = chooseTimes();
      const settings = currentSettings();
      const audio = settings.audio && F.sound.hasAudio(activeProject(), from, to) ? settings.audioBitrate : 0;
      const estimate = ((to - from) * (settings.bitrate + audio)) / 8e6;
      const requested = await F.ask('Target file size in MB (approximate)', estimate.toFixed(2));
      if (!requested) return;
      // Reserve 2% for container overhead. Variable-bit-rate encoders may undershoot or exceed this estimate.
      const mbps = ((+requested * 8e6 * 0.98) / (to - from) - audio) / 1e6;
      if (!(mbps >= 0.01 && mbps <= 1000)) {
        query('.ex-error').textContent =
          'That size is outside the bitrate range. Adjust the target size or audio settings.';
        return;
      }
      set('mbps', mbps.toFixed(3));
      refresh();
    };
    query('[data-metadata]').onclick = metadata;
    query('[data-art]').onclick = () => F.poster.open();
    form.oninput = (event) => {
      const key = event.target.name;
      if (key === 'preset') {
        const id = value('preset');
        applySettings((presets[id] || builtIns[id]).settings);
        query('[data-remove-preset]').disabled = !Object.hasOwn(presets, id);
      } else {
        if (key === 'width') set('height', even((+value('width') * project.height) / project.width));
        if (key === 'height') set('width', even((+value('height') * project.width) / project.height));
        refresh();
      }
    };
    form.onsubmit = (event) => {
      event.preventDefault();
      run(false);
    };
    if (canSave) query('[data-direct]').onclick = () => run(true);
    query('[data-cancel]').onclick = () => controller?.abort();
    body.addEventListener('dispose', () => {
      controller?.abort();
      clearResult();
    });
    set('filename', safeName(project.name));
    refreshPresets('custom');
    applySettings(defaults);
  }

  F.output = { open, metadata, render, probe, remux, art, canRender, tagKeys, extensions };
})();
