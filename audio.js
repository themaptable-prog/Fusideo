/* Fusideo · Local PCM mixer. Channel order follows WAVE speaker masks. */
(() => {
  'use strict';
  const F = window.F;
  const speakers = ['FL', 'FR', 'C', 'LFE', 'BL', 'BR', 'SL', 'SR'];
  const speakerNames = [
    'Front left',
    'Front right',
    'Centre',
    'Low frequency',
    'Back left',
    'Back right',
    'Side left',
    'Side right',
  ];
  const frequencies = [60, 125, 250, 500, 1000, 2000, 4000, 10000];
  const defaults = {
    gain: 0,
    pan: 0,
    depth: 0,
    width: 100,
    centre: 0,
    bass: 0,
    fadeIn: 0,
    fadeOut: 0,
    gate: -90,
    threshold: -18,
    ratio: 1,
    attack: 8,
    release: 110,
    makeup: 0,
    room: 0,
    delay: 0,
    delayMs: 260,
    highPass: 0,
    lowPass: 20000,
    duck: -12,
    semitones: 0,
    normTarget: -1,
    ceiling: -0.5,
  };
  const range = (value, low, high) => Math.min(high, Math.max(low, value));
  const linear = (db) => (db <= -90 ? 0 : 10 ** (db / 20));
  const dB = (value) => Math.max(-120, 20 * Math.log10(Math.max(value, 1e-6)));
  const zeros = (count, n) => Array.from({ length: count }, () => new Float32Array(n));
  const channels = (p) => ([2, 6, 8].includes(+p.master?.channels) ? +p.master.channels : 2);
  const volumePeaks = new WeakMap();
  const filePeaks = new WeakMap();
  const pitchAnchors = new WeakMap();
  const alternateStreams = new WeakMap();
  const streamLabels = new WeakMap();
  const decoded = new WeakMap();
  const cached = [];
  let cachedBytes = 0;
  const abort = (signal) => {
    if (signal?.aborted) throw new DOMException('Audio render cancelled', 'AbortError');
  };
  function meters(buffer) {
    if (!buffer) return [];
    if (!volumePeaks.has(buffer)) {
      const values = [];
      for (let c = 0; c < buffer.numberOfChannels; c++) {
        let peak = 0;
        const samples = buffer.getChannelData(c);
        for (let i = 0; i < samples.length; i++) peak = Math.max(peak, Math.abs(samples[i]));
        values.push(peak);
      }
      volumePeaks.set(buffer, values);
    }
    return [...volumePeaks.get(buffer)];
  }
  function identityFor(asset, stream) {
    if (stream == null) return asset.file || asset.buffer || asset;
    const key = asset.file || asset;
    if (!alternateStreams.has(key)) alternateStreams.set(key, new Map());
    const ids = alternateStreams.get(key);
    if (!ids.has(stream)) ids.set(stream, {});
    return ids.get(stream);
  }
  function localInput(file) {
    return new MB.Input({ formats: MB.ALL_FORMATS.filter((f) => f !== MB.HLS), source: new MB.BlobSource(file) });
  }
  async function chooseTrack(input, stream) {
    if (stream == null) return input.getPrimaryAudioTrack();
    const list = await input.getAudioTracks();
    if (!list[stream]) throw new Error('Missing audio stream ' + (stream + 1) + '.');
    return list[stream];
  }
  async function listStreams(file) {
    if (streamLabels.has(file)) return streamLabels.get(file);
    const input = localInput(file);
    try {
      const tracks = await input.getAudioTracks();
      const labels = await Promise.all(
        tracks.map(async (track, i) => {
          const language = await track.getLanguageCode();
          const name = (await track.getName()) || (language === 'und' ? '' : language);
          return [i + 1, name, (await track.getNumberOfChannels()) + ' ch'].filter(Boolean).join(' · ');
        })
      );
      streamLabels.set(file, labels);
      return labels;
    } finally {
      input.dispose();
    }
  }
  async function demuxAudio(file, span, stream) {
    const input = localInput(file);
    try {
      const track = await chooseTrack(input, stream);
      if (!track) return null;
      const sampleRate = await track.getSampleRate();
      const numberOfChannels = await track.getNumberOfChannels();
      const start = Math.min(0, await input.getFirstTimestamp()) + (span?.start || 0);
      const length = Math.ceil(
        (span ? span.end - span.start : (await track.computeDuration()) - start) * sampleRate
      );
      const result = new AudioBuffer({ sampleRate, numberOfChannels, length });
      const sink = new MB.AudioBufferSink(track);
      let count = 0;
      for await (const { buffer, timestamp } of sink.buffers(
        span ? start : undefined,
        span ? start + length / sampleRate : undefined
      )) {
        abort(span?.signal);
        const offset = Math.round((timestamp - start) * sampleRate);
        if (offset >= length || offset + buffer.length <= 0) continue;
        for (let c = 0; c < Math.min(numberOfChannels, buffer.numberOfChannels); c++) {
          result.copyToChannel(buffer.getChannelData(c).subarray(Math.max(0, -offset)), c, Math.max(0, offset));
        }
        count++;
      }
      return count || span ? result : null;
    } finally {
      input.dispose();
    }
  }
  async function readAudio(asset, stream) {
    if (stream != null) return demuxAudio(asset.file, undefined, stream);
    if (asset.buffer?.getChannelData) return asset.buffer;
    if (!asset.file || asset.type === 'image' || (asset.hasAudio === false && asset.type !== 'audio')) return null;
    const web = async () => {
      const context = new OfflineAudioContext(2, 1, 48000);
      return context.decodeAudioData(await asset.file.arrayBuffer());
    };
    const demux = () => demuxAudio(asset.file);
    const methods = asset.type === 'video' || asset.file.size > 32e6 ? [demux, web] : [web, demux];
    for (const method of methods) {
      try {
        const data = await method();
        if (data) return data;
      } catch {
        /* Try the other local decoder. */
      }
    }
    return null;
  }
  async function decode(asset, stream) {
    if (!asset) return null;
    const identity = identityFor(asset, stream);
    if (!decoded.has(identity)) {
      decoded.set(
        identity,
        readAudio(asset, stream)
          .then((buffer) => {
            const bytes = buffer ? buffer.length * buffer.numberOfChannels * 4 : 0;
            cachedBytes += bytes;
            cached.push({ identity, bytes });
            while ((cachedBytes > 256e6 || cached.length > 32) && cached.length > 1) {
              const stale = cached.shift();
              cachedBytes -= stale.bytes;
              decoded.delete(stale.identity);
            }
            return buffer;
          })
          .catch((error) => {
            decoded.delete(identity);
            throw error;
          })
      );
    }
    return decoded.get(identity);
  }
  async function scanPeak(asset, stream, signal) {
    const identity = identityFor(asset, stream);
    if (filePeaks.has(identity)) return filePeaks.get(identity);
    const input = localInput(asset.file);
    let peak = 0;
    try {
      const track = await chooseTrack(input, stream);
      const sink = new MB.AudioBufferSink(track);
      for await (const { buffer } of sink.buffers()) {
        abort(signal);
        peak = Math.max(peak, ...meters(buffer));
      }
      filePeaks.set(identity, peak);
      return peak;
    } finally {
      input.dispose();
    }
  }
  function sourceAt(clip, asset, t) {
    if (F.fx?.sourceTime) return F.fx.sourceTime(clip, asset, t);
    return (clip.in || 0) + (clip.reverse ? clip.duration - t : t) * (clip.speed ?? 1);
  }
  async function readSpan(asset, clip, offset, size, rate, signal) {
    // Decode only the part needed by this block for long sources. Keep enough padding for pitch overlaps.
    const stream = clip.audioStream;
    if (asset.duration > 300 && asset.file && !decoded.has(identityFor(asset, stream))) {
      const left = sourceAt(clip, asset, offset / rate);
      const right = sourceAt(clip, asset, (offset + size) / rate);
      const start = Math.max(0, Math.floor(Math.min(left, right) - 0.25));
      const end = Math.max(start + 1, Math.ceil(Math.max(left, right) + 0.25));
      try {
        const buffer = await demuxAudio(asset.file, { start, end, signal }, stream);
        const peak = buffer && clip.audio?.normalize ? await scanPeak(asset, stream, signal) : 0;
        return { buffer, sourceOffset: start, peak };
      } catch (error) {
        abort(signal);
        if (asset.duration > 1200 || asset.file.size > 256e6) {
          throw new Error(
            'This device cannot decode long clips in this format. Convert the audio to PCM WAV first.'
          );
        }
      }
    }
    const buffer = await decode(asset, stream);
    return { buffer, sourceOffset: 0, peak: buffer && clip.audio?.normalize ? Math.max(...meters(buffer)) : 0 };
  }
  function hasSource(clip) {
    const source = F.asset(clip.assetId);
    return (
      !clip.muted && source && (source.type === 'audio' || (source.type === 'video' && source.hasAudio !== false))
    );
  }
  function active(p, from, to) {
    const solo = p.tracks.some((t) => t.solo);
    return p.tracks
      .filter((t) => !t.mute && (!solo || t.solo))
      .map((track) => ({
        track,
        clips: p.clips.filter(
          (c) => c.trackId === track.id && c.start < to && c.start + c.duration > from && hasSource(c)
        ),
      }))
      .filter((row) => row.clips.length);
  }
  function hasAudio(p, from = 0, to = Infinity) {
    return !!active(p, from, to).length;
  }

  // Times on a clip are relative to its visible start, track curves use project time.
  function value(a, key, time) {
    const keys = a.keys?.[key];
    if (!keys?.length) return a[key] ?? defaults[key] ?? 0;
    if (time <= keys[0].t) return keys[0].v;
    for (let i = 1; i < keys.length; i++) {
      const left = keys[i - 1],
        right = keys[i];
      if (time > right.t) continue;
      if (time === right.t) return right.v;
      if (left.curve === 'hold') return left.v;
      const u = (time - left.t) / (right.t - left.t);
      const v = left.curve === 'ease' ? u * u * (3 - 2 * u) : u;
      return left.v + v * (right.v - left.v);
    }
    return keys.at(-1).v;
  }
  function shiftKeys(clip, delta) {
    if (clip.audio?.keys)
      for (const points of Object.values(clip.audio.keys)) for (const key of points) key.t += delta;
  }
  function at(data, x) {
    if (x < 0 || x >= data.length) return 0;
    const i = Math.floor(x);
    return data[i] + ((data[i + 1] ?? data[i]) - data[i]) * (x - i);
  }
  // Match neighbouring grains by phase. This avoids comb filtering sustained notes.
  function matchGrain(data, expected, previous, delta, hop, sr, low, high) {
    if (previous === undefined || Math.abs(expected - hop * delta - previous) < 0.001) return expected;
    const step = Math.max(1, Math.round(sr / 12000)),
      radius = Math.round(sr * 0.009);
    if (previous < low || previous >= high || expected < low || expected >= high) return expected;
    const reference = new Float32Array(64);
    let power = 0;
    for (let j = 0; j < reference.length; j++) {
      const s = (reference[j] = at(data, previous + (delta * hop * (j + 0.5)) / reference.length));
      power += s * s;
    }
    if (power < 1e-8) return expected;
    let best = -Infinity,
      lag = 0;
    const compare = (i) => {
      const head = expected + i;
      if (head < low || head >= high) return;
      let testPower = 0,
        dot = 0;
      for (let j = 0; j < reference.length; j++) {
        const s = at(data, head + delta * hop * ((j + 0.5) / reference.length - 1));
        dot += s * reference[j];
        testPower += s * s;
      }
      const correlation = dot / Math.sqrt(power * testPower + 1e-24) - 0.018 * (i / radius) ** 2;
      if (correlation > best) {
        lag = i;
        best = correlation;
      }
    };
    for (let i = -radius; i <= radius; i += step) compare(i);
    const coarse = lag;
    for (let i = coarse - step; i <= coarse + step; i++) compare(i);
    return expected + lag;
  }
  function sourcePCM(clip, asset, buffer, offset, n, rate, sourceOffset) {
    const a = clip.audio || {},
      sr = buffer.sampleRate;
    const position = (t) => {
      t = range(t, 0, clip.duration);
      const seconds = sourceAt(clip, asset, t);
      const sample = (seconds - sourceOffset) * sr - (clip.reverse ? 1 : 0);
      return Math.abs(sample - Math.round(sample)) < 1e-7 ? Math.round(sample) : sample;
    };
    const input = Array.from({ length: Math.min(8, buffer.numberOfChannels) }, (_, c) => buffer.getChannelData(c));
    const output = zeros(input.length, n);
    const hop = Math.round(rate * 0.025);
    if (a.preservePitch || a.semitones) {
      // Hann overlap-add with a fixed pitch inside each grain, even while the clip speed changes.
      const delta = (((clip.reverse ? -1 : 1) * sr) / rate) * 2 ** ((a.semitones || 0) / 12);
      const low = Math.max(0, ((clip.in || 0) - sourceOffset) * sr);
      const high = Math.min(buffer.length, low + clip.duration * (clip.speed || 1) * sr);
      const identity = JSON.stringify([
        asset.id,
        clip.audioStream,
        clip.in,
        clip.duration,
        clip.speed,
        delta,
        clip.fx?.filter((f) => f.type === 'speed'),
      ]);
      if (pitchAnchors.get(clip)?.identity !== identity) pitchAnchors.set(clip, { identity, points: new Map() });
      const points = pitchAnchors.get(clip).points;
      let previous;
      for (let centre = -((offset % hop) + hop) % hop; centre < n + hop; centre += hop) {
        const timestamp = offset + centre;
        const expected =
          position(timestamp / rate) + (timestamp - range(timestamp, 0, clip.duration * rate)) * delta;
        const sample = points.has(timestamp)
          ? points.get(timestamp) - sourceOffset * sr
          : matchGrain(input[0], expected, previous, delta, hop, sr, low, high);
        previous = sample;
        points.set(timestamp, sample + sourceOffset * sr);
        for (let i = Math.max(0, centre - hop); i < Math.min(n, centre + hop); i++) {
          const weight = 0.5 + 0.5 * Math.cos((Math.PI * (i - centre)) / hop);
          const index = sample + (i - centre) * delta;
          if (index < low || index >= high) continue;
          for (let c = 0; c < input.length; c++) output[c][i] += weight * at(input[c], index);
        }
      }
    } else {
      for (let i = 0; i < n; i += 128) {
        const end = Math.min(n, i + 128);
        const startSample = position((offset + i) / rate);
        const step = (position((offset + end) / rate) - startSample) / (end - i);
        for (let c = 0; c < input.length; c++) {
          const data = input[c],
            out = output[c];
          for (let j = i; j < end; j++) out[j] = at(data, startSample + (j - i) * step);
        }
      }
    }
    return output;
  }
  function silenceCuts(clip, data, offset, n, rate) {
    for (const cut of clip.ranges || []) {
      if (!cut.mute) continue;
      const start = range(Math.round(cut.start * rate) - offset, 0, n);
      const end = range(Math.round(cut.end * rate) - offset, 0, n);
      for (const samples of data) samples.fill(0, start, end);
    }
  }
  // Cookbook biquads in transposed direct form II, one pair of states per discrete channel.
  function biquad(data, rate, type, hz, q, gain = 0) {
    const w = (2 * Math.PI * range(hz, 5, rate * 0.485)) / rate;
    const cos = Math.cos(w),
      alpha = Math.sin(w) / (2 * q),
      A = 10 ** (gain / 40);
    let a0 = 1 + alpha,
      a1 = -2 * cos,
      a2 = 1 - alpha,
      b0,
      b1,
      b2;
    if (type === 'peak') {
      b0 = 1 + alpha * A;
      b1 = a1;
      b2 = 1 - alpha * A;
      a0 = 1 + alpha / A;
      a2 = 1 - alpha / A;
    } else {
      const sign = type === 'low' ? -1 : 1;
      b0 = b2 = (1 + sign * cos) / 2;
      b1 = -sign * 2 * b0;
    }
    b0 /= a0;
    b1 /= a0;
    b2 /= a0;
    a1 /= a0;
    a2 /= a0;
    for (const channel of data) {
      let x = 0,
        y = 0;
      for (let i = 0; i < channel.length; i++) {
        const input = channel[i];
        const out = input * b0 + x;
        x = input * b1 - out * a1 + y;
        y = input * b2 - out * a2;
        channel[i] = out;
      }
    }
  }
  function process(data, a, rate) {
    if (a.highPass) biquad(data, rate, 'high', a.highPass, 0.707);
    if (a.lowPass && a.lowPass < 20000) biquad(data, rate, 'low', a.lowPass, 0.707);
    if (!a.bypassEQ)
      for (const band of a.eq || []) {
        if (band.db) biquad(data, rate, 'peak', band.hz, band.q, band.db);
      }
    if (a.ratio > 1 || a.gate > -90 || a.makeup) {
      const threshold = linear(a.threshold ?? -18),
        gate = linear(a.gate ?? -90);
      const attack = Math.exp(-1 / (((a.attack || 8) * rate) / 1000));
      const release = Math.exp(-1 / (((a.release || 110) * rate) / 1000));
      const makeup = linear(a.makeup || 0);
      let envelope = 0,
        mix = 1;
      for (let i = 0; i < data[0].length; i++) {
        let peak = 0;
        for (let c = 0; c < data.length; c++) peak = Math.max(peak, Math.abs(data[c][i]));
        envelope = Math.max(peak, envelope * release);
        const target =
          envelope < gate
            ? 0
            : a.ratio > 1 && envelope > threshold
              ? (threshold / envelope) ** (1 - 1 / a.ratio)
              : 1;
        const smooth = target < mix || mix < 0.2 ? attack : release;
        mix = target + (mix - target) * smooth;
        for (let c = 0; c < data.length; c++) data[c][i] *= makeup * mix;
      }
    }
    if (a.delay || a.room) {
      const taps = [];
      if (a.delay) taps.push([a.delayMs || 260, a.delay / 100]);
      if (a.room)
        for (const ms of [19, 31, 47, 71, 107, 151, 233, 329])
          taps.push([ms, (a.room / 340) * Math.exp(-ms / 150)]);
      for (let c = 0; c < data.length; c++) {
        const ch = data[c];
        const dry = ch.slice();
        for (const [ms, level] of taps) {
          const distance = Math.round((ms * rate) / 1000);
          for (let j = distance; j < dry.length; j++) ch[j] += dry[j - distance] * level;
        }
      }
    }
  }
  function downmix(data, target) {
    const src = data.length;
    if (src === target) return data;
    const output = zeros(target, data[0].length);
    if (src === 1) {
      output[0].set(data[0]);
      output[1].set(data[0]);
      return output;
    }
    // A quad recording carries rear channels at indexes 2,3. Surround output omits LFE in stereo folds.
    const labels = src === 4 ? [0, 1, 4, 5] : src === 5 ? [0, 1, 2, 4, 5] : [0, 1, 2, 3, 4, 5, 6, 7];
    function add(c, input, gain) {
      const dst = output[c];
      for (let j = 0; j < dst.length; j++) dst[j] += input[j] * gain;
    }
    for (let c = 0; c < src; c++) {
      const label = labels[c];
      if (label < target) output[label].set(data[c]);
      else if (target === 6) add(label - 2, data[c], Math.SQRT1_2);
      else if (label === 2) {
        add(0, data[c], Math.SQRT1_2);
        add(1, data[c], Math.SQRT1_2);
      } else if (label >= 4) add(label % 2, data[c], Math.SQRT1_2);
    }
    return output;
  }
  function stage(data, a, offset, rate, length, norm = 1, duck = null) {
    const n = data[0].length,
      count = data.length;
    const bass = count > 2 && (a.bass || a.keys?.bass?.length) ? new Float32Array(n) : null;
    const hasPosition =
      a.pan ||
      a.depth ||
      a.centre ||
      (a.width != null && a.width !== 100) ||
      ['width', 'pan', 'depth', 'centre'].some((key) => a.keys?.[key]?.length);
    const adjustPairs =
      count > 2 &&
      (a.pan ||
        (a.width != null && a.width !== 100) ||
        a.keys?.pan?.length ||
        a.keys?.width?.length ||
        (a.routing && a.routing !== 'normal'));
    const fadeIn = (a.fadeIn || 0) * rate,
      fadeOut = (a.fadeOut || 0) * rate;
    const auto = a.keys || {};
    const solo = a.speakerSolo >= 0 && a.speakerSolo < count ? a.speakerSolo : null;
    const trims = data.map((_, c) =>
      a.speakerMute?.[c] || (solo != null && solo !== c) ? 0 : linear(a.trims?.[c] || 0)
    );
    for (let i = 0; i < n; i += 64) {
      const stop = Math.min(i + 64, n),
        time = (offset + i) / rate;
      let gain = linear(value(a, 'gain', time)) * norm;
      const next = auto.gain?.length ? linear(value(a, 'gain', (offset + stop) / rate)) * norm : gain;
      const slope = (next - gain) / (stop - i);
      const send = bass ? value(a, 'bass', time) / 100 : 0;
      const pan = value(a, 'pan', time) / 100,
        width = value(a, 'width', time) / 100;
      const left = Math.cos((Math.max(0, pan) * Math.PI) / 2);
      const right = Math.cos((Math.min(0, pan) * Math.PI) / 2);
      const depth = count > 2 ? value(a, 'depth', time) / 100 : 0;
      const centre = count > 2 ? value(a, 'centre', time) / 100 : 0;
      const speakerAngle = depth * (count === 8 ? Math.PI : Math.PI / 2);
      const front = Math.cos(Math.min(Math.PI / 2, speakerAngle)) * Math.cos((centre * Math.PI) / 2);
      const mid = Math.sin((centre * Math.PI) / 2) * Math.cos(Math.min(Math.PI / 2, speakerAngle));
      const back = count === 8 ? Math.max(0, -Math.cos(speakerAngle)) : Math.sin(speakerAngle);
      const side = count === 8 ? Math.sin(speakerAngle) : 0;
      for (let j = i; j < stop; j++, gain += slope) {
        let scale = gain;
        if (fadeIn) scale *= Math.min(1, (offset + j) / fadeIn);
        if (fadeOut) scale *= Math.min(1, (length - 1 - offset - j) / fadeOut);
        if (duck) scale *= duck[j];
        // Preserve already positioned sounds on child buses. Balance and width
        // address each existing left/right pair, while depth places new fronts.
        if (hasPosition || bass || a.routing) {
          // Process rear/side channels before adding any front sends to them.
          for (let c = adjustPairs ? count - 2 : 0; c >= 0; c -= 2) {
            if (c === 2) continue; // Centre and LFE aren't a stereo pair.
            let l = data[c][j],
              r = data[c + 1][j];
            if (a.routing === 'swap') [l, r] = [r, l];
            if (a.routing === 'left') r = l;
            if (a.routing === 'right') l = r;
            const mono = (l + r) * 0.5;
            const spread = a.routing === 'mono' ? 0 : (l - r) * width * 0.5;
            l = (mono + spread) * left;
            r = (mono - spread) * right;
            if (c === 0 && count > 2) {
              data[2][j] += (l + r) * 0.5 * mid;
              data[4][j] += l * back;
              data[5][j] += r * back;
              if (bass) bass[j] = mono * send;
              if (count === 8) {
                data[6][j] += l * side;
                data[7][j] += r * side;
              }
              l *= front;
              r *= front;
            }
            data[c][j] = l;
            data[c + 1][j] = r;
          }
        }
        for (let c = 0; c < count; c++) data[c][j] *= scale * trims[c];
        if (bass) bass[j] *= scale * trims[3];
      }
    }
    if (bass) {
      biquad([bass], rate, 'low', 120, 0.707);
      for (let i = 0; i < n; i++) data[3][i] += bass[i];
    }
    // A complete copy lets A→B and B→A swap without writing over either input.
    if (a.routes) {
      const mapped = zeros(count, n);
      for (let c = 0; c < count; c++) {
        const route = a.routes[c];
        const destination = Number.isInteger(route) && route >= 0 && route < count ? route : c;
        for (let i = 0; i < n; i++) mapped[destination][i] += data[c][i];
      }
      for (let c = 0; c < count; c++) data[c] = mapped[c];
    }
  }
  function addTo(output, data, offset = 0) {
    for (let c = 0; c < output.length; c++) {
      const to = output[c],
        source = data[c];
      for (let j = 0; j < source.length; j++) to[offset + j] += source[j];
    }
  }
  function duckCurve(envelope, amount, rate) {
    const curve = new Float32Array(envelope.length),
      floor = linear(amount);
    const attack = Math.exp(-1 / (0.012 * rate)),
      release = Math.exp(-1 / (0.3 * rate));
    let gain = 1;
    for (let i = 0; i < curve.length; i++) {
      gain = envelope[i] > 0.016 ? floor + (gain - floor) * attack : 1 + (gain - 1) * release;
      curve[i] = gain;
    }
    return curve;
  }
  async function render(p, from, to, opts = {}) {
    const rate = opts.rate || 48000;
    const target = opts.channels || channels(p);
    const count = Math.max(channels(p), target);
    const first = Math.round(from * rate),
      end = Math.round(to * rate);
    if (end <= first) throw new Error('Select a longer audio range.');
    // Warm up filters and dynamics on seeks and chunk boundaries.
    const start = Math.max(0, first - Math.round(rate * 0.65)),
      n = end - start;
    const bus = zeros(count, n);
    const rows = active(p, start / rate, to);
    const total = rows.reduce((sum, row) => sum + row.clips.length, 0);
    const env = rows.some((r) => r.track.audio?.autoDuck) ? new Float32Array(n) : null;
    if (env) rows.sort((a, b) => Number(!!b.track.audio?.keyVoice) - Number(!!a.track.audio?.keyVoice));
    let done = 0;
    for (const { track, clips } of rows) {
      const mix = zeros(count, n);
      const trackSettings = track.audio || {};
      for (const clip of clips) {
        abort(opts.signal);
        const asset = F.asset(clip.assetId);
        if (asset.offline) {
          if (opts.strict) throw new Error('Relink ' + asset.name + ' before export.');
          continue;
        }
        const origin = Math.round(clip.start * rate),
          length = Math.round(clip.duration * rate);
        const at = Math.max(origin, start),
          size = Math.min(end, origin + length) - at;
        if (size <= 0) continue;
        const { buffer, sourceOffset, peak } = await readSpan(asset, clip, at - origin, size, rate, opts.signal);
        if (!buffer && opts.strict && (asset.hasAudio || asset.type === 'audio')) {
          throw new Error(`Unable to decode audio in ${asset.name}. Choose another codec or mute it.`);
        }
        if (buffer) {
          const settings = clip.audio || {};
          const samples = sourcePCM(clip, asset, buffer, at - origin, size, rate, sourceOffset);
          silenceCuts(clip, samples, at - origin, size, rate);
          process(samples, settings, rate);
          const routed = downmix(samples, count);
          const norm = peak ? linear(settings.normTarget ?? -1) / peak : 1;
          stage(routed, settings, at - origin, rate, length, norm);
          silenceCuts(clip, routed, at - origin, size, rate);
          addTo(mix, routed, at - start);
        }
        opts.onProgress?.(++done / (total + 1));
      }
      process(mix, trackSettings, rate);
      const duck =
        env && trackSettings.autoDuck && !trackSettings.keyVoice
          ? duckCurve(env, trackSettings.duck ?? -12, rate)
          : null;
      stage(mix, trackSettings, start, rate, end, 1, duck);
      if (env && trackSettings.keyVoice)
        for (const channel of mix) {
          for (let j = 0; j < n; j++) env[j] = Math.max(env[j], Math.abs(channel[j]));
        }
      addTo(bus, mix);
    }
    abort(opts.signal);
    const master = p.master || {};
    process(bus, master, rate);
    stage(bus, master, start, rate, end);
    const data = downmix(bus, target);
    const result = new AudioBuffer({ numberOfChannels: target, length: end - first, sampleRate: rate });
    const ceiling = linear(master.ceiling ?? defaults.ceiling);
    for (let c = 0; c < target; c++) {
      const samples = data[c].subarray(first - start);
      if (master.limiter)
        for (let j = 0; j < samples.length; j++) samples[j] = range(samples[j], -ceiling, ceiling);
      result.copyToChannel(samples, c);
    }
    opts.onProgress?.(1);
    return result;
  }

  // Every inspector and mixer edit writes the same serialisable settings used by batch renders.
  const controls = {
    gain: ['Level', -90, 24, 0.1, 'dB'],
    pan: ['Pan', -100, 100, 1, ''],
    depth: ['Front / rear', 0, 100, 1, '%'],
    width: ['Stereo width', 0, 200, 1, '%'],
    centre: ['Centre send', 0, 100, 1, '%'],
    bass: ['LFE · 120 Hz', 0, 100, 1, '%'],
    fadeIn: ['Fade in', 0, 30, 0.01, 's'],
    fadeOut: ['Fade out', 0, 30, 0.01, 's'],
    semitones: ['Pitch', -12, 12, 0.1, 'st'],
    normTarget: ['Peak target', -30, 0, 0.1, 'dB'],
    gate: ['Gate floor', -90, -15, 1, 'dB'],
    threshold: ['Threshold', -60, 0, 0.1, 'dB'],
    ratio: ['Ratio', 1, 20, 0.1, '×'],
    attack: ['Attack', 0.5, 100, 0.5, 'ms'],
    release: ['Release', 10, 600, 1, 'ms'],
    makeup: ['Makeup', -12, 18, 0.1, 'dB'],
    highPass: ['High pass', 0, 2500, 5, 'Hz'],
    lowPass: ['Low pass', 200, 20000, 10, 'Hz'],
    room: ['Room', 0, 100, 1, '%'],
    delay: ['Echo', 0, 100, 1, '%'],
    delayMs: ['Delay', 10, 600, 1, 'ms'],
    duck: ['Reduction', -48, 0, 0.1, 'dB'],
    ceiling: ['Ceiling', -12, 0, 0.1, 'dB'],
  };
  const animated = ['gain', 'pan', 'width', 'depth', 'centre', 'bass'];
  const eqPresets = {
    Flat: [0, 0, 0, 0, 0, 0, 0, 0],
    'Speech clarity': [-5, -2, -2, -1, 1, 3, 2, 1],
    'Warm vocals': [-2, 1, 2, 0, -1, 1, 1.5, 0.5],
    'Bass lift': [4, 3, 1, 0, 0, 0, 0, 0],
    'Bright mix': [-1, -1, 0, 0, 0, 1, 2, 3],
    'Soften sibilance': [0, 0, 0, 0, 0, -1, -4, -2],
  };
  const presets = () => F.get('sound-presets', []);
  const round = (v) => Math.round(v * 1000) / 1000;
  const formatHz = (v) => (v < 1000 ? v : `${round(v / 1000)}k`);
  const makeEQ = (db = eqPresets.Flat) => frequencies.map((hz, i) => ({ hz, q: 1, db: db[i] }));
  const label = (item, kind) =>
    kind === 'master' ? 'Master' : kind === 'clip' ? F.asset(item.assetId)?.name || 'Clip' : item.name;
  const options = (choices, selected) =>
    Object.entries(choices)
      .map(
        ([v, name]) =>
          `<option value="${F.esc(v)}" ${String(selected) === v ? 'selected' : ''}>${F.esc(name)}</option>`
      )
      .join('');
  function check(a, key, name) {
    return `<label class="au-check"><input type="checkbox" data-audio="${key}" ${a[key] ? 'checked' : ''}>${name}</label>`;
  }
  function routing(a) {
    return `<label class="row"><span class="grow">Input</span><select aria-label="Input channels" data-audio="routing">${options(
      {
        normal: 'Original',
        mono: 'Mono sum',
        left: 'Left to both',
        right: 'Right to both',
        swap: 'Swap L / R',
      },
      a.routing || 'normal'
    )}</select></label>`;
  }
  function slider(a, key, t, quick = false) {
    const [name, min, max, step, unit] = controls[key];
    const n = round(value(a, key, t));
    const attrs = `min="${min}" max="${max}" step="${step}" value="${n}" aria-label="${name} ${unit}" data-audio="${key}"`;
    const keyed = a.keys?.[key]?.length;
    const diamond =
      quick && animated.includes(key)
        ? `<button class="ghost icon ${keyed ? 'au-active' : ''}" title="Automate ${name}" aria-label="Automate ${name}" data-animate="${key}">${F.icon('diamond', 13)}</button>`
        : '';
    return `<div class="au-slider">
        <div class="row"><span class="grow">${name}</span>${diamond}<input type="number" ${attrs}><span class="au-unit">${unit}</span></div>
        <input type="range" ${attrs}>
      </div>`;
  }
  function setKey(a, key, time, v, curve = null) {
    a.keys ??= {};
    a.keys[key] ??= [];
    const points = a.keys[key];
    const found = points.find((k) => Math.abs(k.t - time) < 0.0005);
    if (found) {
      found.v = v;
      if (curve) found.curve = curve;
    } else {
      points.push({ t: round(time), v, curve: curve || 'linear' });
      points.sort((b, c) => b.t - c.t);
    }
  }
  function assign(a, key, val, t) {
    if (a.keys?.[key]?.length) setKey(a, key, t, val);
    else a[key] = val;
  }
  function numeric(input) {
    const v = parseFloat(input.value);
    return range(Number.isFinite(v) ? v : 0, +input.min, +input.max);
  }
  function bind(root, a, time, save, live) {
    for (const input of root.querySelectorAll('[data-audio]')) {
      const key = input.dataset.audio;
      input.oninput = () => {
        if (input.type === 'checkbox' || input.tagName === 'SELECT' || !input.value) return;
        const v = numeric(input);
        for (const other of root.querySelectorAll(`[data-audio="${key}"]`)) if (other !== input) other.value = v;
        if (input.type === 'range') {
          assign(a, key, v, time());
          live?.(key);
        }
      };
      input.onchange = () => {
        const v =
          input.type === 'checkbox' ? input.checked : input.tagName === 'SELECT' ? input.value : numeric(input);
        assign(a, key, v, time());
        if (v && key === 'keyVoice') a.autoDuck = false;
        if (v && key === 'autoDuck') a.keyVoice = false;
        save('Adjust audio');
      };
    }
  }
  function mount(el, clip, project) {
    const asset = clip && F.asset(clip.assetId);
    if (!asset || asset.type === 'image' || (asset.hasAudio === false && asset.type !== 'audio')) {
      el.innerHTML = `<div class="section stack"><span class="muted">Select a clip with audio to adjust its sound.</span><button data-mix>${F.icon('sliders-horizontal')} Track mixer</button></div>`;
      el.querySelector('[data-mix]').onclick = () => mixer();
      return;
    }
    const a = (clip.audio ??= {});
    const locked = project.tracks.find((t) => t.id === clip.trackId)?.locked;
    const local = () => range(F.t - clip.start, 0, clip.duration);
    const sliders = (keys) => keys.map((k) => slider(a, k, local(), true)).join('');
    el.innerHTML = `<div class="au-inspector">
      <div class="section stack"><div class="row"><b class="grow">Clip audio</b>
      <label class="au-check"><input type="checkbox" data-clip-mute ${clip.muted ? 'checked' : ''}>Mute</label></div>
      ${sliders(['gain', 'pan', 'width'])}${routing(a)}
      ${check(a, 'normalize', 'Normalise source peak')}${a.normalize ? sliders(['normTarget']) : ''}
      <button data-mix="spatial">${F.icon('headphones')} Spatial mixer</button></div>
      <div class="section stack"><b>Fades & pitch</b>${sliders(['fadeIn', 'fadeOut'])}
      ${check(a, 'preservePitch', 'Keep pitch at different speeds')}${sliders(['semitones'])}</div>
      <div class="section stack"><b>Processing</b>
      <button data-mix="eq">${F.icon('sliders-horizontal')} 8-band parametric EQ</button>
      <button data-mix="dynamics">${F.icon('audio-lines')} Dynamics & room</button>
      <button data-mix="automation">${F.icon('diamond')} Automation</button></div>
      </div>`;
    if (locked) {
      for (const item of el.querySelectorAll('button, input, select')) item.disabled = true;
      return;
    }
    if (asset.file && !asset.offline) {
      const section = el.querySelector('.au-inspector .section');
      listStreams(asset.file)
        .then((labels) => {
          if (!section.isConnected || labels.length < 2) return;
          const choose = document.createElement('label');
          choose.className = 'field';
          choose.innerHTML =
            'Audio stream<select><option value="">Primary stream</option>' +
            options(labels, clip.audioStream ?? '') +
            '</select>';
          choose.querySelector('select').onchange = (ev) => {
            if (ev.target.value === '') delete clip.audioStream;
            else clip.audioStream = Number(ev.target.value);
            F.commit('Select audio stream');
          };
          section.firstElementChild.after(choose);
        })
        .catch(() => {
          /* A browser-only decode can still use its default stream. */
        });
    }
    bind(el, a, local, F.commit);
    el.querySelector('[data-clip-mute]').onchange = (ev) => {
      clip.muted = ev.target.checked;
      F.commit('Mute clip');
    };
    for (const b of el.querySelectorAll('[data-mix], [data-animate]')) {
      b.onclick = () => mixer({ clipId: clip.id, tab: b.dataset.mix || 'automation', key: b.dataset.animate });
    }
  }
  function drawEQ(canvas, a) {
    const ctx = canvas.getContext('2d'),
      w = canvas.width,
      h = canvas.height;
    const style = getComputedStyle(canvas);
    const accent = style.getPropertyValue('--accent').trim() || '#54e7c6';
    const line = style.getPropertyValue('--line').trim() || '#394042';
    const muted = style.getPropertyValue('--muted').trim() || '#a0aec0';
    const eq = a.eq || makeEQ();
    const x = (hz) => (Math.log10(hz / 20) / 3) * w,
      y = (db) => h * (0.5 - db / 48);
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = muted;
    ctx.font = '18px sans-serif';
    ctx.lineWidth = 1;
    for (const db of [-12, 0, 12]) {
      ctx.fillText(db + ' dB', 8, y(db) - 6);
      ctx.fillStyle = db === 0 ? muted : line;
      ctx.fillRect(0, y(db), w, 1);
      ctx.fillStyle = muted;
    }
    for (const hz of [50, 100, 250, 500, 1000, 2000, 5000, 10000]) {
      ctx.fillStyle = line;
      ctx.fillRect(x(hz), 0, 1, h);
      ctx.fillStyle = muted;
      ctx.fillText(formatHz(hz), x(hz) + 5, h - 8);
    }
    const points = [];
    for (let i = 0; i <= w; i += 2) {
      const hz = 20 * 1000 ** (i / w),
        w0 = (2 * Math.PI * hz) / 48000;
      let gain = 0;
      if (!a.bypassEQ)
        for (const band of eq) {
          const wc = (2 * Math.PI * band.hz) / 48000;
          const alpha = Math.sin(wc) / (2 * band.q),
            A = 10 ** (band.db / 40);
          const base = (Math.cos(w0) - Math.cos(wc)) ** 2;
          const t = (Math.sin(w0) * alpha) ** 2;
          gain += 10 * Math.log10((base + t * A * A) / (base + t / (A * A)));
        }
      points.push(y(gain));
    }
    ctx.strokeStyle = accent;
    ctx.lineWidth = 4;
    ctx.beginPath();
    points.forEach((p, i) => ctx.lineTo(i * 2, p));
    ctx.stroke();
    ctx.fillStyle = accent;
    if (!a.bypassEQ)
      for (const band of eq) {
        ctx.beginPath();
        ctx.arc(x(band.hz), points[Math.round(x(band.hz) / 2)], 7, 0, Math.PI * 2);
        ctx.fill();
      }
  }
  function equalizer(a, time) {
    const eq = a.eq || makeEQ();
    const bands = eq
      .map((b, i) => {
        const input = (k, min, max, step, type = 'number') =>
          `<input type="${type}" data-band="${i}" data-band-key="${k}" aria-label="Band ${i + 1} ${k}" value="${b[k]}" min="${min}" max="${max}" step="${step}">`;
        return `<div class="au-eq-band"><b>${formatHz(b.hz)}</b>${input('db', -18, 18, 0.1, 'range')}
        ${input('db', -18, 18, 0.1)}${input('hz', 20, 20000, 1)}${input('q', 0.1, 15, 0.1)}</div>`;
      })
      .join('');
    return `<div class="row au-wrap"><select aria-label="EQ preset" data-eq-preset>
      <option value="">EQ preset…</option>${options(Object.fromEntries(Object.keys(eqPresets).map((k) => [k, k])), '')}</select>
      ${check(a, 'bypassEQ', 'Bypass bands')}</div>
      <canvas class="au-eq-graph" width="1080" height="216" aria-label="Parametric EQ response at 48 kHz"></canvas>
      <div class="au-eq-scroll"><div class="au-eq"><div class="au-eq-band"><span class="grow"></span><span>dB</span><span>Hz</span><span>Q</span></div>${bands}</div></div>
      <div class="au-pair">${slider(a, 'highPass', time)}${slider(a, 'lowPass', time)}</div>`;
  }
  function spatial(a, t, count, kind) {
    const points = [
      [7, 7],
      [93, 7],
      [50, 7],
      [50, 91],
      [7, 91],
      [93, 91],
      [7, 49],
      [93, 49],
    ];
    const tags = speakers
      .slice(0, count)
      .map((s, i) => `<span style="left:${points[i][0]}%;top:${points[i][1]}%">${s}</span>`)
      .join('');
    const keys = count === 2 ? ['gain', 'pan', 'width'] : ['gain', 'pan', 'width', 'depth', 'centre', 'bass'];
    return `<div class="au-stage-row">
        <div class="stack">
          <div class="au-stage ${count === 2 ? 'au-stereo' : ''}">${tags}
            <div class="au-listener">${F.icon('headphones', 28)}</div><i class="au-pin"></i>
          </div>
          <span class="muted">${count === 2 ? 'Drag to pan. Select 5.1 or 7.1 for depth.' : 'Drag to place the front pair. Centre and LFE have separate sends.'}</span>
          ${routing(a)}
        </div>
        <div class="stack">${keys.map((k) => slider(a, k, t, true)).join('')}</div>
      </div>
      ${kind === 'clip' ? `<div class="au-pair">${slider(a, 'fadeIn', t)}${slider(a, 'fadeOut', t)}</div>` : ''}
      <div class="row au-wrap"><button data-tab="automation">${F.icon('diamond')} Automate motion</button>
      ${kind !== 'master' ? '<button data-placement>Suggest placement</button>' : ''}</div>`;
  }
  function dynamics(a, t, kind) {
    const group = (keys) => `<div class="au-pair">${keys.map((k) => slider(a, k, t)).join('')}</div>`;
    return `<b>Compressor & gate</b>${group(['threshold', 'ratio', 'attack', 'release', 'makeup', 'gate'])}
      ${
        kind === 'track'
          ? `<b>Sidechain</b><div class="row au-wrap">${check(a, 'keyVoice', 'Use as dialogue source')}${check(a, 'autoDuck', 'Duck under dialogue')}</div>
        ${a.autoDuck ? slider(a, 'duck', t) : ''}<span class="muted">Choose a dialogue source on one track and enable ducking on the music track.</span>`
          : ''
      }
      ${kind === 'master' ? check(a, 'limiter', 'Limit sample peaks') + (a.limiter ? slider(a, 'ceiling', t) : '') : ''}
      <b>Room reflections & echo</b>${group(['room', 'delay', 'delayMs'])}
      ${
        kind === 'clip'
          ? `<b>Pitch & level</b><div class="row au-wrap">${check(a, 'preservePitch', 'Keep pitch at different speeds')}${check(a, 'normalize', 'Normalise source peak')}</div>
        ${group(['semitones', 'normTarget'])}`
          : ''
      }`;
  }
  function speakerPanel(a, count) {
    return `<div class="au-speaker-grid">${speakers
      .slice(0, count)
      .map(
        (name, i) => `<div class="au-speaker">
        <b>${name}</b><span class="muted">${speakerNames[i]}</span>
        <input type="range" min="-60" max="12" step=".1" data-trim="${i}" aria-label="${speakerNames[i]} trim in dB" value="${a.trims?.[i] || 0}">
        <span class="au-trim-value">${a.trims?.[i] || 0} dB</span>
        <select data-route="${i}" aria-label="${speakerNames[i]} destination">${options(speakers.slice(0, count), a.routes?.[i] < count ? a.routes[i] : i)}</select>
        <div class="row"><button data-mute="${i}" class="${a.speakerMute?.[i] ? 'au-active' : ''}" title="Mute ${name}">M</button>
        <button data-solo="${i}" class="${a.speakerSolo === i ? 'au-active' : ''}" title="Solo ${name}">S</button></div>
      </div>`
      )
      .join('')}</div>
      <div class="muted">Choose a destination for each channel. Channels sent to the same speaker are summed. Trim, mute, solo and routing apply to this bus and its export. Stereo folds omit LFE.</div>
      <div class="row au-wrap"><button data-reset-speakers>Reset channels</button></div>`;
  }
  function motion(a, time, length, key, kind, count, curve) {
    const [name, min, max, step, unit] = controls[key];
    const keys = a.keys?.[key] || [];
    const head = value(a, key, time);
    const point = (sec, v) => `${range((sec / length) * 1000, 0, 1000)},${160 - ((v - min) / (max - min)) * 140}`;
    let path = '';
    for (let x = 0; x <= 240; x++) {
      const t = (length * x) / 240;
      path += `${x ? 'L' : 'M'}${point(t, value(a, key, t))}`;
    }
    const optionsByKey = Object.fromEntries(
      animated.slice(0, count === 2 ? 3 : 6).map((k) => [k, controls[k][0]])
    );
    const paths = { across: 'Left to right', back: 'Right to left' };
    if (count > 2) Object.assign(paths, { flight: 'Front to rear', orbit: 'Circle listener' });
    if (kind === 'clip') {
      paths.follow = 'Follow picture position';
      if (count > 2) paths.analyse = 'Predict depth from audio';
    }
    return `<div class="row au-wrap"><select data-param aria-label="Parameter">${options(optionsByKey, key)}</select>
        <span class="grow"></span><select data-path aria-label="Motion preset"><option value="">Generate a path…</option>${options(paths, '')}</select></div>
      ${kind === 'clip' && count > 2 ? '<span class="muted">Depth prediction keeps louder, centred sounds up front and moves quieter, wider sounds behind you. Edit the generated keys below.</span>' : ''}
      <div class="au-curve" title="Select a position on the curve to edit its time and value">
        <svg viewBox="0 0 1000 180" preserveAspectRatio="none" aria-label="${name} over time">
          <path d="${path}" stroke="var(--accent)" fill="none" stroke-width="3"/>
          ${keys
            .filter((k) => k.t >= 0 && k.t <= length)
            .map((k) => {
              const [cx, cy] = point(k.t, k.v).split(',');
              return `<circle cx="${cx}" cy="${cy}" r="6" fill="var(--accent)" />`;
            })
            .join('')}
          <line x1="${(time / length) * 1000}" x2="${(time / length) * 1000}" y1="0" y2="180" stroke="var(--text)" stroke-width="2"/>
        </svg>
      </div>
      <div class="row"><span>0 s</span><span class="grow"></span><span>${round(length)} s</span></div>
      <div class="row au-wrap">
        <label class="field">${kind === 'clip' ? 'Clip' : 'Project'} time (s)<input type="number" data-point-time min="0" max="${length}" step=".001" value="${round(time)}"></label>
        <label class="field">${name} ${unit}<input data-point-value type="number" min="${min}" max="${max}" step="${step}" value="${round(head)}"></label>
        <label class="field">To next point<select data-point-curve>${options({ linear: 'Linear', hold: 'Hold', ease: 'Ease' }, curve)}</select></label>
        <button data-point-add class="primary">Set key</button><button data-point-now>At playhead</button>
      </div>
      <div class="au-key-list">${keys.map((k, i) => `<div class="row"><button class="grow au-key" data-point="${i}"><span>${round(k.t)} s</span><b>${round(k.v)} ${unit}</b><span>${F.esc(k.curve || 'linear')}</span></button><button class="ghost icon" data-drop-point="${i}" title="Remove key">${F.icon('trash-2')}</button></div>`).join('')}</div>
      ${keys.length ? '<div><button data-clear-keys>Clear this curve</button></div>' : '<span class="muted">Add two keys to vary this setting over time.</span>'}`;
  }

  function placement(project, target, kind, count) {
    const clips = kind === 'clip' ? [target] : project.clips.filter((c) => c.trackId === target.id);
    const assets = clips.map((c) => F.asset(c.assetId)).filter(Boolean);
    const names = [target.name, ...assets.map((asset) => asset.name)].join(' ');
    const isVoice = /dialog|speech|voice|vocal|narrat|microphone|interview|podcast/i.test(names);
    const isBed = /water|wind|field|ambien|crowd|atmos|ocean|rain|waves|forest/i.test(names);
    const isMusic = /music|instrument|backing|score|piano|guitar|soundtrack/i.test(names);
    let role = 'Front stereo',
      pan = 0,
      depth = 0,
      width = 100,
      centre = 0;
    if (isVoice) {
      role = 'Dialogue';
      centre = count > 2 ? 90 : 0;
      width = 0;
    } else if (isBed) {
      role = 'Ambience';
      depth = count > 2 ? 68 : 0;
      width = 135;
    } else if (isMusic) {
      role = 'Music';
      width = 110;
      depth = count > 2 ? 15 : 0;
    } else if (clips.length && F.fx?.position) {
      const clip = clips[0];
      pan = Math.round(
        range((F.fx.position(clip, project, clip.duration / 2).x / project.width) * 200, -100, 100)
      );
      if (pan) role = 'Picture centre at midpoint';
    }
    return { role, suggested: { pan, depth, centre, width } };
  }
  async function predictDepth(clip, signal, update) {
    const asset = F.asset(clip.assetId);
    const steps = Math.max(2, Math.min(100, Math.ceil(clip.duration / 0.65)));
    const rate = 48000,
      measurements = [];
    let top = -120;
    for (let step = 0; step <= steps; step++) {
      abort(signal);
      const t = (clip.duration * step) / steps;
      const local = Math.max(0, Math.min(clip.duration - 0.15, t - 0.075));
      const offset = Math.round(local * rate);
      const size = Math.min(Math.round(0.15 * rate), Math.round(clip.duration * rate) - offset);
      const { buffer, sourceOffset } = await readSpan(asset, { ...clip, audio: {} }, offset, size, rate, signal);
      if (!buffer) throw new Error('This device could not analyse the selected audio.');
      const left = buffer.getChannelData(0);
      const right = buffer.numberOfChannels > 1 ? buffer.getChannelData(1) : left;
      let power = 0,
        side = 0,
        samples = 0;
      const start = sourceAt(clip, asset, local) - sourceOffset;
      const end = sourceAt(clip, asset, local + size / rate) - sourceOffset;
      for (let i = 0; i < size; i += 4) {
        const position = (start + (i / size) * (end - start)) * buffer.sampleRate;
        const l = at(left, position),
          r = at(right, position);
        power += l * l + r * r;
        side += (l - r) ** 2;
        samples += 2;
      }
      const level = dB(Math.sqrt(power / samples));
      measurements.push({ t, level, spread: range(side / (power + 1e-12), 0, 1) });
      top = Math.max(top, level);
      if (step % 4 === 0) {
        update(step / steps);
        await new Promise((resolve) => setTimeout(resolve, 0));
      }
    }
    if (top < -75) throw new Error('Select a clip with audible signal.');
    let previous;
    const depth = measurements.map(({ t, level, spread }) => {
      const distance = range((top - level) / 26, 0, 1);
      const target = Math.round(distance * 54 + spread * 39);
      const v = previous == null ? target : Math.round(0.5 * (previous + target));
      previous = v;
      return { t: round(t), v, curve: 'ease' };
    });
    return { depth };
  }
  function pathFor(path, item, total, p) {
    const k = (portion, v) => ({ t: round(total * portion), v, curve: 'ease' });
    if (path === 'flight') return { depth: [k(0, 0), k(1, 100)] };
    if (path === 'orbit')
      return {
        pan: [k(0, 0), k(0.25, 100), k(0.5, 0), k(0.75, -100), k(1, 0)],
        depth: [k(0, 0), k(0.5, 100), k(1, 0)],
      };
    if (path === 'follow') {
      const pan = [];
      const steps = Math.min(240, Math.max(2, Math.ceil(total * 8)));
      for (let i = 0; i <= steps; i++) {
        const pos = F.fx.position(item, p, Math.min((total * i) / steps, total - 0.00001));
        pan.push(k(i / steps, round(range((pos.x / p.width) * 200, -100, 100))));
      }
      return { pan };
    }
    return { pan: path === 'across' ? [k(0, -100), k(1, 100)] : [k(0, 100), k(1, -100)] };
  }
  function mixer(config = {}) {
    const p = F.p;
    p.master ??= {};
    const selected = F.clip();
    const clip = p.clips.find((c) => c.id === config.clipId) || selected;
    const clipTarget = clip && hasSource({ ...clip, muted: false }) ? clip : null;
    const chosen =
      p.tracks.find((t) => t.id === clip?.trackId) || p.tracks.find((t) => t.type === 'audio') || p.master;
    const dialog = F.dialog('Audio mixer', '', { wide: true });
    const entries = [{ item: p.master, kind: 'master' }, ...p.tracks.map((item) => ({ item, kind: 'track' }))];
    if (clipTarget) entries.push({ item: clipTarget, kind: 'clip' });
    let target = config.clipId && clipTarget ? clipTarget : chosen;
    let tab = config.tab || 'spatial',
      param = config.key || 'pan',
      cursor = null,
      curve = 'linear';
    let monitor = null,
      meterFrame = 0,
      resetPin = null;
    const qs = (s) => dialog.querySelector(s);
    function monitorStart() {
      if (target === clipTarget) {
        const local = cursor ?? F.t - target.start;
        return target.start + (local >= 0 && local < target.duration ? local : 0);
      }
      return (cursor ?? F.t) >= F.duration() ? 0 : (cursor ?? F.t);
    }
    function stop() {
      if (meterFrame) cancelAnimationFrame(meterFrame);
      if (resetPin) resetPin();
      resetPin = null;
      if (monitor) {
        monitor.close().catch(() => {});
        monitor = null;
      }
      if (qs('[data-monitor]')) qs('[data-monitor]').innerHTML = F.icon('play') + ' Monitor mix · 5 s';
    }
    dialog.addEventListener('dispose', stop);
    async function audition() {
      if (monitor) return stop();
      F.pause();
      const from = monitorStart(),
        to = Math.min(F.duration(), from + 5);
      if (to <= from) {
        F.toast('Add a clip to the timeline first.');
        return;
      }
      qs('[data-monitor]').innerHTML = F.icon('square') + ' Stop';
      try {
        const context = (monitor = new AudioContext());
        await context.resume();
        if (context !== monitor) return;
        const count = channels(p);
        const supported = context.destination.maxChannelCount >= count;
        const output = supported ? count : 2;
        if (supported) {
          context.destination.channelCount = count;
          context.destination.channelInterpretation = 'discrete';
        }
        const mixed = await render(p, from, to, { channels: count, rate: context.sampleRate, strict: true });
        if (context !== monitor) return;
        const peaks = meters(mixed);
        qs('[data-levels]').innerHTML = peaks
          .map((peak, i) => {
            const level = dB(peak);
            return `<div><span>${speakers[i]}</span><i style="--peak:${range((level + 60) / 60, 0, 1) * 100}%;--colour:${peak > 1 ? 'var(--danger)' : 'var(--accent)'}"></i><span>${level > -120 ? level.toFixed(1) : '−∞'} dB</span></div>`;
          })
          .join('');
        qs('[data-device]').textContent =
          supported || count === 2 ? 'Device output · ' + output + ' ch' : 'Device output · stereo fold';
        let result = mixed;
        if (output !== count) {
          result = new AudioBuffer({ sampleRate: mixed.sampleRate, numberOfChannels: 2, length: mixed.length });
          downmix(
            peaks.map((_, i) => mixed.getChannelData(i)),
            2
          ).forEach((data, i) => result.copyToChannel(data, i));
        }
        const source = context.createBufferSource();
        source.buffer = result;
        const volume = context.createGain();
        volume.gain.value = F.volume ?? 0.85;
        source.connect(volume);
        volume.connect(context.destination);
        const metersUI = [...dialog.querySelectorAll('[data-levels] i')];
        const samples = peaks.map((_, i) => mixed.getChannelData(i));
        const started = context.currentTime;
        const pin = qs('.au-pin');
        if (pin) {
          const original = pin.style.cssText;
          resetPin = () => {
            pin.style.cssText = original;
          };
        }
        const updateMeters = () => {
          if (monitor !== context) return;
          const begin = Math.floor((context.currentTime - started) * context.sampleRate);
          const end = Math.min(mixed.length, begin + Math.ceil(context.sampleRate / 25));
          metersUI.forEach((bar, c) => {
            let peak = 0;
            for (let i = begin; i < end; i++) peak = Math.max(peak, Math.abs(samples[c][i]));
            bar.style.setProperty('--peak', range(((dB(peak) + 60) / 60) * 100, 0, 100) + '%');
          });
          if (pin) {
            const time = from + begin / context.sampleRate - (target === clipTarget ? target.start : 0);
            const settings = target === p.master ? target : target.audio || {};
            pin.style.left = 50 + value(settings, 'pan', time) * 0.4 + '%';
            pin.style.top = (count === 2 ? 50 : 12 + value(settings, 'depth', time) * 0.76) + '%';
          }
          meterFrame = requestAnimationFrame(updateMeters);
        };
        source.onended = () => {
          if (context === monitor) stop();
        };
        source.start();
        meterFrame = requestAnimationFrame(updateMeters);
      } catch (error) {
        stop();
        F.toast(error.message);
      }
    }
    function frame() {
      stop();
      const kind = entries.find((v) => v.item === target).kind;
      const a = kind === 'master' ? p.master : (target.audio ??= {});
      const locked = kind === 'clip' ? p.tracks.find((t) => t.id === target.trackId)?.locked : target.locked;
      const total = Math.max(0.001, kind === 'clip' ? target.duration : F.duration(p));
      const playTime = () => range(F.t - (kind === 'clip' ? target.start : 0), 0, total);
      const now = () => cursor ?? playTime();
      const t = now();
      const count = channels(p);
      if (count === 2 && animated.indexOf(param) > 2) param = 'pan';
      const list = presets();
      const saved = Object.fromEntries(list.map((preset, i) => [String(i), preset.name]));
      const tabs = {
        spatial: 'Placement',
        eq: 'EQ',
        dynamics: 'Dynamics',
        automation: 'Automation',
        speakers: 'Channels',
      };
      const panel = () => {
        if (tab === 'spatial') {
          const shortcut =
            clipTarget && kind === 'track' && clipTarget.trackId === target.id
              ? '<div><button data-clip-path>Selected clip · Generate motion</button></div>'
              : '';
          return spatial(a, t, count, kind) + shortcut;
        }
        if (tab === 'eq') return equalizer(a, t);
        if (tab === 'dynamics') return dynamics(a, t, kind);
        if (tab === 'speakers') return speakerPanel(a, count);
        return motion(a, t, total, param, kind, count, curve);
      };
      dialog.innerHTML = `<div class="au-mixer">
        <div class="au-head row au-wrap">
          <label class="row">Bus <select data-layout aria-label="Mix layout">${options({ 2: 'Stereo', 6: '5.1 surround', 8: '7.1 surround' }, count)}</select></label>
        <span class="muted grow" data-device>From ${F.time(monitorStart())}</span>
          <button class="primary" data-monitor>${F.icon('play')} Monitor mix · 5 s</button>
        </div>
        <div class="au-mixbody">
          <aside class="au-buses">
            ${entries
              .map(({ item, kind: k }, index) => {
                const icon =
                  k === 'master'
                    ? 'headphones'
                    : k === 'clip'
                      ? 'audio-lines'
                      : item.type === 'audio'
                        ? 'music-2'
                        : 'clapperboard';
                const name = label(item, k);
                return `<button data-choose="${index}" class="au-bus ${target === item ? 'au-current' : ''}" title="${F.esc(name)}">
                ${F.icon(icon)}<span>${k === 'clip' ? '<small>Selected clip</small>' : ''}${F.esc(name)}</span>
                <small>${item.mute || item.muted ? 'M' : item.solo ? 'S' : ''}</small></button>`;
              })
              .join('')}
            <div class="au-levels" data-levels></div>
          </aside>
          <div class="au-strip stack">
            <div class="row au-wrap"><strong class="grow au-truncate" title="${F.esc(label(target, kind))}">${F.esc(label(target, kind))}</strong>
              ${kind !== 'master' ? `<label class="au-check"><input data-silence type="checkbox" ${target[kind === 'clip' ? 'muted' : 'mute'] ? 'checked' : ''} ${locked ? 'disabled' : ''}>Mute</label>` : ''}
              ${kind === 'track' ? `<label class="au-check"><input data-isolate type="checkbox" ${target.solo ? 'checked' : ''} ${locked ? 'disabled' : ''}>Solo</label>` : ''}
            </div>
            <div class="au-tabs">${Object.entries(tabs)
              .map(
                ([id, name]) =>
                  `<button data-tab="${id}" class="${tab === id ? 'au-tab-current' : ''}">${name}</button>`
              )
              .join('')}</div>
            <div class="au-panel stack">${locked ? '<div class="muted">Unlock the track to edit its settings.</div>' : panel()}</div>
            ${
              locked
                ? ''
                : `<div class="au-presets row au-wrap">
              <select data-preset aria-label="Audio preset"><option value="">Audio presets…</option>${options(saved, '')}</select>
              <button data-save>Save preset</button><button class="ghost" data-manage>Manage</button>
              <span class="grow"></span><button class="ghost" data-reset>${F.icon('rotate-ccw')} Reset</button>
            </div>`
            }
          </div>
        </div>
      </div>`;
      function save(description) {
        F.commit(description);
        frame();
      }
      function listen(s, type, action) {
        for (const node of dialog.querySelectorAll(s)) node.addEventListener(type, (event) => action(node, event));
      }
      const click = (s, fn) => listen(s, 'click', fn);
      const change = (s, fn) => listen(s, 'change', fn);
      click('[data-monitor]', audition);
      change('[data-layout]', (el) => {
        p.master.channels = +el.value;
        for (const settings of [p.master, ...p.tracks.map((t) => t.audio), ...p.clips.map((c) => c.audio)]) {
          if (settings?.speakerSolo >= p.master.channels) delete settings.speakerSolo;
        }
        save('Change audio layout');
      });
      click('[data-choose]', (el) => {
        target = entries[+el.dataset.choose].item;
        cursor = null;
        frame();
      });
      click('[data-clip-path]', () => {
        target = clipTarget;
        cursor = null;
        tab = 'automation';
        param = count > 2 ? 'depth' : 'pan';
        frame();
      });
      click('[data-tab]', (el) => {
        tab = el.dataset.tab;
        cursor = null;
        frame();
      });
      if (locked) return;
      change('[data-silence]', (el) => {
        target[kind === 'clip' ? 'muted' : 'mute'] = el.checked;
        save('Mute ' + kind);
      });
      change('[data-isolate]', (el) => {
        target.solo = el.checked;
        save('Solo track');
      });
      function pin() {
        const dot = qs('.au-pin');
        if (!dot) return;
        dot.style.left = `${50 + value(a, 'pan', now()) * 0.4}%`;
        dot.style.top = `${count === 2 ? 50 : 12 + value(a, 'depth', now()) * 0.76}%`;
      }
      pin();
      bind(dialog, a, now, save, pin);
      const stageNode = qs('.au-stage');
      if (stageNode) {
        const setPan = (event) => {
          const bounds = stageNode.getBoundingClientRect();
          const x = (event.clientX - bounds.left) / bounds.width,
            y = (event.clientY - bounds.top) / bounds.height;
          assign(a, 'pan', range(Math.round((x - 0.5) * 250), -100, 100), now());
          if (count > 2) assign(a, 'depth', range(Math.round(((y - 0.12) * 100) / 0.76), 0, 100), now());
          for (const input of dialog.querySelectorAll('[data-audio="pan"], [data-audio="depth"]'))
            input.value = value(a, input.dataset.audio, now());
          pin();
        };
        stageNode.onpointerdown = (event) => {
          stageNode.setPointerCapture(event.pointerId);
          setPan(event);
        };
        stageNode.onpointermove = (event) => {
          if (stageNode.hasPointerCapture(event.pointerId)) setPan(event);
        };
        stageNode.onlostpointercapture = () => save('Position sound');
      }
      click('[data-placement]', async () => {
        const { role, suggested } = placement(p, target, kind, count);
        if (
          !(await F.confirm(
            `${role} · Pan ${suggested.pan}, width ${suggested.width}%, depth ${suggested.depth}%, centre ${suggested.centre}%. Apply at the playhead?`
          ))
        )
          return;
        for (const [key, v] of Object.entries(suggested)) assign(a, key, v, now());
        save('Apply suggested placement');
      });
      if (tab === 'eq') {
        const graph = qs('.au-eq-graph');
        drawEQ(graph, a);
        change('[data-eq-preset]', (el) => {
          if (!el.value) return;
          a.eq = makeEQ(eqPresets[el.value]);
          a.bypassEQ = false;
          save('Apply EQ preset');
        });
        listen('[data-band]', 'input', (el) => {
          if (!el.value) return;
          a.eq ??= makeEQ();
          const i = +el.dataset.band,
            key = el.dataset.bandKey;
          a.eq[i][key] = numeric(el);
          for (const peer of dialog.querySelectorAll(`[data-band="${i}"][data-band-key="${key}"]`))
            if (el !== peer) peer.value = numeric(el);
          drawEQ(graph, a);
        });
        change('[data-band]', () => save('Adjust EQ'));
      }
      listen('[data-trim]', 'input', (el) => {
        el.parentElement.querySelector('.au-trim-value').textContent = el.value + ' dB';
      });
      change('[data-trim]', (el) => {
        a.trims ??= {};
        a.trims[el.dataset.trim] = numeric(el);
        save('Trim channel');
      });
      change('[data-route]', (el) => {
        a.routes ??= {};
        const index = +el.dataset.route;
        if (index === +el.value) delete a.routes[index];
        else a.routes[index] = +el.value;
        if (!Object.keys(a.routes).length) delete a.routes;
        save('Route audio channel');
      });
      click('[data-mute]', (el) => {
        a.speakerMute ??= {};
        a.speakerMute[el.dataset.mute] = !a.speakerMute[el.dataset.mute];
        save('Mute channel');
      });
      click('[data-solo]', (el) => {
        a.speakerSolo = a.speakerSolo === +el.dataset.solo ? null : +el.dataset.solo;
        save('Solo channel');
      });
      click('[data-reset-speakers]', () => {
        delete a.trims;
        delete a.speakerMute;
        delete a.speakerSolo;
        delete a.routes;
        save('Reset channel levels');
      });
      click('[data-animate]', (el) => {
        param = el.dataset.animate;
        tab = 'automation';
        frame();
      });
      change('[data-param]', (el) => {
        param = el.value;
        frame();
      });
      change('[data-point-time]', (el) => {
        cursor = numeric(el);
        frame();
      });
      change('[data-point-curve]', (el) => {
        curve = el.value;
      });
      click('[data-point-add]', () => {
        const input = qs('[data-point-value]');
        if (input.value === '') return;
        setKey(a, param, now(), numeric(input), qs('[data-point-curve]').value);
        save('Set audio key');
      });
      click('[data-point-now]', () => {
        cursor = null;
        frame();
      });
      click('.au-curve', (el, event) => {
        const rect = el.getBoundingClientRect();
        cursor = range(((event.clientX - rect.left) / rect.width) * total, 0, total);
        frame();
        const [, min, max] = controls[param];
        qs('[data-point-value]').value = round(
          range(max - ((((event.clientY - rect.top) / rect.height) * 180 - 20) / 140) * (max - min), min, max)
        );
      });
      click('[data-point]', (el) => {
        const k = a.keys[param][+el.dataset.point];
        cursor = range(k.t, 0, total);
        curve = k.curve;
        frame();
      });
      click('[data-drop-point]', (el) => {
        a.keys[param].splice(+el.dataset.dropPoint, 1);
        save('Delete audio key');
      });
      click('[data-clear-keys]', () => {
        delete a.keys[param];
        save('Clear automation');
      });
      change('[data-path]', async (el) => {
        if (!el.value) return;
        let generated;
        if (el.value === 'analyse') {
          const controller = new AbortController();
          const progress = F.dialog(
            'Predict depth',
            '<div class="stack"><progress max="1" value="0" style="width:100%"></progress><button>Cancel</button></div>'
          );
          progress.addEventListener('dispose', () => controller.abort());
          progress.querySelector('button').onclick = progress.close;
          try {
            generated = await predictDepth(
              target,
              controller.signal,
              (fraction) => (progress.querySelector('progress').value = fraction)
            );
            abort(controller.signal);
          } catch (error) {
            el.value = '';
            if (error.name !== 'AbortError') F.toast(error.message);
            return;
          } finally {
            progress.close();
          }
        } else generated = pathFor(el.value, target, total, p);
        if (
          Object.keys(generated).some((k) => a.keys?.[k]?.length) &&
          !(await F.confirm('Replace the existing keys for this path?'))
        ) {
          el.value = '';
          return;
        }
        param = Object.keys(generated)[0];
        a.keys = { ...a.keys, ...generated };
        save('Generate motion path');
      });
      function apply(settings) {
        const replacing = structuredClone(settings);
        if (kind === 'master') {
          const { channels: layout } = p.master;
          for (const k of [
            ...Object.keys(defaults),
            'eq',
            'keys',
            'routing',
            'bypassEQ',
            'limiter',
            'speakerMute',
            'speakerSolo',
            'trims',
            'routes',
            'preservePitch',
            'normalize',
            'keyVoice',
            'autoDuck',
          ])
            delete p.master[k];
          Object.assign(p.master, replacing, { channels: layout });
        } else target.audio = replacing;
      }
      click('[data-reset]', async () => {
        if (await F.confirm('Reset the audio settings and automation for this selection?')) {
          apply({});
          save('Reset audio');
        }
      });
      click('[data-save]', async () => {
        const name = (await F.ask('Audio preset name', 'My mix'))?.trim();
        if (!name) return;
        const values = structuredClone(a);
        for (const k of ['channels', 'speakerMute', 'speakerSolo']) delete values[k];
        const existing = list.find((v) => v.name === name);
        if (existing && !(await F.confirm('Update this preset?'))) return;
        if (existing) existing.values = values;
        else list.push({ name, values });
        F.set('sound-presets', list);
        frame();
      });
      change('[data-preset]', (el) => {
        if (el.value === '') return;
        apply(list[+el.value].values);
        save('Apply audio preset');
      });
      click('[data-manage]', () => {
        if (!list.length) return F.toast('Save an audio preset first.');
        const manager = F.dialog(
          'Audio presets',
          `<div class="stack">${list
            .map(
              (entry, i) =>
                `<div class="row"><span class="grow au-truncate">${F.esc(entry.name)}</span><button data-remove="${i}" title="Delete preset">${F.icon('trash-2')}</button></div>`
            )
            .join('')}</div>`
        );
        for (const el of manager.querySelectorAll('[data-remove]'))
          el.onclick = async () => {
            if (!(await F.confirm('Delete this saved preset?'))) return;
            list.splice(+el.dataset.remove, 1);
            F.set('sound-presets', list);
            manager.close();
            frame();
          };
      });
    }
    frame();
  }

  // Use the same 20 ms RMS and lag convention as batch pairing. For timeline clips,
  // sample the visible trim and speed map, then refine against the actual waveform.
  const syncRate = 12000,
    syncStep = syncRate / 50;
  async function syncSamples(clip, signal) {
    const asset = F.asset(clip.assetId);
    if (!asset || asset.offline || !hasSource({ ...clip, muted: false }))
      throw new Error('Missing or silent source');
    const seconds = Math.min(clip.duration, 90);
    const pcm = new Float32Array(Math.floor(seconds * syncRate));
    if (pcm.length < syncRate * 0.4) throw new Error('Needs 0.4 s of sound');
    // Bound the temporary media window for long or accelerated clips.
    const chunk = Math.max(syncRate, Math.round((syncRate * 15) / Math.max(1, clip.speed || 1)));
    for (let start = 0; start < pcm.length; start += chunk) {
      abort(signal);
      const take = Math.min(chunk, pcm.length - start);
      const { buffer, sourceOffset } = await readSpan(
        asset,
        { ...clip, audio: {} },
        start,
        take,
        syncRate,
        signal
      );
      if (!buffer) throw new Error('Cannot decode sound');
      const data = Array.from({ length: Math.min(buffer.numberOfChannels, 3) }, (_, i) =>
        buffer.getChannelData(i)
      );
      for (let i = 0; i < take; i += syncStep) {
        const stop = Math.min(i + syncStep, take);
        const a = (sourceAt(clip, asset, (start + i) / syncRate) - sourceOffset) * buffer.sampleRate;
        const b = (sourceAt(clip, asset, (start + stop) / syncRate) - sourceOffset) * buffer.sampleRate;
        const stride = (b - a) / (stop - i);
        for (let j = i; j < stop; j++) {
          const index = a + (j - i) * stride;
          let sample = 0;
          for (let ch = 0; ch < data.length; ch++) sample += at(data[ch], index);
          pcm[start + j] = sample / data.length;
        }
      }
    }
    const env = new Float32Array(Math.floor(pcm.length / syncStep));
    for (let i = 0; i < env.length; i++) {
      let power = 0;
      for (let j = i * syncStep; j < (i + 1) * syncStep; j++) power += pcm[j] * pcm[j];
      env[i] = Math.sqrt(power / syncStep);
    }
    return { pcm, env };
  }
  function correlation(x, y, lag, minimum, stride = 1) {
    const first = Math.max(0, lag),
      end = Math.min(x.length, y.length + lag);
    if (end - first < minimum) return 0;
    let sx = 0,
      sy = 0,
      xx = 0,
      yy = 0,
      xy = 0,
      n = 0;
    for (let i = first; i < end; i += stride) {
      const left = x[i],
        right = y[i - lag];
      sx += left;
      sy += right;
      xx += left * left;
      yy += right * right;
      xy += left * right;
      n++;
    }
    const norm = Math.sqrt((n * xx - sx * sx) * (n * yy - sy * sy));
    return norm > 1e-10 ? (n * xy - sx * sy) / norm : 0;
  }
  function measureSync(reference, other) {
    const minimum = Math.max(20, Math.min(reference.env.length, other.env.length) * 0.4);
    const candidates = new Float32Array(3001);
    let peak = 0,
      coarseLag = 0;
    for (let lag = -1500; lag <= 1500; lag++) {
      const r = correlation(reference.env, other.env, lag, minimum);
      candidates[lag + 1500] = r;
      if (r > peak) {
        peak = r;
        coarseLag = lag;
      }
    }
    if (peak < 0.4) throw new Error('No clear match');
    let alternative = 0;
    for (let i = 0; i < candidates.length; i++) {
      if (Math.abs(i - 1500 - coarseLag) > 3) alternative = Math.max(alternative, candidates[i]);
    }
    const stride = Math.max(1, Math.floor(Math.min(reference.pcm.length, other.pcm.length) / 7500));
    let score = 0,
      samples = coarseLag * syncStep;
    for (let lag = (coarseLag - 1) * syncStep; lag <= (coarseLag + 1) * syncStep; lag++) {
      const r = Math.abs(correlation(reference.pcm, other.pcm, lag, minimum * syncStep, stride));
      if (r > score) {
        score = r;
        samples = lag;
      }
    }
    const refined = score >= 0.35;
    const offset = refined ? samples / syncRate : coarseLag / 50;
    const ambiguous = peak - alternative < 0.045;
    return { offset, peak, ambiguous, refined };
  }
  async function sync() {
    const clips = [...F.selected].map((id) => F.p.clips.find((c) => c.id === id)).filter(Boolean);
    if (clips.length < 2) return F.toast('Select the reference clip, then select other clips to sync.');
    F.pause();
    const reference = clips[0];
    const name = (c) => F.asset(c.assetId)?.name || 'No audio';
    const body = F.dialog(
      'Sync by waveform',
      `<div class="stack">
      <span class="muted">Fixed reference · ${F.time(reference.start)}</span><b class="au-truncate">${F.esc(name(reference))}</b>
      <span class="muted">Compares up to 90 seconds of each trimmed source within ±30 seconds. A positive offset places the clip after the reference.</span>
      <div class="au-sync-list stack"></div>
      <div data-progress>Reading reference…</div>
      <div class="row"><button data-cancel>Cancel</button><span class="grow"></span><button class="primary" data-apply disabled>Align clips</button></div>
    </div>`
    );
    const controller = new AbortController();
    const status = body.querySelector('[data-progress]');
    const apply = body.querySelector('[data-apply]');
    const list = body.querySelector('.au-sync-list');
    const rows = [];
    body.addEventListener('dispose', () => controller.abort());
    body.querySelector('[data-cancel]').onclick = body.close;
    let ref;
    try {
      ref = await syncSamples(reference, controller.signal);
    } catch (err) {
      status.textContent = 'Reference · ' + err.message;
      return;
    }
    for (const clip of clips.slice(1)) {
      if (controller.signal.aborted) return;
      status.textContent = `Analysing ${rows.length + 1} of ${clips.length - 1}…`;
      await new Promise((resolve) => setTimeout(resolve, 0));
      let suggested = clip.start - reference.start,
        checked = false,
        message;
      const locked = F.trackOf(clip)?.locked;
      try {
        if (locked) throw new Error('Locked track');
        const result = measureSync(ref, await syncSamples(clip, controller.signal));
        suggested = result.offset;
        checked = !result.ambiguous && reference.start + suggested >= 0;
        message =
          (result.ambiguous ? 'Ambiguous · ' : '') +
          (result.refined ? 'Waveform' : 'Envelope') +
          ' · correlation ' +
          result.peak.toFixed(2);
      } catch (err) {
        message = err.message;
      }
      if (controller.signal.aborted) return;
      const row = document.createElement('div');
      row.className = 'row';
      row.innerHTML = `<input type="checkbox" aria-label="Align ${F.esc(name(clip))}" ${locked ? 'disabled' : ''} ${checked ? 'checked' : ''}>
        <div class="grow au-truncate"><b>${F.esc(name(clip))}</b><div class="muted">${F.esc(message)}</div></div>
        <label class="field">Offset (s)<input type="number" step=".0001" value="${Number(suggested.toFixed(5))}" ${locked ? 'disabled' : ''}></label>`;
      list.append(row);
      const check = row.querySelector('[type=checkbox]'),
        input = row.querySelector('[type=number]');
      rows.push({ clip, check, input });
      input.oninput = () => {
        check.checked = true;
        validate();
      };
      check.onchange = validate;
    }
    function validate() {
      const picked = rows.filter((r) => r.check.checked);
      const invalid = picked.some(
        (r) => !Number.isFinite(r.input.valueAsNumber) || r.input.valueAsNumber + reference.start < -1e-6
      );
      apply.disabled = !picked.length || invalid;
      if (invalid)
        status.textContent = 'Each start must be at or after zero. Adjust the offset or move the reference later.';
      else
        status.textContent = picked.length
          ? `${picked.length} selected. Check offsets before aligning.`
          : 'Check a clip or enter a manual offset. Negative starts need a later reference.';
    }
    validate();
    apply.onclick = () => {
      validate();
      if (apply.disabled) return;
      for (const { clip, check, input } of rows)
        if (check.checked) {
          clip.start = Math.max(0, reference.start + input.valueAsNumber);
        }
      body.close();
      F.commit('Sync by waveform');
    };
  }

  F.sound = {
    render,
    decode,
    meters,
    channels,
    hasAudio,
    sync,
    mount,
    mixer,
    shiftKeys,
    trim: (clip, left) => shiftKeys(clip, -left),
  };
})();

// Capture stays in memory until the user accepts or saves the take.
(() => {
  'use strict';
  const F = window.F;
  F.sound.record = () => {
    F.pause();
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
      F.toast('Microphone capture needs a supported browser on HTTPS or localhost.');
      return;
    }
    const origin = F.t;
    const canPlay = origin < F.duration() - 0.001;
    const dialog = F.dialog(
      'Record voiceover',
      `<div class="stack au-recorder">
      <canvas data-view width="640" height="360" hidden></canvas>
      <div class="row"><span class="muted grow">Start · ${F.time(origin)}</span><strong data-clock>00:00:00:00</strong></div>
      <div class="row"><span class="au-light"></span><span class="grow" aria-live="polite" data-status>Ready to record</span></div>
      <label class="field">Microphone<select data-device><option value="">System default</option></select></label>
      <label class="au-check"><input type="checkbox" data-edit ${canPlay ? 'checked' : 'disabled'}>Play the edit under the recording</label>
      <label class="au-check"><input type="checkbox" data-filter checked>Echo cancellation & noise suppression</label>
      <audio controls data-audition hidden></audio>
      <div class="row au-wrap"><button data-start class="primary">${F.icon('mic')} Record</button>
      <button data-stop disabled>${F.icon('square')} Stop</button><span class="grow"></span>
      <button data-save disabled>Save take</button><button data-use disabled>Add track</button></div>
    </div>`
    );
    const q = (key) => dialog.querySelector('[data-' + key + ']');
    const camera = q('view'),
      paint = camera.getContext('2d');
    const edit = q('edit'),
      mic = q('device'),
      filter = q('filter');
    const audition = q('audition'),
      start = q('start'),
      stop = q('stop'),
      save = q('save'),
      use = q('use');
    const status = q('status'),
      clock = q('clock');
    let recorder, stream, file, url, tick, playback;
    async function devices() {
      if (!navigator.mediaDevices.enumerateDevices) return;
      try {
        const selected = mic.value;
        const inputs = (await navigator.mediaDevices.enumerateDevices()).filter(
          (d) => d.kind === 'audioinput' && d.deviceId
        );
        mic.innerHTML = '<option value="">System default</option>';
        inputs.forEach((d, i) => mic.add(new Option(d.label || 'Microphone ' + (i + 1), d.deviceId)));
        mic.value = selected;
      } catch {
        /* Default microphone remains selectable. */
      }
    }
    devices();
    function release() {
      cancelAnimationFrame(tick);
      stream?.getTracks().forEach((t) => t.stop());
      stream = null;
      if (playback) {
        F.pause();
        F.loop = playback.loop;
        F.rate = playback.rate;
        F.seek(origin);
        playback = null;
      }
      dialog.querySelector('.au-light').classList.remove('hot');
    }
    function available(value) {
      stop.disabled = true;
      filter.disabled = mic.disabled = start.disabled = !value;
      edit.disabled = !value || !canPlay;
      save.disabled = use.disabled = !value || !file;
    }
    dialog.addEventListener('dispose', () => {
      if (recorder?.state === 'recording') recorder.stop();
      release();
      audition.pause();
      if (url) URL.revokeObjectURL(url);
    });
    start.onclick = async () => {
      available(false);
      audition.pause();
      status.textContent = 'Opening microphone…';
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            ...(mic.value ? { deviceId: { exact: mic.value } } : {}),
            noiseSuppression: filter.checked,
            echoCancellation: filter.checked,
            autoGainControl: false,
          },
        });
        if (!dialog.isConnected) {
          release();
          return;
        }
        devices();
        const mimeType = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus'].find((v) =>
          MediaRecorder.isTypeSupported(v)
        );
        recorder = new MediaRecorder(stream, mimeType ? { mimeType } : {});
        const chunks = [];
        recorder.ondataavailable = (event) => {
          if (event.data.size) chunks.push(event.data);
        };
        recorder.onerror = (event) => {
          status.textContent = event.error?.message || 'Recording stopped unexpectedly.';
          release();
          available(true);
        };
        recorder.onstop = () => {
          release();
          if (!dialog.isConnected) return;
          if (chunks.length) {
            const type = chunks[0].type || recorder.mimeType;
            const extension = type.includes('mp4') ? 'm4a' : type.includes('ogg') ? 'ogg' : 'webm';
            const name = 'Voiceover-' + new Date().toISOString().replace(/[:.]/g, '-') + '.' + extension;
            file = new File(chunks, name, { type });
            if (url) URL.revokeObjectURL(url);
            audition.src = url = URL.createObjectURL(file);
            status.textContent = 'Review your take, then add it at ' + F.time(origin) + '.';
            start.innerHTML = F.icon('mic') + ' Retake';
          } else status.textContent = 'The microphone returned no audio.';
          audition.hidden = !file;
          available(true);
        };
        camera.hidden = !edit.checked;
        audition.hidden = true;
        if (edit.checked) {
          playback = { loop: F.loop, rate: F.rate };
          F.loop = false;
          F.rate = 1;
          F.seek(origin);
          await F.play();
          if (!dialog.isConnected) {
            release();
            return;
          }
        }
        recorder.start(1000);
        const since = performance.now();
        dialog.querySelector('.au-light').classList.add('hot');
        status.textContent = 'Recording';
        stop.disabled = false;
        function draw() {
          clock.textContent = F.time((performance.now() - since) / 1000);
          if (!camera.hidden) {
            const source = F.$('picture');
            const scale = Math.min(camera.width / source.width, camera.height / source.height);
            const width = source.width * scale,
              height = source.height * scale;
            paint.clearRect(0, 0, camera.width, camera.height);
            paint.drawImage(source, (camera.width - width) / 2, (camera.height - height) / 2, width, height);
          }
          tick = requestAnimationFrame(draw);
        }
        draw();
      } catch (error) {
        release();
        available(true);
        audition.hidden = !file;
        status.textContent =
          error.name === 'NotAllowedError' ? 'Allow microphone access in the browser to record.' : error.message;
      }
    };
    stop.onclick = () => {
      if (recorder?.state === 'recording') recorder.stop();
      stop.disabled = true;
      status.textContent = 'Finishing take…';
    };
    save.onclick = () => F.download(file, file.name);
    use.onclick = async () => {
      available(false);
      audition.pause();
      status.textContent = 'Reading recording…';
      try {
        const asset = await F.baseAsset(file);
        if (!dialog.isConnected) {
          URL.revokeObjectURL(asset.url);
          return;
        }
        F.assets.set(asset.id, asset);
        const track = F.track('audio', 'Voiceover');
        const clip = F.makeClip(asset, track.id, origin);
        F.p.tracks.push(track);
        F.p.clips.push(clip);
        F.selected = new Set([clip.id]);
        dialog.close();
        F.commit('Record voiceover');
        F.inspector('audio');
      } catch (error) {
        available(true);
        status.textContent = 'This browser could not import the take. Use Save take to keep the recording.';
      }
    };
  };
})();
