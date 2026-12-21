(function () {
  'use strict';
  const { $, esc, icon } = F;
  let projectHandle,
    revision = 0;
  const mediaPattern =
    /\.(?:mp4|mov|m4v|m4a|mkv|webm|avi|mp3|aac|flac|wav|aac|opus|ogg|oga|aiff?|jpg|jpeg|png|webp|gif|avif|heic)$/i;
  const isImage = (f) => f.type.startsWith('image/') || /\.(?:jpe?g|png|webp|gif|avif|heic)$/i.test(f.name);
  const entries = new WeakMap();
  F.once = (target, ev, limit = 12000) =>
    new Promise((resolve, reject) => {
      const clean = () => {
        clearTimeout(timer);
        target.removeEventListener(ev, ok);
        target.removeEventListener('error', fail);
      };
      const ok = () => {
        clean();
        resolve();
      };
      const fail = () => {
        clean();
        reject(new Error('The browser could not read this media.'));
      };
      const timer = setTimeout(fail, limit);
      target.addEventListener(ev, ok);
      target.addEventListener('error', fail);
    });
  const thumb = (source, width, height) => {
    const canvas = document.createElement('canvas');
    canvas.width = 340;
    canvas.height = Math.max(1, Math.round((340 * height) / width));
    canvas.getContext('2d').drawImage(source, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', 0.87);
  };
  function peaks(buffer, n = 1300) {
    const data = buffer.getChannelData(0);
    const values = [],
      width = data.length / n;
    let max = 0.01;
    for (let i = 0; i < n; i++) {
      let v = 0;
      const end = Math.round((i + 1) * width);
      for (let j = Math.round(i * width); j < end; j += Math.max(1, Math.floor(width / 300)))
        v = Math.max(v, Math.abs(data[j]));
      max = Math.max(max, v);
      values.push(v);
    }
    return values.map((p) => p / max);
  }
  F.baseAsset = async (file) => {
    const a = {
      id: F.id(),
      name: file.name,
      file,
      url: URL.createObjectURL(file),
      type: 'image',
      duration: 5,
      width: 0,
      height: 0,
      thumb: '',
      peaks: [],
      metadata: {},
      hasAudio: false,
      path: file.webkitRelativePath || file.name,
      ...entries.get(file),
    };
    let input;
    try {
      if (isImage(file)) {
        const img = new Image();
        img.src = a.url;
        await img.decode();
        a.width = img.naturalWidth;
        a.height = img.naturalHeight;
        a.img = img;
        a.thumb = thumb(img, a.width, a.height);
        return a;
      }
      input = new MB.Input({
        source: new MB.BlobSource(file),
        formats: MB.ALL_FORMATS.filter((f) => f !== MB.HLS),
      });
      const [vt, at] = await Promise.all([input.getPrimaryVideoTrack(), input.getPrimaryAudioTrack()]);
      if (!vt && !at) throw Error('No audio or video track');
      a.hasAudio = Boolean(at);
      a.type = vt ? 'video' : 'audio';
      a.duration = (await input.getDurationFromMetadata()) || (await input.computeDuration());
      if (!Number.isFinite(a.duration) || a.duration <= 0) throw Error('Unknown duration');
      if (vt) {
        a.width = await vt.getDisplayWidth();
        a.height = await vt.getDisplayHeight();
        const el = document.createElement('video');
        el.muted = true;
        el.playsInline = true;
        el.preload = 'auto';
        el.src = a.url;
        try {
          await F.once(el, 'loadeddata');
          const positions = [0.08, 0.52, 0.88];
          a.strip = [];
          for (const pos of positions) {
            el.currentTime = a.duration * pos;
            await F.once(el, 'seeked', 3500);
            a.strip.push(thumb(el, a.width, a.height));
          }
          a.thumb = a.strip[0];
        } catch {
          if (!a.strip?.length) {
            const canvas = await new MB.CanvasSink(vt, { width: 340 }).getCanvas(0);
            if (canvas) a.thumb = thumb(canvas.canvas, a.width, a.height);
          } else a.thumb = a.strip[0];
        } finally {
          el.removeAttribute('src');
          el.load();
        }
      }
      if (a.hasAudio && a.duration < 240) {
        const buffer = await F.sound.decode(a).catch(() => null);
        if (buffer) a.peaks = peaks(buffer);
      }
      a.metadata = await F.output.probe(file).catch(() => ({}));
      return a;
    } catch (err) {
      URL.revokeObjectURL(a.url);
      throw Error(`${a.name} · ${err.message}`);
    } finally {
      input?.dispose();
    }
  };
  function subtitleTime(t) {
    return t
      .replace(',', '.')
      .split(':')
      .reduce((v, n) => v * 60 + Number(n), 0);
  }
  async function captions(file) {
    const lines = (await file.text())
      .replace(/\r/g, '')
      .trim()
      .split(/\n\s*\n/);
    const track = F.track('video', file.name);
    for (const block of lines) {
      const fields = block.split('\n'),
        i = fields.findIndex((line) => line.includes('-->'));
      if (i < 0) continue;
      const [start, end] = fields[i].split('-->').map((t) => subtitleTime(t.trim().split(/\s/)[0]));
      if (!(end > start)) continue;
      const text = fields
        .slice(i + 1)
        .join('\n')
        .replace(/<[^>]+>/g, '');
      F.p.clips.push({
        ...F.makeClip(null, track.id, start),
        text,
        duration: end - start,
        shadow: true,
        y: F.p.height * 0.36,
        fontSize: F.p.height * 0.046,
        caption: true,
      });
    }
    if (F.p.clips.some((c) => c.trackId === track.id)) {
      F.p.tracks.unshift(track);
      F.commit('Import captions');
    } else F.toast('No timed captions found');
  }
  F.exportCaptions = () => {
    const ts = (t) => new Date(t * 1000).toISOString().slice(11, 23).replace('.', ',');
    const captions = F.p.clips.filter((c) => c.caption).sort((a, b) => a.start - b.start);
    if (!captions.length) return F.toast('No caption clips in this project');
    F.download(
      new Blob([
        captions.map((c, i) => `${i + 1}\n${ts(c.start)} --> ${ts(c.start + c.duration)}\n${c.text}\n`).join('\n'),
      ]),
      F.p.name + '.srt'
    );
  };
  F.importFiles = async (files) => {
    F.pause();
    const list = Array.from(files),
      added = [],
      errors = [];
    for (const file of list) {
      if (/\.(srt|vtt)$/i.test(file.name)) {
        await captions(file);
        continue;
      }
      if (
        !(mediaPattern.test(file.name) || /^(video|audio|image)\//.test(file.type)) ||
        /\.m3u8?$/i.test(file.name)
      ) {
        errors.push(file.name);
        continue;
      }
      try {
        const a = await F.baseAsset(file);
        const byName = [...F.assets.values()].filter(
          (b) => b.offline && b.name === a.name && b.size === file.size
        );
        const byPath = byName.filter((b) => b.path === a.path);
        const matches = byPath.length === 1 ? byPath : byName;
        if (matches.length === 1) a.id = matches[0].id;
        F.assets.set(a.id, a);
        added.push(a);
      } catch (e) {
        errors.push(e.message);
      }
    }
    if (errors.length) F.toast(`Skipped ${errors.length} unsupported or unreadable file(s) · ${errors[0]}`, 5200);
    if (added.length) {
      F.recentImports = added.map((a) => a.id);
      F.autosave();
      F.refresh();
    }
    return added;
  };
  F.pickFiles = async (folder = false) => {
    if (!folder || !window.showDirectoryPicker) return $(folder ? 'folder' : 'files').click();
    let root;
    try {
      root = await showDirectoryPicker({ mode: 'read' });
    } catch (e) {
      if (e.name === 'AbortError') return;
      return $('folder').click();
    }
    const files = [];
    async function visit(dir, path) {
      for await (const [name, handle] of dir.entries()) {
        if (handle.kind === 'directory') await visit(handle, `${path}${name}/`);
        else if (mediaPattern.test(name) || /\.(srt|vtt)$/i.test(name)) {
          const file = await handle.getFile();
          entries.set(file, { parent: dir, handle, path: path + name });
          files.push(file);
        }
      }
    }
    await visit(root, root.name + '/');
    await F.ingest(files);
  };
  F.ingest = async (files, auto = true) => {
    if (!files.length) return;
    const blank = !F.p.clips.length;
    F.toast(`Importing ${files.length} file${files.length > 1 ? 's' : ''}…`);
    const added = await F.importFiles(files);
    if (added.length) {
      F.bin('media');
      if (auto && blank && !F.p.clips.length) {
        F.add(added[0].id);
        F.timeline.fit();
      }
      F.toast(
        `${added.length} added to Media` +
          (added.length !== files.length ? ` · ${files.length - added.length} other files` : '')
      );
    }
  };
  for (const id of ['files', 'folder'])
    $(id).onchange = async (e) => {
      const files = Array.from(e.target.files);
      e.target.value = '';
      try {
        await F.ingest(files);
      } catch (err) {
        F.error(err);
      }
    };
  const manifest = () => ({
    app: 'Fusideo',
    version: '0.02',
    project: F.p,
    position: F.t,
    selection: [...F.selected],
    a: F.a,
    b: F.b,
    media: [...F.assets.values()]
      .filter((a) => !a.temporary)
      .map((a) => ({
        id: a.id,
        name: a.name,
        type: a.type,
        duration: a.duration,
        width: a.width,
        height: a.height,
        hasAudio: a.hasAudio,
        mime: a.file?.type ?? a.mime,
        size: a.file?.size ?? a.size,
        modified: a.file?.lastModified ?? a.modified,
        path: a.path,
        sample: a.sample,
      })),
  });
  F.autosave = () => {
    F.set('autosave', manifest());
    F.backupEdit?.(manifest());
    F.lastSaved = false;
    revision++;
  };
  const slug = (s) => s.replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').trim() || 'Fusideo';
  F.archivePlan = (onlyUsed = false) => {
    const state = manifest();
    if (onlyUsed) {
      // Include nested copies and references from thumbnails, masks and logos.
      const ids = new Set();
      const scan = (x) => {
        if (typeof x === 'string') ids.add(x);
        else if (x && typeof x === 'object') for (const part of Object.values(x)) scan(part);
      };
      scan(state.project);
      state.media = state.media.filter((a) => ids.has(a.id));
    }
    return state;
  };
  F.saveProject = async (copy = false, zip = false, onlyUsed = false) => {
    const state = F.archivePlan(zip && onlyUsed),
      snapshot = JSON.stringify(state, null, 2),
      savedRevision = revision;
    const name = slug(F.p.name) + (copy ? ' - copy' : '') + (zip ? '.zip' : '.fusideo');
    let handle = copy || zip ? null : projectHandle;
    if (!handle && window.showSaveFilePicker) {
      try {
        handle = await showSaveFilePicker({ suggestedName: name });
      } catch (e) {
        if (e.name === 'AbortError') return;
      }
    }
    let blob;
    if (zip) {
      if (state.media.reduce((n, a) => n + a.size, 0) > 4200000000)
        throw Error(
          'This archive exceeds the ZIP size limit. Save the linked project and keep the original media folders.'
        );
      const files = { 'project.fusideo': fflate.strToU8(snapshot) };
      for (const item of state.media) {
        const file = F.asset(item.id)?.file;
        if (!file) throw Error(`Relink ${item.name} before archiving`);
        files['media/' + item.id + '/' + slug(item.name)] = new Uint8Array(await file.arrayBuffer());
      }
      blob = new Blob([fflate.zipSync(files, { level: 0 })], { type: 'application/zip' });
    } else blob = new Blob([snapshot], { type: 'application/json' });
    if (handle) {
      const output = await handle.createWritable();
      try {
        await output.write(blob);
        await output.close();
      } catch (e) {
        await output.abort().catch(() => {});
        throw e;
      }
      if (!zip && !copy) projectHandle = handle;
    } else F.download(blob, name);
    if (savedRevision === revision && !onlyUsed) F.lastSaved = true;
    F.toast(handle ? 'Project saved' : 'Project download started');
  };
  const demoFile = (sample) => {
    const a = FusideoSample[sample];
    return new File([Uint8Array.from(atob(a.base64), (c) => c.charCodeAt(0))], a.name, {
      type: a.mime,
      lastModified: 0,
    });
  };
  const dispose = () => {
    F.pause();
    F.moveLayer = false;
    $('moveLayer').classList.remove('chosen');
    F.clearPlayback();
    F.recentImports = [];
    F.assets.forEach((a) => {
      if (a.url) URL.revokeObjectURL(a.url);
      if (a.proxyUrl) URL.revokeObjectURL(a.proxyUrl);
    });
    F.assets.clear();
    F.selected.clear();
    F.t = 0;
    F.a = F.b = null;
    F.loop = false;
    projectHandle = null;
  };
  const activate = () => {
    F.resetHistory();
    F.bin('media');
    F.refresh();
    F.timeline.fit();
    F.inspector(F.trackOf(F.clip())?.type || 'video');
    F.autosave();
    F.lastSaved = true;
  };
  F.startProject = async (demo = false, first = false) => {
    if (F.flows.running?.()) return F.toast('Finish or stop the active batch before switching projects.');
    if (
      !first &&
      !F.lastSaved &&
      !(await F.confirm('Close this project and start another? Save a copy first to keep this edit.'))
    )
      return;
    F.pause();
    const list = [];
    if (demo) {
      const loaded = await Promise.allSettled(
        FusideoSample.map(async (_, i) => {
          const a = await F.baseAsset(demoFile(i));
          a.sample = i;
          a.id = 'sample-' + i;
          return a;
        })
      );
      for (const result of loaded)
        if (result.status === 'fulfilled') list.push(result.value);
        else F.error(result.reason);
    }
    dispose();
    F.p = F.blank(demo ? 'Pacific Drift' : 'Untitled');
    if (demo && list.length) {
      const [titles, video, music, wash] = F.p.tracks;
      music.name = 'Music';
      wash.name = 'Ambience';
      let t = 0;
      for (const a of list) {
        F.assets.set(a.id, a);
        if (a.type === 'video') {
          const c = F.makeClip(a, video.id, t);
          c.duration = Math.round(c.duration);
          F.p.clips.push(c);
          t += c.duration;
        } else F.p.clips.push({ ...F.makeClip(a, a.sample === 4 ? music.id : wash.id, 0), duration: 28 });
      }
      if (t > 0) {
        F.t = 2.4;
        F.selected.add(F.p.clips[0].id);
        F.p.clips.push({
          ...F.makeClip(null, titles.id, 8.25),
          text: 'Pacific Drift',
          duration: 4.2,
          bold: true,
          fontSize: 112,
          shadow: true,
        });
      }
    }
    activate();
  };
  function validate(m) {
    const p = m?.project;
    if (
      m?.app !== 'Fusideo' ||
      !Array.isArray(m.media) ||
      !Array.isArray(p?.tracks) ||
      !Array.isArray(p.clips) ||
      !(p.width > 0 && p.height > 0 && p.fps > 0 && p.width <= 16384 && p.height <= 16384 && p.fps <= 240)
    )
      throw Error('Invalid Fusideo project');
    const ids = new Set();
    for (const obj of [...p.tracks, ...p.clips, ...m.media]) {
      if (!/^[a-zA-Z0-9_-]{1,128}$/.test(obj.id) || ids.has(obj.id)) throw Error('Invalid project identifier');
      ids.add(obj.id);
    }
    for (const c of p.clips)
      if (
        (c.assetId && !m.media.some((a) => a.id === c.assetId)) ||
        !p.tracks.some((t) => t.id === c.trackId) ||
        !Number.isFinite(c.start) ||
        !Number.isFinite(c.duration) ||
        !(c.duration > 0)
      )
        throw Error('Invalid timeline clip');
  }
  async function open(m, archive, handle) {
    if (F.flows.running?.()) throw Error('Finish or stop the active batch before switching projects.');
    validate(m);
    const next = [];
    for (const item of m.media) {
      const bytes = archive?.['media/' + item.id + '/' + slug(item.name)];
      let file = bytes
        ? new File([bytes], item.name, { type: item.mime || '', lastModified: item.modified })
        : undefined;
      if (!file && Number.isInteger(item.sample) && FusideoSample[item.sample]) file = demoFile(item.sample);
      if (!file)
        file = [...F.assets.values()].find(
          (a) =>
            a.file &&
            a.file.name === item.name &&
            a.file.size === item.size &&
            a.file.lastModified === item.modified
        )?.file;
      if (file) {
        try {
          next.push({ ...(await F.baseAsset(file)), id: item.id, sample: item.sample, path: item.path });
          continue;
        } catch {}
      }
      next.push({
        id: item.id,
        name: item.name,
        type: item.type,
        duration: item.duration,
        width: item.width,
        height: item.height,
        hasAudio: item.hasAudio,
        mime: item.mime,
        size: item.size,
        modified: item.modified,
        path: item.path,
        offline: true,
        thumb: '',
        peaks: [],
      });
    }
    dispose();
    F.p = m.project;
    projectHandle = handle;
    for (const a of next) F.assets.set(a.id, a);
    F.t = m.position || 0;
    F.selected = new Set(m.selection || []);
    F.a = m.a ?? null;
    F.b = m.b ?? null;
    activate();
    const count = next.filter((a) => a.offline).length;
    if (count) F.relink();
  }
  F.relink = () => {
    const missing = [...F.assets.values()].filter((a) => a.offline);
    if (!missing.length) return F.toast('All sources are available');
    const body = F.dialog(
      'Relink media',
      `<div class="stack"><p>Choose the original files or their folder. Fusideo matches each missing file by name and size.</p>${missing.map((a) => `<button data-file="${esc(a.id)}">${icon('file-question')}${esc(a.path || a.name)}</button>`).join('')}<div class="row"><button data-folder>Choose folder</button><button class="primary" data-files>Choose files</button></div></div>`
    );
    body.querySelector('[data-folder]').onclick = () => {
      body.close();
      F.pickFiles(true).catch(F.error);
    };
    body.querySelector('[data-files]').onclick = () => {
      body.close();
      $('files').click();
    };
    body.querySelectorAll('[data-file]').forEach(
      (b) =>
        (b.onclick = () => {
          const input = document.createElement('input');
          input.type = 'file';
          input.onchange = async () => {
            try {
              const id = b.dataset.file;
              const a = await F.baseAsset(input.files[0]);
              if (a.type !== F.asset(id).type) throw Error('Choose the same media type');
              F.assets.set(id, { ...a, id });
              F.commit();
              b.remove();
              if (!body.querySelector('[data-file]')) body.close();
            } catch (e) {
              F.error(e);
            }
          };
          input.click();
        })
    );
  };
  const readProject = async (file, handle) => {
    if (!F.lastSaved && !(await F.confirm('Replace this edit with the selected project?'))) return;
    if (/\.zip$/i.test(file.name)) {
      const files = fflate.unzipSync(new Uint8Array(await file.arrayBuffer()));
      if (!files['project.fusideo']) throw Error('Select a Fusideo project archive');
      return open(JSON.parse(fflate.strFromU8(files['project.fusideo'])), files, null);
    }
    return open(JSON.parse(await file.text()), null, handle);
  };
  $('openProject').onchange = (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (file) readProject(file).catch(F.error);
  };
  F.openProject = async () => {
    if (window.showOpenFilePicker) {
      try {
        const [handle] = await showOpenFilePicker({ multiple: false });
        return await readProject(await handle.getFile(), handle);
      } catch (e) {
        if (e.name === 'AbortError') return;
        if (e.name !== 'SecurityError') throw e;
      }
    }
    $('openProject').click();
  };
  F.restoreCheckpoint = async (state) => {
    await open(state);
    F.lastSaved = false;
  };
  F.boot = async () => {
    const state = F.get('autosave', null);
    if (state) {
      try {
        await open(state);
        F.lastSaved = false;
        return;
      } catch (e) {
        F.error(e);
      }
    }
    await F.startProject(true, true);
  };
})();
