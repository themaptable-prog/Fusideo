(() => {
  'use strict';
  const catalog = {};
  function add(area, engine, rows) {
    for (const line of rows.trim().split('\n')) {
      const [kind, label, icon, width, height] = line.trim().split('|');
      catalog[kind] = {
        kind,
        label,
        icon,
        area,
        engine,
        width: Number(width) || 225,
        height: Number(height) || 155,
      };
    }
  }
  add(
    'Editor',
    'core',
    `
library|Media library|folder-closed|205|170
tray|Import tray|folder-input|196|148
archive|Archive builder|archive|196|154
preview|Preview|monitor-play|212|144
inspector|Inspector|sliders-horizontal|238|150
timeline|Timeline|panels-top-left|238|146
overview|Timeline overview|scan-line|216|92
transport|Transport|circle-play|190|82
timecode|Timecode|timer|152|72
program|Clean output|monitor|164|110
markers|Markers|bookmark|165|110
effects|Effects browser|sparkles|170|132
visual|Video inspector|video
audioClip|Audio inspector|audio-lines
effectEdit|Effect inspector|wand-sparkles
`
  );
  add(
    'Story & sources',
    'story',
    `
story|Storyboard|gallery-horizontal|235|184
shots|Shot list|list-checks
source|Source viewer|film
selects|Selects bin|star
takes|Compare takes|gallery-vertical-end
multicam|Multicam|grid-2x2
scene|Scene finder|scan-search
usage|Media usage|network
trim|Trim monitor|between-horizontal-start
drawing|Drawing|pencil
sequences|Sequences|layers
`
  );
  add(
    'Speech & text',
    'story',
    `
captions|Caption editor|captions
script|Script reader|scroll-text
notes|Review notes|notebook-pen
beat|Beat grid|drum
silence|Silence finder|audio-lines
narration|Narration|mic
transcript|Transcript|text-search
description|Audio description|speech
dialogue|Dialogue|message-square
review|Accessibility review|accessibility
cues|Cue sheet|list-music
`
  );
  add(
    'Picture & motion',
    'picture',
    `
colour|Colour balance|palette
compare|Comparison|columns-2
curves|Keyframe graph|chart-spline
masks|Masks|scan
tracker|Motion tracker|crosshair
reframe|Reframe|crop
scopes|Video scopes|chart-no-axes-combined
looks|Looks|swatch-book
speed|Speed curve|gauge
transitions|Transitions|blend
titles|Titles|type
privacy|Privacy review|scan-face
`
  );
  add(
    'Mixing & surround',
    'sound',
    `
mixer|Mixer|sliders-vertical|260|230
meters|Output meters|chart-column|120|120
eq|Equaliser|audio-waveform
dynamics|Dynamics|activity
panner|Spatial panner|radar
routing|Channel routing|waypoints
loudness|Loudness|volume-2
phase|Phase & mono|waves
speakerTest|Speaker test|speaker
spectral|Spectral repair|audio-waveform|190|180
`
  );
  add(
    'Workflows & output',
    'delivery',
    `
thumbnail|Thumbnail|image|246|214
workflows|Workflows|workflow|262|240
queue|Batch queue|list-end
names|Filename preview|file-pen-line
metadata|Metadata|tags
pairing|Audio pairing|combine
frames|Compare frames|images
conflicts|Batch exceptions|list-filter
quality|Quality check|clipboard-check
rehearsal|Batch rehearsal|route
`
  );
  add(
    'Workspace tools',
    'tools',
    `
actions|Action list|list-tree|132|102
custom|Custom controls|settings-2|180|112
commands|Command search|search
storage|Storage|hard-drive
device|Device check|cpu
performance|Performance|chart-line
recovery|Recovery|history
checklist|Checklist|list-checks
guide|Learning guide|book-open
history|Edit history|undo-2
bindings|Shortcuts|keyboard
`
  );
  const create = (kind, props = {}) => ({ id: F.id(), kind, ...props });
  const group = (axis, parts, weights = []) =>
    create('group', { axis, parts, weights: parts.map((_, i) => weights[i] || 1), selected: parts[0]?.id });
  const tab = (name, icon, root) => ({ id: F.id(), name, icon, root });
  const sizes = ['Phone', 'Tablet', 'Desktop', 'Ultrawide'];
  const sizeFor = (w, h) =>
    w < 690 || (w < 920 && w < h) ? sizes[0] : w < 1060 ? sizes[1] : w < 2120 ? sizes[2] : sizes[3];
  const layouts = [
    'Studio',
    'Creator',
    'Story Maker',
    'Vertical',
    'Cut & compare',
    'Sound studio',
    'Colour',
    'Batch review',
  ];
  function preset(name, size) {
    const mobile = size === 'Phone',
      mid = size === 'Tablet';
    const c = create,
      deck = (...parts) => group('tabs', parts);
    const beside = (nodes, weights) => group('row', nodes, weights),
      over = (nodes, weights) => group('column', nodes, weights);
    let edit;
    if (name === 'Story Maker') {
      edit = mobile
        ? over([deck(c('preview'), c('library'), c('narration')), c('story')], [46, 54])
        : over(
            [
              beside([c('library'), c('preview'), deck(c('narration'), c('titles'), c('guide'))], [25, 50, 25]),
              c('story'),
            ],
            [58, 42]
          );
    } else if (name === 'Vertical') {
      edit = over([c('preview'), c('library'), c('timeline'), c('inspector')], [3, 2, 3, 2]);
    } else if (name === 'Cut & compare') {
      const pair = mobile ? deck(c('preview'), c('source'), c('compare')) : beside([c('source'), c('preview')]);
      edit = over([pair, c('timeline'), c('overview')], [48, 36, 16]);
    } else if (name === 'Sound studio') {
      edit = over(
        [
          mobile
            ? deck(c('mixer'), c('panner'), c('meters'))
            : beside([c('mixer'), deck(c('panner'), c('eq'), c('dynamics')), c('meters')], [55, 29, 16]),
          c('timeline'),
        ],
        [66, 34]
      );
    } else if (name === 'Colour') {
      edit = over(
        [
          mobile
            ? deck(c('preview'), c('colour'), c('scopes'))
            : beside([c('colour'), c('preview'), c('scopes')], [25, 50, 25]),
          c('timeline'),
        ],
        [68, 32]
      );
    } else if (name === 'Batch review') {
      edit = mobile
        ? deck(c('workflows'), c('pairing'), c('names'), c('queue'))
        : beside([c('workflows'), over([deck(c('pairing'), c('names'), c('metadata')), c('queue')])], [65, 35]);
    } else if (mobile) {
      edit = over([deck(c('preview'), c('library'), c('inspector')), c('timeline')], [54, 46]);
    } else if (mid) {
      edit = over([beside([c('preview'), deck(c('library'), c('inspector'))], [64, 36]), c('timeline')], [56, 44]);
    } else if (size === 'Ultrawide') {
      edit = over(
        [beside([c('library'), c('source'), c('preview'), c('inspector')], [17, 30, 35, 18]), c('timeline')],
        [56, 44]
      );
    } else {
      const panels =
        name === 'Creator'
          ? beside([deck(c('library'), c('inspector')), c('preview')], [32, 68])
          : beside([c('library'), c('preview'), c('inspector')], [24, 53, 23]);
      edit = over([panels, c('timeline')], [57, 43]);
    }
    const pages = [
      tab('Edit', 'clapperboard', edit),
      tab('Mixer', 'sliders-vertical', c('mixer')),
      tab('Thumbnail', 'image', c('thumbnail')),
      tab('Workflows', 'workflow', c('workflows')),
    ];
    return { pages, active: pages[0].id, preset: name };
  }
  F.parts = { catalog, create, group, tab, sizes, sizeFor, layouts, preset };
})();
