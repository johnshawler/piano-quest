/* Piano Quest — screens and game flow. */
(function () {
  'use strict';
  const PA = window.PA;
  const C = PA.Curriculum, Store = PA.Store, Audio = PA.Audio, Input = PA.Input, Midi = PA.Midi;
  const $ = (sel, el) => (el || document).querySelector(sel);
  const $$ = (sel, el) => Array.from((el || document).querySelectorAll(sel));
  const esc = s => String(s).replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));
  const now = () => performance.now() / 1000;

  const STAR = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2l3.1 6.3 6.9 1-5 4.9 1.2 6.8L12 17.8 5.8 21l1.2-6.8-5-4.9 6.9-1z"/></svg>';
  const CROWN = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 18h18v2.5H3zM3 16 2 7l5.5 4L12 4l4.5 7L22 7l-1 9z"/></svg>';
  const LOCK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 10V7a5 5 0 0 1 10 0v3h1.5A1.5 1.5 0 0 1 20 11.5v8a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 19.5v-8A1.5 1.5 0 0 1 5.5 10zm2.2 0h5.6V7a2.8 2.8 0 0 0-5.6 0z"/></svg>';
  const KIND = { exercise: 'Exercise', song: 'Tune', scale: 'Scale', quest: 'Key Quest' };
  const TEMPO = [null, { bpm: 56, name: 'Slow', crown: 'Bronze' }, { bpm: 72, name: 'Steady', crown: 'Silver' }, { bpm: 92, name: 'Quick', crown: 'Gold' }];
  const PITCH_SHARP = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];
  const PITCH_FLAT = ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'G♭', 'G', 'A♭', 'A', 'B♭', 'B'];
  const NUMBER_WORDS = { 5: 'Five', 10: 'Ten', 20: 'Twenty', 30: 'Thirty', 40: 'Forty' };

  const stage = $('#stage');
  let screen = 'map';
  let worldIndex = 0;
  let playKeys, freeKeys;

  /* ---------- Fit the 1024 x 768 stage to the screen ---------- */
  function fit() {
    const box = $('#fit');
    const s = Math.min(box.clientWidth / 1024, box.clientHeight / 768);
    stage.style.transform = 'translate(-50%, -50%) scale(' + (s > 0 ? s : 1) + ')';
  }

  function show(name) {
    screen = name;
    ['map', 'play', 'free'].forEach(n => { $('#screen-' + n).hidden = n !== name; });
    wakeLock(name !== 'map');
  }

  /* ---------- Scenery: each key is a land with its own sky ---------- */
  const calm = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const LANDS = {
    C: { bright: '#ffb347', sky: ['#1a1246', '#7b2a63', '#ff8a3c'], layers: ['#6a2a5c', '#431d50', '#1d1034'], stars: 26 },
    F: { bright: '#3fd6c6', sky: ['#031a24', '#07434c', '#1f9c8c'], layers: ['#0b4a4c', '#07323a', '#041b24'], stars: 60 },
    G: { bright: '#6db6ff', sky: ['#040a2c', '#0e2f7c', '#4aa3f0'], layers: ['#3f72c8', '#1d438e', '#0a1b4a'], stars: 70 },
    Bb: { bright: '#c79bff', sky: ['#090420', '#35146c', '#b655c8'], layers: ['#55299c', '#2e1566', '#130930'], stars: 90 },
  };
  function seeded(seed) {
    let a = seed >>> 0;
    return function () { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }
  /* A skyline across the stage: rolling hills, or sharp peaks when jagged. */
  function ridge(rnd, y, amp, step, jagged) {
    const pts = [];
    for (let x = -step; x <= 1024 + step; x += step) pts.push([x, y - rnd() * amp]);
    let d = 'M' + pts[0][0] + ' ' + pts[0][1].toFixed(1);
    for (let i = 1; i < pts.length; i++) {
      if (jagged) d += ' L' + pts[i][0] + ' ' + pts[i][1].toFixed(1);
      else { const mx = (pts[i - 1][0] + pts[i][0]) / 2, my = (pts[i - 1][1] + pts[i][1]) / 2; d += ' Q' + pts[i - 1][0] + ' ' + pts[i - 1][1].toFixed(1) + ' ' + mx + ' ' + my.toFixed(1); }
    }
    return d + ' L1060 800 L-40 800 Z';
  }
  function pines(rnd, y, min, max, gap) {
    let d = '';
    for (let x = -10; x < 1040; x += gap * (0.7 + rnd() * 0.6)) {
      const h = min + rnd() * (max - min), w = h * 0.3, b = y + rnd() * 14;
      d += 'M' + (x - w).toFixed(1) + ' ' + b.toFixed(1) + ' L' + x.toFixed(1) + ' ' + (b - h).toFixed(1) + ' L' + (x + w).toFixed(1) + ' ' + b.toFixed(1) + ' Z ';
    }
    return d + 'M-40 ' + (y + 6) + ' H1060 V800 H-40 Z';
  }
  function sceneMarkup(id) {
    const L = LANDS[id], rnd = seeded(id.charCodeAt(0) * 7919 + id.length);
    const cls = ['tw', 'tw b', 'tw c', '', ''];
    let stars = '';
    for (let i = 0; i < L.stars; i++) {
      const r = 0.6 + rnd() * 1.5;
      stars += '<circle class="' + cls[i % 5] + '" cx="' + (rnd() * 1024).toFixed(0) + '" cy="' + (rnd() * 330).toFixed(0) + '" r="' + r.toFixed(1) + '" opacity="' + (0.45 + rnd() * 0.55).toFixed(2) + '"/>';
    }
    let s = '<svg viewBox="0 0 1024 768" preserveAspectRatio="none"><defs>' +
      '<linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="' + L.sky[0] + '"/><stop offset="0.3" stop-color="' + L.sky[1] + '"/><stop offset="0.47" stop-color="' + L.sky[2] + '"/></linearGradient>' +
      '<radialGradient id="glow"><stop offset="0" stop-color="#fff" stop-opacity="0.9"/><stop offset="0.35" stop-color="' + L.bright + '" stop-opacity="0.55"/><stop offset="1" stop-color="' + L.bright + '" stop-opacity="0"/></radialGradient>' +
      '<linearGradient id="mist" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="' + L.sky[2] + '" stop-opacity="0.35"/><stop offset="1" stop-color="' + L.sky[2] + '" stop-opacity="0"/></linearGradient></defs>' +
      '<rect width="1024" height="768" fill="url(#sky)"/><g fill="#fff">' + stars + '</g>';
    if (id === 'C') {
      let rays = '';
      for (let i = 0; i < 12; i++) rays += '<path d="M0 0 L' + (460 * Math.cos(i * Math.PI / 6 - 0.06)).toFixed(0) + ' ' + (460 * Math.sin(i * Math.PI / 6 - 0.06)).toFixed(0) + ' L' + (460 * Math.cos(i * Math.PI / 6 + 0.06)).toFixed(0) + ' ' + (460 * Math.sin(i * Math.PI / 6 + 0.06)).toFixed(0) + ' Z"/>';
      s += '<g transform="translate(800 338)"><g class="rays" fill="#ffd27a" opacity="0.16">' + rays + '</g></g>' +
        '<circle cx="800" cy="338" r="210" fill="url(#glow)"/><circle cx="800" cy="338" r="56" fill="#fff0b8"/>' +
        '<path fill="' + L.layers[0] + '" d="' + ridge(rnd, 356, 34, 120) + '"/><rect y="340" width="1024" height="140" fill="url(#mist)"/>' +
        '<path fill="' + L.layers[1] + '" d="' + ridge(rnd, 470, 44, 150) + '"/><path fill="' + L.layers[2] + '" d="' + ridge(rnd, 610, 50, 190) + '"/>';
    } else if (id === 'F') {
      let flies = '';
      for (let i = 0; i < 26; i++) flies += '<circle class="' + cls[i % 3] + '" cx="' + (rnd() * 1024).toFixed(0) + '" cy="' + (360 + rnd() * 380).toFixed(0) + '" r="' + (1.6 + rnd() * 1.8).toFixed(1) + '"/>';
      s += '<circle cx="846" cy="292" r="130" fill="url(#glow)" opacity="0.7"/><circle cx="846" cy="292" r="34" fill="#eafff6"/>' +
        '<path fill="' + L.layers[0] + '" d="' + pines(rnd, 372, 40, 92, 30) + '"/><rect y="350" width="1024" height="150" fill="url(#mist)"/>' +
        '<path fill="' + L.layers[1] + '" d="' + pines(rnd, 492, 60, 130, 44) + '"/><path fill="' + L.layers[2] + '" d="' + pines(rnd, 640, 80, 170, 64) + '"/>' +
        '<g class="drift" fill="#e8ff7a">' + flies + '</g>';
    } else if (id === 'G') {
      const far = ridge(rnd, 372, 120, 74, true);
      s += '<g fill="none" stroke-linecap="round" opacity="0.5"><path class="sway" stroke="#53ffc0" stroke-width="30" d="M-60 300 C200 190 380 330 620 240 S940 210 1090 280" style="filter:blur(14px)"/>' +
        '<path class="sway b" stroke="#7ad7ff" stroke-width="22" d="M-60 250 C240 300 420 200 700 280 S960 300 1090 230" style="filter:blur(12px)"/></g>' +
        '<path fill="' + L.layers[0] + '" d="' + far + '"/><path fill="#dff1ff" opacity="0.5" d="' + far + '" clip-path="inset(0 0 66% 0)"/>' +
        '<rect y="352" width="1024" height="150" fill="url(#mist)"/><path fill="' + L.layers[1] + '" d="' + ridge(rnd, 468, 92, 96, true) + '"/>' +
        '<rect y="520" width="1024" height="100" fill="#2f6fd0" opacity="0.5"/>' +
        '<g stroke="#bfe2ff" stroke-width="2" stroke-linecap="round" opacity="0.45"><path d="M120 548h90M420 562h140M700 544h110M260 590h120M610 598h90M860 580h80"/></g>' +
        '<path fill="' + L.layers[2] + '" d="' + ridge(rnd, 640, 34, 170) + '"/>';
    } else {
      s += '<circle cx="840" cy="286" r="140" fill="url(#glow)" opacity="0.6"/>' +
        '<path fill="#fdf3ff" d="M866 250a44 44 0 1 0 14 74a36 36 0 1 1 -14 -74z"/>' +
        '<path fill="' + L.layers[0] + '" d="' + ridge(rnd, 378, 132, 68, true) + '"/><rect y="352" width="1024" height="150" fill="url(#mist)"/>' +
        '<path fill="' + L.layers[1] + '" d="' + ridge(rnd, 480, 96, 104, true) + '"/>' +
        '<path fill="' + L.layers[1] + '" d="M196 420v-70h10v-14h8v14h12v-40h10v-18l9-14 9 14v18h10v40h12v-14h8v14h10v70z"/>' +
        '<g fill="#ffd98a"><rect class="tw" x="238" y="322" width="5" height="9"/><rect class="tw b" x="250" y="344" width="5" height="9"/><rect class="tw c" x="222" y="376" width="5" height="9"/></g>' +
        '<path fill="' + L.layers[2] + '" d="' + ridge(rnd, 628, 60, 150, true) + '"/>';
    }
    return s + '</svg>';
  }

  let sceneId = null;
  function setWorldColors(world) {
    const L = LANDS[world.id];
    stage.style.setProperty('--world', world.color);
    stage.style.setProperty('--world-tint', world.tint);
    stage.style.setProperty('--world-bright', L.bright);
    if (sceneId !== world.id) { sceneId = world.id; $('#scene').innerHTML = sceneMarkup(world.id); }
  }

  /* ---------- Effects: sparks, rings and confetti on a canvas over the stage ---------- */
  const fx = { ctx: null, parts: [], dirty: false };
  const CONFETTI = ['#ffc93c', '#ffffff', '#ff6f91', '#5ee6a8', '#6db6ff'];
  function fxColor() { return LANDS[C.WORLDS[worldIndex].id].bright; }
  function fxBurst(x, y, color, count, power) {
    if (calm) return;
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2, v = power * (0.35 + Math.random() * 0.65);
      fx.parts.push({ kind: 0, x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - power * 0.25, life: 0, max: 0.45 + Math.random() * 0.35, size: 2.5 + Math.random() * 3.5, color: i % 3 ? color : '#fff' });
    }
    fx.parts.push({ kind: 2, x, y, life: 0, max: 0.4, size: power * 0.22, color });
  }
  function fxConfetti(count) {
    if (calm) return;
    for (let i = 0; i < count; i++) {
      fx.parts.push({ kind: 1, x: Math.random() * 1024, y: -20 - Math.random() * 260, vx: (Math.random() - 0.5) * 120, vy: 170 + Math.random() * 260, life: 0, max: 4.2,
        size: 7 + Math.random() * 7, rot: Math.random() * 6.3, spin: (Math.random() - 0.5) * 12, color: CONFETTI[i % CONFETTI.length] });
    }
  }
  function fxFrame(dt) {
    if (!fx.parts.length && !fx.dirty) return;
    const g = fx.ctx || (fx.ctx = $('#fx').getContext('2d'));
    g.setTransform(2, 0, 0, 2, 0, 0);
    g.clearRect(0, 0, 1024, 768);
    fx.dirty = fx.parts.length > 0;
    fx.parts = fx.parts.filter(p => {
      p.life += dt;
      if (p.life >= p.max || p.y > 800) return false;
      const k = 1 - p.life / p.max;
      if (p.kind === 2) {
        g.globalAlpha = k; g.strokeStyle = p.color; g.lineWidth = 5 * k + 1;
        g.beginPath(); g.arc(p.x, p.y, p.size * (0.4 + (1 - k) * 1.6), 0, 6.3); g.stroke();
        return true;
      }
      p.x += p.vx * dt; p.y += p.vy * dt;
      if (p.kind === 0) {
        p.vy += 520 * dt; p.vx *= 0.985;
        g.globalAlpha = k; g.fillStyle = p.color;
        g.beginPath(); g.arc(p.x, p.y, p.size * (0.4 + k * 0.6), 0, 6.3); g.fill();
      } else {
        p.rot += p.spin * dt; p.vx += Math.sin(p.life * 5 + p.rot) * 6;
        g.globalAlpha = Math.min(1, k * 4); g.fillStyle = p.color;
        g.save(); g.translate(p.x, p.y); g.rotate(p.rot); g.scale(1, Math.cos(p.life * 7 + p.rot));
        g.fillRect(-p.size / 2, -p.size / 3, p.size, p.size / 1.5); g.restore();
      }
      return true;
    });
    g.globalAlpha = 1;
  }
  /* Where an element sits on the 1024 x 768 stage, whatever the screen size. */
  function stagePoint(el) {
    const s = stage.getBoundingClientRect(), r = el.getBoundingClientRect(), k = s.width / 1024 || 1;
    return { x: (r.left + r.width / 2 - s.left) / k, y: (r.top + r.height / 2 - s.top) / k };
  }
  function again(el, cls) { el.classList.remove(cls); void el.getBoundingClientRect(); el.classList.add(cls); }

  /* A right note: sparks where it sits on the staff and a flash on the line. */
  function hitFx(index) {
    const el = $('#staff .n[data-i="' + index + '"]');
    if (el && !calm) { const p = stagePoint(el); fxBurst(p.x, p.y, fxColor(), 14, 230); }
    again($('.staff-card'), 'hit');
  }
  function showCombo(n) {
    const el = $('#combo');
    if (n < 3) { el.hidden = true; return; }
    el.hidden = false;
    $('b', el).textContent = n;
    el.className = 'combo' + (n >= 20 ? ' blaze' : n >= 10 ? ' hot' : '');
    again(el, 'pop');
  }

  /* Keep the iPad awake while playing from a MIDI keyboard (no screen touches). */
  let wake = null;
  function wakeLock(on) {
    try {
      if (on && !wake && navigator.wakeLock) navigator.wakeLock.request('screen').then(w => { wake = w; w.addEventListener('release', () => { wake = null; }); }).catch(() => {});
      if (!on && wake) { wake.release().catch(() => {}); wake = null; }
    } catch (e) { /* optional */ }
  }

  /* ---------- Toast ---------- */
  let toastTimer = 0;
  function toast(text, low) {
    const t = $('#toast');
    t.textContent = text;
    t.classList.toggle('low', !!low);
    t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { t.hidden = true; }, 2600);
  }

  /* ---------- Modal ---------- */
  let modalDismissable = true;
  function openModal(html, opts) {
    const m = $('#modal');
    m.className = 'modal' + (opts && opts.wide ? ' wide' : '');
    m.innerHTML = html;
    m.scrollTop = 0;
    modalDismissable = !(opts && opts.sticky);
    $('#overlay').hidden = false;
  }
  function closeModal() { $('#overlay').hidden = true; $('#modal').innerHTML = ''; }
  const modalOpen = () => !$('#overlay').hidden;

  /* ================= Map ================= */
  function renderMap() {
    const world = C.WORLDS[worldIndex];
    setWorldColors(world);
    renderTop();
    renderWorlds();
    renderTrail();
  }

  function renderTop() {
    const st = Store.state, r = Store.rank();
    $('#rank').innerHTML =
      '<div class="rank-num" title="Rank">' + r.number + '</div><div class="rank-body"><div class="rank-title">' + esc(r.title) + '</div>' +
      '<div class="xpbar"><i style="width:' + Math.round(r.progress * 100) + '%"></i></div>' +
      '<small>' + (r.next ? st.xp + ' / ' + r.next + ' XP' : st.xp + ' XP · top rank') + '</small></div>';
    const playedToday = st.streak.last === Store.today();
    const goalMet = st.daily.done >= Store.DAILY_GOAL;
    $('#stats').innerHTML =
      '<div class="stat' + (playedToday ? ' lit' : '') + '"><b>' + st.streak.count + '</b><small>day streak</small></div>' +
      '<div class="stat' + (goalMet ? ' met' : '') + '"><b>' + Math.min(st.daily.done, Store.DAILY_GOAL) + '/' + Store.DAILY_GOAL + '</b><small>today</small></div>' +
      '<div class="stat"><b>' + Store.totalStars() + '</b><small>stars</small></div>';
  }

  function renderWorlds() {
    $('#worlds').innerHTML = C.WORLDS.map((w, wi) => {
      const open = Store.isWorldOpen(wi);
      const crowns = Store.worldCrowns(w);
      let tally;
      if (open) tally = '<span class="star">★</span> ' + Store.worldStars(w) + '/' + (w.levels.length * 3) + (crowns ? ' &nbsp;·&nbsp; ' + crowns + (crowns === 1 ? ' crown' : ' crowns') : '');
      else { const prev = C.WORLDS[wi - 1]; tally = 'Opens after “' + esc(prev.levels[prev.levels.length - 1].title) + '”'; }
      return '<button class="world-tab' + (wi === worldIndex ? ' selected' : '') + (open ? '' : ' locked') + '" data-wi="' + wi + '" style="--world:' + w.color + ';--world-tint:' + w.tint + ';--world-bright:' + LANDS[w.id].bright + '">' +
        PA.Staff.keySignature(w, 7.2) +
        '<div><h3>' + esc(w.name) + '</h3><div class="land">' + esc(w.land) + '</div><div class="tally">' + tally + '</div></div></button>';
    }).join('');
  }

  function nodePoints(count) {
    const perRow = Math.ceil(count / 2), gap = 800 / (perRow - 1);
    const pts = [];
    for (let i = 0; i < count; i++) {
      pts.push(i < perRow ? { x: 112 + i * gap, y: 180 } : { x: 912 - (i - perRow) * gap, y: 412 });
    }
    return pts;
  }

  function renderTrail() {
    const world = C.WORLDS[worldIndex];
    const pts = nodePoints(world.levels.length);
    const perRow = Math.ceil(world.levels.length / 2);
    const a = pts[0], b = pts[perRow - 1], c = pts[perRow], d = pts[pts.length - 1];
    const path = 'M' + a.x + ' ' + a.y + ' L' + b.x + ' ' + b.y + ' C' + (b.x + 130) + ' ' + b.y + ' ' + (c.x + 130) + ' ' + c.y + ' ' + c.x + ' ' + c.y + ' L' + d.x + ' ' + d.y;
    const front = Store.frontier(worldIndex);
    // The stretch of road already travelled glows gold.
    const reach = Store.isWorldOpen(worldIndex) ? (front < 0 || front == null ? pts.length - 1 : front) : -1;
    const p = pts[Math.max(0, reach)];
    const lit = reach < 1 ? '' : reach < perRow ? 'M' + a.x + ' ' + a.y + ' L' + p.x + ' ' + p.y
      : 'M' + a.x + ' ' + a.y + ' L' + b.x + ' ' + b.y + ' C' + (b.x + 130) + ' ' + b.y + ' ' + (c.x + 130) + ' ' + c.y + ' ' + c.x + ' ' + c.y + ' L' + p.x + ' ' + p.y;
    const nodes = world.levels.map((level, li) => {
      const open = Store.isLevelOpen(worldIndex, li), r = Store.rec(level.id);
      const cls = !open ? 'locked' : r.stars ? 'done' : '';
      const stars = [1, 2, 3].map(n => '<span' + (r.stars >= n ? ' class="got"' : '') + '>★</span>').join('');
      return '<button class="node ' + cls + (li === front ? ' next' : '') + (level.kind === 'quest' ? ' boss' : '') + '" data-li="' + li + '" style="left:' + pts[li].x + 'px;top:' + pts[li].y + 'px;animation-delay:' + (li * 45) + 'ms" aria-label="' + esc(level.title) + (open ? '' : ' (locked)') + '">' +
        '<span class="node-kind">' + KIND[level.kind] + '</span>' +
        '<span class="node-disc">' + (open ? li + 1 : LOCK) + (r.crown ? '<span class="crown c' + r.crown + '">' + CROWN + '</span>' : '') + '</span>' +
        '<span class="node-title">' + esc(level.title) + '</span>' +
        '<span class="node-score"><span class="node-stars">' + stars + '</span>' + (r.grade ? '<span class="node-grade">' + r.grade + '%</span>' : '') + '</span></button>';
    }).join('');
    $('#trail').innerHTML =
      '<div class="trail-head"><h2>' + esc(world.land) + '</h2><p>' + esc(world.name) + '. ' + esc(world.blurb) + '</p></div>' +
      '<svg class="trail-path" viewBox="0 0 1024 560" aria-hidden="true"><path class="road" d="' + path + '"/><path class="dash" d="' + path + '"/>' + (lit ? '<path class="lit" d="' + lit + '"/>' : '') + '</svg>' + nodes;
  }

  function onWorldTab(wi) {
    worldIndex = wi;
    Store.state.lastWorld = wi;
    Store.save();
    renderMap();
  }

  function onNode(li, el) {
    Audio.unlock();
    if (Store.isLevelOpen(worldIndex, li)) { openLevel(worldIndex, li); return; }
    el.classList.remove('shake'); void el.offsetWidth; el.classList.add('shake');
    if (!Store.isWorldOpen(worldIndex)) {
      const prev = C.WORLDS[worldIndex - 1];
      toast('Finish “' + prev.levels[prev.levels.length - 1].title + '” in ' + prev.name + ' to open this key.', true);
    } else {
      toast('Finish “' + C.WORLDS[worldIndex].levels[li - 1].title + '” first.', true);
    }
  }

  /* ================= Play ================= */
  const play = { wi: 0, li: 0, world: null, level: null, staff: null, mode: 'practice', tempo: 1, session: null, beat: null, listen: null, started: false };

  function pitchName(midi, world) {
    const flats = world.accidentals.some(a => a.indexOf('b') > 0);
    return (flats ? PITCH_FLAT : PITCH_SHARP)[midi % 12];
  }

  function coach(text, tone) {
    const el = $('#coach');
    el.textContent = text;
    el.className = 'coach' + (tone ? ' ' + tone : '');
  }

  function openLevel(wi, li) {
    play.wi = wi; play.li = li;
    play.world = C.WORLDS[wi];
    play.level = play.world.levels[li];
    worldIndex = wi;
    Store.state.lastWorld = wi;
    setWorldColors(play.world);
    $('#play-chip').textContent = KIND[play.level.kind] + ' ' + (li + 1);
    $('#play-title').textContent = play.level.title;
    $('#play-credit').textContent = (play.level.credit ? play.level.credit + ' · ' : '') + play.level.skill;
    play.tempo = Math.min(3, Store.rec(play.level.id).crown + 1);   // the next crown to go for
    buildStaff();
    show('play');
    startPractice();
  }

  function buildStaff() {
    const s = Store.settings;
    const fingers = !s.fingers ? 'none' : play.level.fingers === 'all' ? 'all' : 'marked';
    play.staff = new PA.Staff($('#staff'), play.world, play.level, { fingers, names: s.noteNames });
    playKeys.setLabels(play.world, s.keyLabels);
  }

  function stopModes() {
    Audio.allOff();
    playKeys.allUp();
    playKeys.hint(null);
    $('#countin').hidden = true;
    showCombo(0);
    play.beat = null;
    play.listen = null;
    $('#btn-listen span').textContent = 'Listen first';
  }

  /* Light up the button for the mode in use and show each tempo's best grade. */
  function refreshModeBar() {
    const r = Store.rec(play.level.id);
    $('#btn-listen').classList.toggle('on', play.mode === 'listen');
    $('#btn-note').classList.toggle('on', play.mode === 'practice');
    $('#btn-time').classList.toggle('on', play.mode === 'beat');
    $$('#tempo-group .btn').forEach(b => {
      const t = +b.getAttribute('data-tempo');
      const best = r.grades ? r.grades[t] : null;
      b.classList.toggle('on', play.tempo === t);
      b.classList.toggle('won', r.crown >= t);
      b.setAttribute('aria-pressed', play.tempo === t);
      $('small', b).textContent = best != null ? 'best ' + best + '%' : TEMPO[t].bpm + ' bpm';
    });
  }

  function updateMeters() {
    const s = play.session;
    $('#meter-count').textContent = s.at + ' / ' + s.total + ' notes';
    $('#meter-streak').textContent = '';
    showCombo(s.combo);
    $('#meter-bar').style.width = (s.total ? s.at / s.total * 100 : 0) + '%';
  }

  function showHandPosition() {
    const s = Store.settings;
    playKeys.setFingers(s.fingers && play.level.kind !== 'scale' ? C.handPosition(play.level, play.world) : null);
  }

  /* ----- Note By Note: the music waits for each right note. Nothing is recorded. ----- */
  function startPractice(message) {
    stopModes();
    play.mode = 'practice';
    play.started = false;
    play.session = new PA.PracticeSession(play.staff.parsed, { anyOctave: Store.settings.anyOctave });
    play.staff.clearMarks();
    play.staff.jump(play.session.current().x);
    showHandPosition();
    if (Store.settings.hints === 'always') playKeys.hint(play.session.current().midi);
    coach(message || play.level.tip);
    updateMeters();
    refreshModeBar();
  }

  function practicePress(midi) {
    const s = play.session;
    const res = s.press(midi);
    if (res.type === 'ignored') return;
    if (res.type === 'slip') {
      playKeys.down(midi, 'bad');
      const want = res.note.label;
      coach('That was ' + pitchName(midi, play.world) + '. Look ' + (res.direction === 'high' ? 'lower' : 'higher') + ' for ' + want + '.', 'oops');
      if (Store.settings.hints !== 'never') playKeys.hint(res.note.midi);
      updateMeters();
      return;
    }
    playKeys.down(midi, 'ok');
    play.staff.mark(res.note.index, res.clean ? 'done' : 'slip');
    hitFx(res.note.index);
    if (!play.started) {
      play.started = true;
      if (play.level.fingers !== 'all') playKeys.setFingers(null);
    }
    updateMeters();
    if (res.finished) { playKeys.hint(null); finishPractice(); return; }
    play.staff.scrollTo(res.next.x);
    playKeys.hint(Store.settings.hints === 'always' ? res.next.midi : null);
    if (!res.clean) coach('That’s the one. Keep going.', 'good');
    else if (NUMBER_WORDS[s.combo]) coach(NUMBER_WORDS[s.combo] + ' right notes in a row.', 'good');
    else if (s.at === 1) coach('Good start. Take your time: the music waits for you.', 'good');
  }

  function finishPractice() {
    const s = play.session;
    coach('You reached the end. Play in Time when you are ready to be graded.', 'good');
    Audio.fanfare(1);
    setTimeout(() => { if (screen === 'play' && play.session === s && play.mode === 'practice') showPracticeResult(s); }, 650);
  }

  /* ----- Listen: the game plays the exercise while the keys light up ----- */
  function startListen() {
    stopModes();
    play.mode = 'listen';
    const beatLen = 60 / 72;
    play.listen = { t0: now() + 0.6, beatLen, next: 0, sounding: [] };
    play.staff.clearMarks();
    playKeys.setFingers(null);
    $('#btn-listen span').textContent = 'Stop';
    coach('Listen and watch which keys go down. Then it is your turn.');
    refreshModeBar();
  }

  function frameListen() {
    const L = play.listen, notes = play.staff.parsed.notes;
    const beat = (now() - L.t0) / L.beatLen;
    play.staff.jump(play.staff.xAtBeat(beat));
    L.sounding = L.sounding.filter(v => {
      if (beat < v.off) return true;
      Audio.noteOff(v.midi); playKeys.up(v.midi);
      return false;
    });
    while (L.next < notes.length && notes[L.next].start <= beat) {
      const n = notes[L.next++];
      Audio.noteOn(n.midi, 0.75);
      playKeys.down(n.midi, 'demo');
      play.staff.mark(n.index, 'done');
      L.sounding.push({ midi: n.midi, off: n.start + n.dur * 0.88 });
    }
    if (beat >= play.staff.parsed.totalBeats + 0.4) startPractice('Your turn. Go Note By Note at your own pace, or Play in Time for a grade.');
  }

  /* ----- Play in Time: the metronome sets the pace. This is the run that is recorded. ----- */
  function startBeat(tempo) {
    stopModes();
    play.mode = 'beat';
    play.tempo = tempo;
    const parsed = play.staff.parsed;
    const session = new PA.BeatSession(parsed, TEMPO[tempo].bpm, { anyOctave: Store.settings.anyOctave });
    const countIn = parsed.beatsPerBar;
    play.beat = { session, tempo, countIn, t0: now() + 0.4 + countIn * session.beatLen, nextClick: -countIn, done: false };
    play.staff.clearMarks();
    playKeys.setFingers(null);
    refreshModeBar();
    coach(TEMPO[tempo].name + ' tempo, ' + TEMPO[tempo].bpm + ' beats a minute. Hear the count-in, then play each note as it reaches the line.');
    $('#meter-count').textContent = '0 / ' + session.total + ' on the beat';
    $('#meter-streak').textContent = '';
    $('#meter-bar').style.width = '0%';
  }

  function frameBeat() {
    const B = play.beat, S = B.session, parsed = play.staff.parsed;
    const t = now() - B.t0, beat = t / S.beatLen;
    // Schedule metronome clicks a little ahead so they land exactly on the beat.
    while (B.nextClick < S.endBeat - 0.001 && B.nextClick * S.beatLen - t < 0.12) {
      const inCount = B.nextClick < 0;
      if (inCount || Store.settings.click) {
        const bar = ((B.nextClick % parsed.beatsPerBar) + parsed.beatsPerBar) % parsed.beatsPerBar;
        Audio.click(bar === 0, Audio.now() + Math.max(0, B.nextClick * S.beatLen - t));
      }
      B.nextClick++;
    }
    const ci = $('#countin');
    if (beat < 0) {
      const count = Math.min(B.countIn, Math.max(1, Math.floor(beat + B.countIn) + 1));
      ci.hidden = false;
      if (B.shown !== count) { B.shown = count; ci.textContent = count; again(ci, 'pop'); }
    } else ci.hidden = true;
    play.staff.jump(play.staff.xAtBeat(beat));
    const missed = S.sweep(t);
    missed.forEach(n => play.staff.mark(n.index, 'miss'));
    if (missed.length) showCombo(0);
    if (!B.done && beat >= S.endBeat + 0.5) { B.done = true; finishBeat(); }
  }

  function beatPress(midi) {
    const B = play.beat;
    if (!B || B.done) return;
    const res = B.session.press(midi, now() - B.t0);
    if (res.type === 'extra') { playKeys.down(midi, 'bad'); showCombo(0); return; }
    playKeys.down(midi, 'ok');
    play.staff.mark(res.note.index, 'done');
    hitFx(res.note.index);
    showCombo(B.session.combo);
    $('#meter-count').textContent = B.session.hits + ' / ' + B.session.total + ' on the beat';
    $('#meter-bar').style.width = (B.session.hits / B.session.total * 100) + '%';
  }

  function finishBeat() {
    const B = play.beat, S = B.session;
    const res = Store.commitTimed(play.wi, play.li, { notes: S.total, hits: S.hits, extras: S.extras, bestCombo: S.bestCombo, tempo: B.tempo });
    if (res.stars) Audio.fanfare(res.stars);
    refreshModeBar();
    setTimeout(() => { if (screen === 'play' && play.beat === B) showBeatResult(res, S, B.tempo); }, 500);
  }

  /* ----- Results ----- */
  function rewardMarkup(res) {
    let s = '';
    if (res.parts.length) {
      s += '<div class="xp-list">' + res.parts.map(p => '<div><span>' + esc(p.label) + '</span><span>+' + p.xp + ' XP</span></div>').join('') +
        '<div class="total"><span>Total</span><span>+' + res.xp + ' XP</span></div></div>';
    }
    const news = [];
    if (res.rankUp) news.push(['⬆️', 'Rank ' + res.rankUp.number + ': ' + res.rankUp.title]);
    if (res.opened) news.push(['🔓', res.opened.type === 'world' ? res.opened.name + ' is now open!' : 'New exercise open: ' + res.opened.name]);
    if (res.goalHit) news.push(['🎯', 'Daily goal reached: ' + Store.DAILY_GOAL + ' exercises today']);
    res.badges.forEach(b => news.push([b.icon, 'Badge earned: ' + b.name]));
    if (news.length) s += '<div class="news">' + news.map(n => '<div><span>' + n[0] + '</span>' + esc(n[1]) + '</div>').join('') + '</div>';
    return s;
  }

  function nextOpen() {
    const w = C.WORLDS[play.wi];
    if (play.li + 1 < w.levels.length) return Store.isLevelOpen(play.wi, play.li + 1) ? { wi: play.wi, li: play.li + 1 } : null;
    if (play.wi + 1 < C.WORLDS.length && Store.isWorldOpen(play.wi + 1)) return { wi: play.wi + 1, li: 0 };
    return null;
  }

  /* Note By Note ends with a short summary only: it is practice, not a score. */
  function showPracticeResult(s) {
    const clean = s.total - s.slips;
    openModal(
      '<div class="result' + (s.slips === 0 ? ' win' : '') + '"><h2>' + (s.slips === 0 ? 'Every note right!' : 'You reached the end!') + '</h2>' +
      '<p class="sub">' + clean + ' of ' + s.total + ' notes right the first time</p>' +
      '<p class="note-line">Note By Note is for learning the notes, so nothing is recorded.<br>Play in Time to earn your grade, stars and crowns.</p></div>' +
      '<div class="modal-actions"><button class="btn" data-act="map">Map</button><button class="btn" data-act="again">Note By Note again</button>' +
      '<button class="btn primary" data-act="beat" data-tempo="' + play.tempo + '">Play in Time</button></div>',
      { sticky: true });
    if (s.slips === 0) fxConfetti(50);
  }

  /* Stars land one by one, each with a burst; the grade counts up. */
  function celebrate(res) {
    if (calm) return;
    const m = $('#modal');
    $$('.big-stars svg.got', m).forEach((el, i) => setTimeout(() => {
      if (!el.isConnected) return;
      const p = stagePoint(el);
      fxBurst(p.x, p.y, '#ffc93c', 22, 300);
      Audio.sparkle(i);
    }, 420 + i * 300));
    if (res.won) setTimeout(() => { const el = $('.big-crown.won', m); if (el) { const p = stagePoint(el); fxBurst(p.x, p.y, '#ffc93c', 30, 340); } }, 1300);
    if (res.stars) fxConfetti(res.stars === 3 || res.newCrown ? 170 : res.stars === 2 ? 90 : 40);
    const b = $('.grade b', m), t0 = now();
    (function tick() {
      if (!b.isConnected) return;
      const k = Math.min(1, (now() - t0) / 0.9);
      b.textContent = Math.round(res.grade * (1 - Math.pow(1 - k, 3))) + '%';
      if (k < 1) requestAnimationFrame(tick);
    })();
  }

  function showBeatResult(res, S, tempo) {
    const T = TEMPO[tempo];
    const title = res.newCrown ? T.crown + ' crown!' : res.stars === 3 ? 'Brilliant!' : res.stars === 2 ? 'Right on the beat!' : res.stars === 1 ? 'Well played!' : 'Nearly there';
    const tip = res.stars === 0 ? 'The first star needs 60%. ' + (tempo > 1 ? 'Try a slower tempo, or go Note By Note once more.' : 'Go Note By Note once more, then try again.')
      : res.stars === 1 ? 'Two stars and the ' + T.crown.toLowerCase() + ' crown need 80%.'
      : res.stars === 2 ? 'Three stars need 95%.'
      : tempo < 3 ? 'Ready for the ' + TEMPO[tempo + 1].name.toLowerCase() + ' tempo?' : 'Top marks at the fastest tempo. Superb.';
    const next = nextOpen();
    openModal(
      '<div class="result' + (res.stars ? ' win' : '') + '"><h2>' + title + '</h2><p class="sub">' + S.hits + ' of ' + S.total + ' notes on the beat at ' + T.bpm + ' beats a minute' +
      (S.extras ? ', ' + S.extras + (S.extras === 1 ? ' stray note' : ' stray notes') : '') + '</p>' +
      '<div class="big-stars compact">' + [1, 2, 3].map(n => STAR.replace('<svg', '<svg' + (res.stars >= n ? ' class="got"' : ''))).join('') + '</div>' +
      '<div class="grade-row"><div class="big-crown' + (res.won ? ' won c' + tempo : '') + '">' + CROWN + '</div>' +
      '<div class="grade"><b>' + res.grade + '%</b><small>' + (res.newBest ? 'New best grade' : res.bestGrade > res.grade ? 'Your best: ' + res.bestGrade + '%' : 'Grade') + '</small></div></div>' +
      '<p class="note-line">' + tip + '</p>' + rewardMarkup(res) + '</div>' +
      '<div class="modal-actions"><button class="btn" data-act="beat" data-tempo="' + tempo + '">Try again</button>' +
      (res.won && tempo < 3 ? '<button class="btn" data-act="beat" data-tempo="' + (tempo + 1) + '">' + TEMPO[tempo + 1].name + ' tempo</button>' : '<button class="btn" data-act="again">Note By Note</button>') +
      (next ? '<button class="btn" data-act="map">Map</button><button class="btn primary" data-act="next">Next exercise</button>'
        : '<button class="btn primary" data-act="map">Back to the map</button>') + '</div>',
      { sticky: true });
    celebrate(res);
  }

  function backToMap() {
    stopModes();
    closeModal();
    show('map');
    renderMap();
  }

  /* ================= Free play ================= */
  function openFree() {
    Audio.unlock();
    freeKeys.setLabels(null, Store.settings.keyLabels);
    PA.Staff.single($('#free-staff'), null, 15);
    $('#free-note').innerHTML = '&nbsp;';
    show('free');
  }
  function freePress(midi) {
    freeKeys.down(midi, '');
    const black = PA.isBlack(midi);
    $('#free-note').textContent = black ? PITCH_SHARP[midi % 12] + ' / ' + PITCH_FLAT[midi % 12] : PITCH_SHARP[midi % 12];
    $('#free-text').textContent = midi === 60 ? 'Middle C: home base for the right hand.'
      : black ? 'A black key has two names: a sharp of the key below and a flat of the key above.'
      : 'Octave ' + (Math.floor(midi / 12) - 1) + '. ' + (midi > 60 ? 'Above' : 'Below') + ' Middle C.';
    PA.Staff.single($('#free-staff'), midi >= 55 && midi <= 84 ? midi : null, 15);
  }

  /* ================= Badges ================= */
  function openBadges() {
    const earned = Store.state.badges;
    const count = Object.keys(earned).length;
    openModal(
      '<div class="modal-head"><h2>Badges <span style="font-size:18px;color:var(--ink-soft)">' + count + ' of ' + Store.BADGES.length + '</span></h2><button class="btn" data-act="close">Close</button></div>' +
      '<div class="badge-grid">' + Store.BADGES.map(b =>
        '<div class="badge ' + (earned[b.id] ? 'earned' : 'locked') + '"><div class="ico">' + b.icon + '</div><div><b>' + esc(b.name) + '</b><small>' + esc(b.how) + '</small></div></div>').join('') + '</div>',
      { wide: true });
  }

  /* ================= Settings ================= */
  function openSettings() {
    const s = Store.settings;
    const sw = (key, title, note) => '<div class="set-row"><div><b>' + title + '</b><small>' + note + '</small></div><button class="switch" role="switch" aria-checked="' + !!s[key] + '" data-set="' + key + '" aria-label="' + title + '"></button></div>';
    openModal(
      '<div class="modal-head"><h2>Settings</h2><button class="btn" data-act="close">Done</button></div>' +
      '<div class="set-row"><div><b>Volume</b></div><input type="range" id="set-volume" min="0" max="100" value="' + Math.round(s.volume * 100) + '" aria-label="Volume"></div>' +
      '<div class="set-section">Help while playing</div>' +
      sw('keyLabels', 'Letter names on the keys', 'Shows C D E F G A B on the keyboard.') +
      sw('fingers', 'Finger numbers', '1 is the thumb, 5 is the little finger.') +
      sw('noteNames', 'Letter names under the notes', 'A reading aid. Try switching it off once a key feels familiar.') +
      '<div class="set-row"><div><b>Show me the key</b><small>A dot marks the key to play.</small></div><div class="seg" data-seg="hints">' +
      [['always', 'Always'], ['mistake', 'After a slip'], ['never', 'Never']].map(o => '<button data-val="' + o[0] + '"' + (s.hints === o[0] ? ' class="on"' : '') + '>' + o[1] + '</button>').join('') + '</div></div>' +
      sw('click', 'Metronome in Play in Time', 'The count-in always clicks.') +
      '<div class="set-section">MIDI keyboard</div>' +
      '<div class="set-row"><div><b id="set-midi">' + esc(Midi.label()) + '</b><small>' + midiHelp() + '</small></div></div>' +
      sw('anyOctave', 'Accept any octave', 'Useful for small MIDI keyboards: a C counts wherever you play it.') +
      sw('midiSound', 'Play sound for MIDI keys', 'Switch off if your keyboard makes its own sound.') +
      '<div class="set-section">Progress</div>' +
      '<div class="set-row"><div><b>Start again from the beginning</b><small>Erases stars, crowns, XP, streak and badges on this device.</small></div><button class="btn danger" id="set-reset">Reset progress</button></div>');
  }

  function midiHelp() {
    if (Midi.status === 'connected') return 'Connected. Just play: the game listens to every MIDI input.';
    if (Midi.status === 'waiting') return 'Plug in a USB or Bluetooth MIDI keyboard and it connects by itself.';
    if (Midi.status === 'blocked') return 'Allow MIDI for this page in your browser, then reload.';
    return 'This browser has no MIDI support (Safari on iPad and Mac does not). Touch works everywhere; MIDI works in Chrome, Edge and Firefox on a computer or Android.';
  }

  let displayChanged = false;
  function onSetting(key, value) {
    Store.settings[key] = value;
    Store.save();
    if (key === 'volume') Audio.setVolume(value);
    if (['keyLabels', 'fingers', 'noteNames', 'hints', 'anyOctave'].indexOf(key) >= 0) displayChanged = true;
  }
  function settingsClosed() {
    if (!displayChanged) return;
    displayChanged = false;
    if (screen === 'play') { buildStaff(); startPractice(); }
    if (screen === 'free') freeKeys.setLabels(null, Store.settings.keyLabels);
  }

  function refreshMidiChips() {
    $$('[data-midi-chip]').forEach(chip => {
      chip.classList.toggle('live', Midi.status === 'connected');
      $('span', chip).textContent = Midi.status === 'connected' ? Midi.devices[0] : Midi.status === 'waiting' ? 'No MIDI keyboard' : 'Touch keyboard';
    });
    const line = $('#set-midi');
    if (line) line.textContent = Midi.label();
  }

  /* ================= Notes coming in ================= */
  Input.onNoteOn = function (midi, velocity, source) {
    Audio.unlock();
    if (source !== 'midi' || Store.settings.midiSound) Audio.noteOn(midi, velocity);
    if (modalOpen()) return;
    if (screen === 'free') { freePress(midi); return; }
    if (screen !== 'play') return;
    if (play.mode === 'practice') practicePress(midi);
    else if (play.mode === 'beat') beatPress(midi);
    else playKeys.down(midi, '');
  };
  Input.onNoteOff = function (midi) {
    Audio.noteOff(midi);
    if (screen === 'free') freeKeys.up(midi);
    else if (screen === 'play') {
      // Leave keys the demo is holding down alone.
      if (play.mode === 'listen' && play.listen && play.listen.sounding.some(v => v.midi === midi)) return;
      playKeys.up(midi);
    }
  };

  /* ================= Main loop ================= */
  let last = now();
  function frame() {
    const t = now(), dt = Math.min(0.1, t - last);
    last = t;
    if (screen === 'play' && play.staff) {
      if (play.mode === 'listen' && play.listen) frameListen();
      else if (play.mode === 'beat' && play.beat) frameBeat();
      else play.staff.update(dt);
    }
    fxFrame(dt);
    requestAnimationFrame(frame);
  }

  /* ================= Wiring ================= */
  function init() {
    Store.load();
    Audio.setVolume(Store.settings.volume);
    worldIndex = Math.min(C.WORLDS.length - 1, Store.state.lastWorld || 0);
    playKeys = new PA.Keyboard($('#play-keys'), C.RANGE.low, C.RANGE.high);
    freeKeys = new PA.Keyboard($('#free-keys'), C.RANGE.low, C.RANGE.high);

    $('#worlds').addEventListener('click', e => { const b = e.target.closest('.world-tab'); if (b) onWorldTab(+b.getAttribute('data-wi')); });
    $('#trail').addEventListener('click', e => { const b = e.target.closest('.node'); if (b) onNode(+b.getAttribute('data-li'), b); });
    $('#open-badges').addEventListener('click', openBadges);
    $('#open-settings').addEventListener('click', openSettings);
    $('#play-settings').addEventListener('click', () => { if (play.mode !== 'practice') startPractice(); openSettings(); });
    $('#open-free').addEventListener('click', openFree);
    $('#play-back').addEventListener('click', backToMap);
    $('#free-back').addEventListener('click', () => { Audio.allOff(); show('map'); renderMap(); });
    $('#btn-listen').addEventListener('click', () => { Audio.unlock(); if (play.mode === 'listen') startPractice(); else startListen(); });
    $('#btn-note').addEventListener('click', () => { Audio.unlock(); startPractice(); });
    $('#btn-time').addEventListener('click', () => { Audio.unlock(); startBeat(play.tempo); });
    $('#tempo-group').addEventListener('click', e => {
      const b = e.target.closest('[data-tempo]');
      if (!b) return;
      Audio.unlock();
      play.tempo = +b.getAttribute('data-tempo');
      if (play.mode === 'beat') startBeat(play.tempo); else refreshModeBar();
    });

    $('#overlay').addEventListener('click', e => {
      if (e.target.id === 'overlay') { if (modalDismissable) { closeModal(); settingsClosed(); } return; }
      const sw = e.target.closest('[data-set]');
      if (sw) { const on = sw.getAttribute('aria-checked') !== 'true'; sw.setAttribute('aria-checked', on); onSetting(sw.getAttribute('data-set'), on); return; }
      const segBtn = e.target.closest('[data-seg] button');
      if (segBtn) {
        $$('button', segBtn.parentNode).forEach(b => b.classList.toggle('on', b === segBtn));
        onSetting(segBtn.parentNode.getAttribute('data-seg'), segBtn.getAttribute('data-val'));
        return;
      }
      if (e.target.id === 'set-reset') {
        const b = e.target;
        if (!b.classList.contains('armed')) { b.classList.add('armed'); b.textContent = 'Tap again to erase'; setTimeout(() => { if (b.isConnected) { b.classList.remove('armed'); b.textContent = 'Reset progress'; } }, 4000); return; }
        Store.reset(); Audio.setVolume(Store.settings.volume); worldIndex = 0; displayChanged = false;
        closeModal(); stopModes(); show('map'); renderMap(); toast('Progress erased. A fresh start!', true);
        return;
      }
      const act = e.target.closest('[data-act]');
      if (!act) return;
      const a = act.getAttribute('data-act');
      if (a === 'close') { closeModal(); settingsClosed(); }
      else if (a === 'map') backToMap();
      else if (a === 'again') { closeModal(); startPractice(); }
      else if (a === 'beat') { closeModal(); startBeat(+act.getAttribute('data-tempo')); }
      else if (a === 'next') { const n = nextOpen(); closeModal(); if (n) openLevel(n.wi, n.li); else backToMap(); }
    });
    $('#overlay').addEventListener('input', e => { if (e.target.id === 'set-volume') onSetting('volume', e.target.value / 100); });
    $('#overlay').addEventListener('change', e => { if (e.target.id === 'set-volume') { Audio.unlock(); Audio.noteOn(72, 0.8); setTimeout(() => Audio.noteOff(72), 350); } });

    Midi.onChange = (function () {
      let was = Midi.status;
      return function () {
        refreshMidiChips();
        if (Midi.status === 'connected' && was !== 'connected') toast('MIDI keyboard connected: ' + Midi.devices[0], screen === 'map');
        was = Midi.status;
      };
    })();
    Midi.init();
    refreshMidiChips();
    PA.initComputerKeys();

    document.addEventListener('pointerdown', Audio.unlock, { passive: true });
    document.addEventListener('gesturestart', e => e.preventDefault());
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) { if (screen === 'play' && play.mode !== 'practice') startPractice(); Audio.allOff(); }
      else if (screen !== 'map') wakeLock(true);
    });
    window.addEventListener('resize', fit);
    window.addEventListener('orientationchange', fit);
    if (window.ResizeObserver) new ResizeObserver(fit).observe($('#fit'));
    fit();

    renderMap();
    show('map');
    requestAnimationFrame(frame);

    if ('serviceWorker' in navigator && document.querySelector('link[rel="manifest"]') && /^https?:$/.test(location.protocol)) {
      navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).catch(() => {});
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
