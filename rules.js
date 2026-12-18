(() => {
  'use strict';
  const F = window.F;
  const savedKey = 'fieldPrograms';
  const cleanKey = (key) => key && !['__proto__', 'constructor', 'prototype'].includes(key);
  const get = (obj, key) => (obj && cleanKey(key) && Object.hasOwn(obj, key) ? obj[key] : '');
  const string = (value) => (value == null ? '' : String(value));
  const number = (value) => (Number.isFinite(+value) ? +value : 0);
  const operations = {
    set: 'Set to',
    empty: 'Fill if empty',
    prefix: 'Add prefix',
    suffix: 'Add suffix',
    replace: 'Replace text',
    remove: 'Remove text',
    trim: 'Trim spaces',
    upper: 'UPPER CASE',
    lower: 'lower case',
    title: 'Title Case',
    split: 'Split & keep part',
    slice: 'Extract characters',
    pad: 'Pad on left',
    date: 'Format date',
    add: 'Add number',
    multiply: 'Multiply by',
    lookup: 'Look up in CSV',
    clear: 'Clear field',
  };
  const predicates = {
    always: 'Always',
    present: 'Has value',
    blank: 'Is blank',
    eq: 'Equals',
    ne: 'Does not equal',
    contains: 'Contains',
    starts: 'Starts with',
    ends: 'Ends with',
    gt: 'Greater than',
    lt: 'Less than',
  };
  function filename(name) {
    const leaf = string(name).split(/[\\/]/).pop();
    const dot = leaf.lastIndexOf('.');
    return dot > 0 ? [leaf.slice(0, dot), leaf.slice(dot + 1)] : [leaf, ''];
  }
  function safePart(input) {
    const value = input
      .replace(/[<>:"/\\|?*\x00-\x1f]/g, '_')
      .trim()
      .replace(/[. ]+$/, '');
    return /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(value) ? '_' + value : value;
  }
  function dateFormat(input, pattern = 'YYYY-MM-DD') {
    if (!input && input !== 0) return '';
    const dt = new Date(/^\d{13}$/.test(input) ? +input : input);
    if (!Number.isFinite(dt.valueOf())) return '';
    const [Y, M, D, h, m, s] = dt.toISOString().split(/[-T:.Z]/);
    const digits = { YYYY: Y, YY: Y.slice(-2), MM: M, DD: D, hh: h, mm: m, ss: s };
    return pattern.replace(/YYYY|YY|MM|DD|hh|mm|ss/g, (token) => digits[token]);
  }
  function format(pattern, ctx = {}) {
    const [name, ext] = filename(ctx.name);
    const metadata = ctx.metadata || {};
    const values = {
      name,
      ext,
      stem: name,
      filename: ctx.name,
      original_name: filename(ctx.originalName || ctx.name)[0],
      original_filename: ctx.originalName || ctx.name,
      stage: ctx.stage || '',
      sequence: ctx.sequence ?? 1,
      duration: ctx.duration == null ? '' : +number(ctx.duration).toFixed(3),
      folder: ctx.folder || '',
      modified: ctx.modified,
      capture_date: dateFormat(metadata.date) || dateFormat(metadata.creationTime),
      modified_date: dateFormat(ctx.modified),
    };
    return string(pattern).replace(/\{([^{}]+)\}/g, (whole, expression) => {
      const colon = expression.indexOf(':');
      const key = (colon < 0 ? expression : expression.slice(0, colon)).trim();
      const arg = colon < 0 ? '' : expression.slice(colon + 1);
      let value;
      if (key.startsWith('meta.')) value = get(metadata, key.slice(5));
      else if (key.startsWith('var.')) value = get(ctx.vars, key.slice(4));
      else if (Object.hasOwn(values, key)) value = values[key];
      else if (ctx.vars && Object.hasOwn(ctx.vars, key)) value = get(ctx.vars, key);
      else value = get(metadata, key);
      if (/^\d+$/.test(arg)) return string(value).padStart(Math.min(128, +arg), '0');
      return string(value);
    });
  }
  function matches(mode, left, right) {
    switch (mode) {
      case 'present':
        return !!left.trim();
      case 'blank':
        return !left.trim();
      case 'eq':
        return left === right;
      case 'ne':
        return left !== right;
      case 'contains':
        return left.includes(right);
      case 'starts':
        return left.startsWith(right);
      case 'ends':
        return left.endsWith(right);
      case 'gt':
        return +left > +right;
      case 'lt':
        return +left < +right;
      default:
        return true;
    }
  }
  // Read the first two columns as a lookup table, including quoted commas and doubled quotes.
  function readTable(csv) {
    const table = new Map();
    const text =
      string(csv)
        .replace(/^\uFEFF/, '')
        .replace(/\r\n?/g, '\n') + '\n';
    let quoted = false,
      field = '',
      row = [];
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (c === '"') {
        if (quoted && text[i + 1] === '"') {
          field += '"';
          i++;
        } else quoted = !quoted;
      } else if (!quoted && (c === ',' || c === '\n')) {
        row.push(field);
        field = '';
        if (c === '\n') {
          if (row.length > 1) table.set(row[0], row[1]);
          row = [];
        }
      } else field += c;
    }
    return table;
  }
  function transform(op, value, a, b, csv) {
    switch (op) {
      case 'set':
        return a;
      case 'empty':
        return value.trim() ? value : a;
      case 'clear':
        return '';
      case 'prefix':
        return a + value;
      case 'suffix':
        return value + a;
      case 'replace':
        return a ? value.split(a).join(b) : value;
      case 'remove':
        return a ? value.split(a).join('') : value;
      case 'trim':
        return value.trim().replace(/\s+/g, ' ');
      case 'upper':
        return value.toUpperCase();
      case 'lower':
        return value.toLowerCase();
      case 'title':
        return value.toLowerCase().replace(/(^|[\s_\-])\p{L}/gu, (s) => s.toUpperCase());
      case 'split':
        return value.split(a).at(+b < 0 ? +b : Math.max(0, number(b) - 1)) ?? '';
      case 'slice':
        return value.slice(number(a), b ? number(a) + Math.max(0, number(b)) : undefined);
      case 'pad':
        return value.padStart(Math.min(1000, number(a)), b || '0');
      case 'date':
        return dateFormat(value, a || 'YYYY-MM-DD') || value;
      case 'add':
        return String(number(value) + number(a));
      case 'multiply':
        return String(number(value) * number(a));
      case 'lookup':
        return readTable(csv).get(a || value) ?? (b || value);
      default:
        return value;
    }
  }
  function apply(rules = [], ctx = {}, inspect) {
    const state = { ...ctx, metadata: { ...ctx.metadata }, vars: { ...ctx.vars } };
    state.originalName ||= state.name;
    const [base, ext] = filename(state.name);
    const suffix = ext ? '.' + ext : '';
    let name = base;
    state.folder = string(state.folder);
    for (const block of rules) {
      const key = string(block.key).trim();
      const { target, op, when } = block;
      const fields = target === 'var' ? state.vars : state.metadata;
      const before = target === 'name' ? name : target === 'folder' ? state.folder : string(get(fields, key));
      const allowed = !block.disabled && matches(when, format(block.left, state), format(block.right, state));
      if (!allowed || (!['name', 'folder'].includes(target) && !cleanKey(key))) {
        inspect?.(false, before, before);
        continue;
      }
      const after = transform(op, before, format(block.a, state), format(block.b, state), block.csv);
      if (target === 'name') {
        name = after;
        state.name = name + suffix;
      } else if (target === 'folder') state.folder = after;
      else if (op === 'clear') delete fields[key];
      else fields[key] = after;
      inspect?.(true, before, after);
    }
    return {
      name: (safePart(name) || safePart(base) || 'Untitled') + suffix,
      folder: state.folder.split(/[\\/]/).map(safePart).filter(Boolean).join('/'),
      metadata: state.metadata,
      vars: state.vars,
    };
  }
  const targets = { name: 'Filename', folder: 'Folder', meta: 'Metadata', var: 'Variable' };
  const tags = () => F.output?.tagKeys || ['title', 'artist', 'date', 'genre'];
  function options(items, selected) {
    return Object.entries(items)
      .map(
        ([key, label]) =>
          '<option value="' +
          F.esc(key) +
          '"' +
          (key === selected ? ' selected' : '') +
          '>' +
          F.esc(label) +
          '</option>'
      )
      .join('');
  }
  function rule(target = 'name', op = 'suffix', a = '', key = 'title') {
    return { target, op, a, key, b: '', left: '{title}', right: '', when: 'always' };
  }
  function card(block, index, total, tagID) {
    const { op, when, target } = block;
    const input = (id, label, list = '') =>
      '<label class="fr-input"><span>' +
      label +
      '</span><input data-key="' +
      id +
      '" value="' +
      F.esc(string(block[id])) +
      '"' +
      (list ? ' list="' + list + '"' : '') +
      '></label>';
    const select = (id, label, items) =>
      '<label class="fr-input"><span>' +
      label +
      '</span><select data-key="' +
      id +
      '">' +
      options(items, block[id]) +
      '</select></label>';
    const action = (action, icon, label, disabled = false) =>
      '<button class="icon ghost" type="button" data-action="' +
      action +
      '" title="' +
      label +
      '" aria-label="' +
      label +
      '"' +
      (disabled ? ' disabled' : '') +
      '>' +
      F.icon(icon) +
      '</button>';
    const args =
      {
        set: ['Value'],
        empty: ['Value'],
        prefix: ['Prefix'],
        suffix: ['Suffix'],
        replace: ['Find', 'Replace with'],
        remove: ['Text to remove'],
        split: ['Delimiter', 'Part (1 or −1 for last)'],
        slice: ['Start (from 0)', 'Length'],
        pad: ['Total length', 'Fill character'],
        date: ['UTC · YYYY-MM-DD hh:mm:ss'],
        add: ['Number'],
        multiply: ['Number'],
        lookup: ['Key or leave for current value', 'Fallback'],
      }[op] || [];
    return (
      '<article class="fr-block' +
      (block.disabled ? ' fr-off' : '') +
      '" data-index="' +
      index +
      '">' +
      '<div class="row fr-actions"><strong>' +
      (index + 1) +
      '</strong><output class="grow"></output>' +
      action('toggle', block.disabled ? 'eye-off' : 'eye', block.disabled ? 'Enable rule' : 'Disable rule') +
      action('up', 'chevron-up', 'Move up', index === 0) +
      action('down', 'chevron-down', 'Move down', index === total - 1) +
      action('copy', 'copy', 'Duplicate rule') +
      action('delete', 'trash-2', 'Remove rule') +
      '</div>' +
      '<div class="fr-line">' +
      select('target', 'Write to', targets) +
      (target === 'meta'
        ? input('key', 'Tag or custom key', tagID)
        : target === 'var'
          ? input('key', 'Variable name')
          : '') +
      select('op', 'Operation', operations) +
      args.map((arg, i) => input(i ? 'b' : 'a', arg)).join('') +
      '</div>' +
      (op === 'lookup'
        ? '<div class="fr-line"><label class="fr-input"><span>CSV · first column to second</span><textarea rows="3" data-key="csv">' +
          F.esc(string(block.csv)) +
          '</textarea></label><label class="fr-input">Load table<input type="file" accept=".csv,text/csv" data-import></label></div>'
        : '') +
      '<div class="fr-line">' +
      select('when', 'Run if', predicates) +
      (when === 'always'
        ? ''
        : input('left', 'Test value') +
          (['blank', 'present'].includes(when) ? '' : input('right', 'Compare with'))) +
      '</div></article>'
    );
  }
  function edit(rules = [], ctx = {}) {
    const list = structuredClone(rules).map((block) => ({ ...rule(), ...block }));
    if (!list.length) list.push(rule());
    const tagID = 'fr-' + F.id();
    const samples = Array.from(F.assets.values()).filter((asset) => !asset.temporary);
    const first = {
      name: 'Take-07.mp4',
      metadata: { title: 'Take 07', artist: 'Presenter' },
      stage: 'Ready',
      sequence: 1,
      ...ctx,
    };
    if (!first.name) first.name = 'Take-07.mp4';
    let sample = first;
    const html = `
      <div class="fr-builder">
        <div class="fr-nav">
          <select data-saved aria-label="Load saved rules"></select>
          <button data-save>${F.icon('bookmark')} Save set</button>
          <button data-remove class="icon ghost" aria-label="Remove saved set" title="Remove saved set">${F.icon('trash-2')}</button>
          <span class="grow"></span><button data-example>Use example</button>
        </div>
        <div class="fr-main">
          <div class="fr-program">
            <div data-blocks></div>
            <button data-add>${F.icon('plus')} Add rule</button>
          </div>
          <aside class="stack fr-inspect">
            <label class="field">Preview file<select data-sample>
            <option value="">${F.esc(first.name)}</option>
            ${samples.map((asset, i) => '<option value="' + i + '">' + F.esc(asset.name) + '</option>').join('')}
            </select></label>
            <output data-result></output>
            <strong>Insert a value</strong>
            <div class="fr-tokens"></div>
            <small class="muted">Rules run from top to bottom. Filename rules keep the extension. Read saved values with {var.key} or {meta.key}. Each format supports a different set of tags.</small>
          </aside>
        </div>
        <div class="row fr-foot"><button class="ghost" data-clear>Clear rules</button><span class="grow"></span><button data-cancel>Cancel</button><button class="primary" data-done>Apply rules</button></div>
        <datalist id="${tagID}">${tags()
          .map((k) => '<option value="' + F.esc(k) + '">')
          .join('')}</datalist>
      </div>`;
    const body = F.dialog('Filename & metadata rules', html, { wide: true });
    const $ = (selector) => body.querySelector(selector);
    const saved = () => F.get(savedKey, {});
    let lastInput;
    function savedOptions(selected = '') {
      $('[data-saved]').innerHTML =
        '<option value="">Load a rule set…</option>' +
        options(Object.fromEntries(Object.keys(saved()).map((k) => [k, k])), selected);
      $('[data-remove]').disabled = !selected;
    }
    function preview() {
      const logs = [];
      const result = apply(list, sample, (ran, before, after) => {
        logs.push(ran ? (before || '∅') + ' → ' + (after || '∅') : 'Skipped');
      });
      body.querySelectorAll('.fr-block output').forEach((out, i) => {
        out.textContent = logs[i];
        out.title = logs[i];
      });
      const rows = (entries) =>
        Object.entries(entries)
          .map(([k, v]) => '<dt>' + F.esc(k) + '</dt><dd>' + F.esc(string(v)) + '</dd>')
          .join('');
      $('[data-result]').innerHTML =
        '<strong>' +
        F.esc([result.folder, result.name].filter(Boolean).join('/')) +
        '</strong><dl>' +
        rows(result.metadata) +
        '</dl>' +
        (Object.keys(result.vars).length ? '<span>Variables</span><dl>' + rows(result.vars) + '</dl>' : '');
      const tokens = [
        'name',
        'original_name',
        'ext',
        'sequence:03',
        'stage',
        'folder',
        'duration',
        'capture_date',
        'modified_date',
        'title',
        'artist',
        'album',
        ...Object.keys(result.vars).map((k) => 'var.' + k),
        ...Object.keys(result.metadata)
          .filter((k) => !['title', 'artist', 'album'].includes(k))
          .map((k) => 'meta.' + k),
      ];
      $('.fr-tokens').innerHTML = tokens
        .map(
          (t) =>
            '<button data-token title="' + F.esc(format('{' + t + '}', sample)) + '">{' + F.esc(t) + '}</button>'
        )
        .join('');
    }
    function draw(activeIndex = 0) {
      $('[data-blocks]').innerHTML = list.map((b, i) => card(b, i, list.length, tagID)).join('');
      lastInput = $('[data-index="' + activeIndex + '"] [data-key="a"]');
      preview();
    }
    function update(event) {
      const field = event.target;
      const key = field.dataset.key;
      if (!key) return;
      const index = +field.closest('article').dataset.index;
      const block = list[index];
      block[key] = field.value;
      if (field.tagName === 'SELECT') {
        if (key === 'op' && block.op === 'date') block.a = 'YYYY-MM-DD';
        if (key === 'op' && block.op === 'pad') block.a = '3';
        if (key === 'target' && block.target === 'var' && block.key === 'title') block.key = 'value';
        draw(index);
      } else preview();
    }
    savedOptions();
    draw();
    $('[data-blocks]').addEventListener('input', update);
    $('[data-blocks]').addEventListener('change', async (event) => {
      if (!event.target.matches('[data-import]')) return;
      const file = event.target.files[0];
      if (!file) return;
      const block = list[+event.target.closest('article').dataset.index];
      block.csv = await file.text();
      draw(list.indexOf(block));
    });
    $('[data-blocks]').addEventListener('focusin', (event) => {
      if (event.target.matches('input[data-key]:not([data-key="key"])')) lastInput = event.target;
    });
    $('[data-blocks]').addEventListener('click', (event) => {
      const button = event.target.closest('[data-action]');
      if (!button) return;
      const index = +button.closest('article').dataset.index;
      const block = list[index];
      switch (button.dataset.action) {
        case 'up':
          list.splice(index - 1, 0, list.splice(index, 1)[0]);
          break;
        case 'down':
          list.splice(index + 1, 0, list.splice(index, 1)[0]);
          break;
        case 'copy':
          list.splice(index + 1, 0, structuredClone(block));
          break;
        case 'delete':
          list.splice(index, 1);
          break;
        case 'toggle':
          block.disabled = !block.disabled;
          break;
      }
      draw(button.dataset.action === 'copy' ? index + 1 : list.indexOf(block));
    });
    $('.fr-tokens').onclick = (event) => {
      if (!event.target.matches('[data-token]')) return;
      if (!lastInput) return F.toast('Choose a value field in a rule.');
      lastInput.focus();
      lastInput.setRangeText(event.target.textContent, lastInput.selectionStart, lastInput.selectionEnd, 'end');
      lastInput.dispatchEvent(new Event('input', { bubbles: true }));
    };
    $('[data-sample]').onchange = (event) => {
      const asset = samples[event.target.value];
      sample = asset
        ? {
            ...first,
            name: asset.name,
            originalName: asset.name,
            duration: asset.duration,
            metadata: asset.metadata || {},
            modified: asset.file?.lastModified,
          }
        : first;
      preview();
    };
    $('[data-add]').onclick = () => {
      list.push(rule('meta', 'set', '{name}'));
      draw(list.length - 1);
      $('[data-add]').scrollIntoView({ block: 'nearest' });
    };
    $('[data-clear]').onclick = () => {
      list.length = 0;
      draw();
    };
    $('[data-example]').onclick = () => {
      list.splice(
        0,
        list.length,
        rule('var', 'set', '{capture_date}', 'day'),
        rule('var', 'empty', '{modified_date}', 'day'),
        rule('meta', 'empty', '{original_name}'),
        rule('name', 'set', '{sequence:03}_{title}'),
        rule('folder', 'set', '{var.day}/{stage}')
      );
      draw();
    };
    $('[data-saved]').onchange = (event) => {
      const label = event.target.value;
      $('[data-remove]').disabled = !label;
      if (label) {
        list.splice(0, list.length, ...saved()[label]);
        draw();
      }
    };
    $('[data-save]').onclick = async () => {
      const label = (await F.ask('Save rule set', $('[data-saved]').value || 'My rules'))?.trim();
      if (!label) return;
      if (Object.hasOwn(saved(), label) && !(await F.confirm('Replace “' + label + '”?'))) return;
      F.set(savedKey, { ...saved(), [label]: list });
      savedOptions(label);
    };
    $('[data-remove]').onclick = async () => {
      const label = $('[data-saved]').value;
      if (!label || !(await F.confirm('Delete “' + label + '”?'))) return;
      const all = saved();
      delete all[label];
      F.set(savedKey, all);
      savedOptions();
    };
    return new Promise((resolve) => {
      body.addEventListener('dispose', () => resolve(null), { once: true });
      $('[data-done]').onclick = () => {
        if (
          list.some((b) => !b.disabled && ['meta', 'var'].includes(b.target) && !cleanKey(string(b.key).trim()))
        ) {
          return F.toast('Enter a tag or variable name for every active rule.');
        }
        resolve(list);
        body.close();
      };
      $('[data-cancel]').onclick = body.close;
    });
  }
  F.rules = { edit, apply, format, readTable };
})();
