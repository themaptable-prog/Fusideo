(() => {
  'use strict';
  const F = window.F;
  const sizeLabel = (bytes) => (bytes / 1e6).toFixed(1) + ' MB';
  const even = (n) => Math.max(2, 2 * Math.round(n / 2));

  function dimensions(asset, limit) {
    const scale = Math.min(1, limit / Math.max(asset.width, asset.height));
    return { width: even(asset.width * scale), height: even(asset.height * scale) };
  }

  async function codecFor(width, height, quality) {
    for (const codec of ['avc', 'vp9', 'vp8']) {
      if (await MB.canEncodeVideo(codec, { width, height, quality })) return codec;
    }
    throw new Error('No available video encoder at this resolution.');
  }

  async function create(asset, limit, signal, report) {
    const { width, height } = dimensions(asset, limit);
    const quality = new MB.Quality({ bitrate: Math.round(Math.max(450000, width * height * 4)) });
    const codec = await codecFor(width, height, quality);
    const input = new MB.Input({
      source: new MB.BlobSource(asset.file),
      formats: MB.ALL_FORMATS.filter((f) => f !== MB.HLS),
    });
    const format = codec === 'avc' ? new MB.Mp4OutputFormat({ fastStart: false }) : new MB.WebMOutputFormat();
    const output = new MB.Output({ format, target: new MB.BufferTarget() });
    let conversion;
    const stop = () => conversion.cancel().catch(() => {});
    try {
      signal.throwIfAborted();
      conversion = await MB.Conversion.init({
        input,
        output,
        tracks: 'primary',
        showWarnings: false,
        copy: false,
        tags: { creationTime: null },
        audio: { discard: true },
        video: {
          width,
          height,
          codec,
          quality,
          fit: 'fill',
          allowTransformationMetadata: false,
          keyFrameInterval: 0.5,
        },
      });
      if (!conversion.isValid) throw new Error('This source cannot be transcoded by the local video decoder.');
      conversion.onProgress = report;
      signal.throwIfAborted();
      signal.addEventListener('abort', stop, { once: true });
      await conversion.execute();
      signal.throwIfAborted();
      const blob = new Blob([output.target.buffer], { type: format.mimeType });
      const url = URL.createObjectURL(blob);
      // Playback uses HTMLVideoElement. Check actual browser playback before swapping the source.
      const video = document.createElement('video');
      video.muted = true;
      video.playsInline = true;
      try {
        const ready = F.once(video, 'loadeddata');
        video.src = url;
        await ready;
        signal.throwIfAborted();
        if (F.asset(asset.id) !== asset) throw new Error('Source was replaced.');
        return { url, info: width + ' × ' + height + ' · ' + sizeLabel(blob.size) };
      } catch (error) {
        URL.revokeObjectURL(url);
        throw error;
      } finally {
        video.removeAttribute('src');
        video.load();
      }
    } finally {
      signal.removeEventListener('abort', stop);
      input.dispose();
    }
  }

  function replace(asset, result) {
    if (asset.proxyUrl) URL.revokeObjectURL(asset.proxyUrl);
    asset.proxyUrl = result?.url;
    asset.proxyInfo = result?.info;
  }

  function open() {
    F.pause();
    const videos = [...F.assets.values()].filter(
      (a) => a.type === 'video' && a.file && !a.offline && !a.temporary
    );
    if (!videos.length) return F.toast('Import video to create playback proxies.');
    const selected = new Set(F.p.clips.filter((c) => F.selected.has(c.id)).map((c) => c.assetId));
    const useSelection = videos.some((asset) => selected.has(asset.id));
    const body = F.dialog(
      'Playback proxies',
      `
      <div class="stack">
        <p class="muted">Use lightweight video copies for this session. Audio, thumbnails and exports use the originals.</p>
        <div class="row wrap">
          <label class="row grow">Long edge
            <select aria-label="Proxy long edge">
              <option value="480">480 px</option>
              <option value="640" selected>640 px</option>
              <option value="960">960 px</option>
              <option value="1280">1280 px</option>
            </select>
          </label>
          <button data-all>All</button>
          <button data-none>None</button>
        </div>
        <div class="stack" data-videos>
          ${videos
            .map(
              (a, i) => `
          <label class="row">
            <input type="checkbox" value="${i}" ${!useSelection || selected.has(a.id) ? 'checked' : ''}>
            ${a.thumb ? '<img alt="" width="54" height="32" style="object-fit:cover" src="' + F.esc(a.thumb) + '">' : ''}
            <span class="grow" style="overflow-wrap:anywhere">${F.esc(a.name)}<br>
              <small>${a.width} × ${a.height} · ${sizeLabel(a.file.size)}</small>
            </span>
            <span data-info style="max-width:42%;overflow-wrap:anywhere"></span>
          </label>`
            )
            .join('')}
        </div>
        <progress max="1" value="0" hidden style="width:100%;accent-color:var(--accent)"></progress>
        <div class="row wrap">
          <button data-remove>Remove proxies</button>
          <span class="grow muted" data-summary></span>
          <button class="primary" data-start>Create proxies</button>
          <button data-stop hidden>Cancel</button>
        </div>
      </div>`
    );
    const query = (selector) => body.querySelector(selector);
    const checks = [...body.querySelectorAll('input')];
    const info = [...body.querySelectorAll('[data-info]')];
    const progress = query('progress');
    const chosen = () => checks.filter((c) => c.checked).map((c) => Number(c.value));
    let controller;
    function refresh() {
      const indices = chosen();
      for (const [i, asset] of videos.entries()) {
        info[i].textContent = asset.proxyUrl ? asset.proxyInfo : 'Original';
        info[i].style.color = asset.proxyUrl ? 'var(--accent)' : 'var(--muted)';
      }
      query('[data-remove]').disabled = !indices.some((i) => videos[i].proxyUrl);
      query('[data-start]').disabled = !indices.length;
      query('[data-summary]').textContent = indices.length + ' selected';
    }
    function busy(value) {
      for (const control of body.querySelectorAll('select,button:not([data-stop]),input'))
        control.disabled = value;
      query('[data-stop]').hidden = !value;
      query('[data-start]').hidden = value;
      progress.hidden = !value;
    }
    body.addEventListener('change', refresh);
    body.addEventListener('dispose', () => controller?.abort());
    for (const action of ['all', 'none'])
      query('[data-' + action + ']').onclick = () => {
        checks.forEach((c) => (c.checked = action === 'all'));
        refresh();
      };
    query('[data-stop]').onclick = () => controller?.abort();
    query('[data-remove]').onclick = () => {
      F.clearPlayback();
      for (const i of chosen()) replace(videos[i], null);
      F.refresh();
      refresh();
    };
    query('[data-start]').onclick = async () => {
      controller = new AbortController();
      const { signal } = controller;
      const limit = +query('select').value;
      const items = chosen();
      const errors = new Map();
      busy(true);
      progress.value = 0;
      try {
        for (const [n, i] of items.entries()) {
          if (signal.aborted) break;
          const asset = videos[i];
          query('[data-summary]').textContent = n + 1 + ' / ' + items.length;
          try {
            const result = await create(asset, limit, signal, (fraction) => {
              progress.value = (n + fraction) / items.length;
              info[i].textContent = Math.round(100 * fraction) + '%';
            });
            F.clearPlayback();
            replace(asset, result);
            info[i].textContent = result.info;
          } catch (error) {
            if (!signal.aborted) errors.set(i, error.message);
          }
        }
      } finally {
        controller = null;
        busy(false);
        refresh();
        for (const [i, error] of errors) {
          info[i].textContent = error;
          info[i].style.color = 'var(--danger)';
        }
        if (body.isConnected) F.refresh();
      }
    };
    refresh();
  }

  F.proxy = { open };
})();
