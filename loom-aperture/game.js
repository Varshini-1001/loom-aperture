/* G1185: LOOM APERTURE
 * A 2D HTML5 Canvas puzzle game. No build step, no dependencies.
 *
 * File layout
 *   1. Config and level data
 *   2. Logic      pure game rules (state, adjust, capture, light, warp knots, solver)
 *   3. Storage    progress and sound settings in LocalStorage
 *   4. Sound      Web Audio synthesis (ambient music + effects)
 *   5. Renderer   all Canvas drawing
 *   6. Game       controller: screens, HUD, input, loop
 */
(function () {
  'use strict';

  // ───────────────────────── 1. CONFIG AND LEVEL DATA ─────────────────────────
  const W = 1280, H = 720, TAU = Math.PI * 2;
  const PAL = {
    navy: '#0d1828', teal: '#11333a', tealLight: '#2a7a78', gold: '#d6a03c', amber: '#f2b84b', glow: '#ffdc8f',
    burgundy: '#7d2439', purple: '#5d3b72', cream: '#f1e6cc', ivory: '#fff8e8', warn: '#ff6a3d',
    wood: '#5b3a22', woodDark: '#35210f', woodLight: '#8d6037',
  };
  // Every aperture has three rings. Each is a dial that wraps around.
  const RINGS = ['iris', 'blade', 'focus'];
  const RING_NAME = { iris: 'Iris (size)', blade: 'Blades (angle)', focus: 'Focus (sharpness)' };
  const MOD = { iris: 5, blade: 4, focus: 5 };
  const RING_COLOR = { iris: PAL.amber, blade: '#d4577a', focus: '#4fc1b8' };
  const RING_ENAMEL = { blade: '#6a1f33', focus: '#17524f' }; // resting colour of the ring bands
  const LOOM = { x: 44, y: 112, w: 770, h: 540 };   // the interactive aperture array
  const PANEL = { x: 846, y: 112, w: 394, h: 540 }; // target preview + live projection

  const N = (iris, blade, focus) => ({ iris, blade, focus });
  const LEVELS = [
    {
      id: 1, name: 'The First Weave', objective: 'Learn the aperture and capture each silhouette',
      moves: 22, refund: 2, wrongPenalty: 1, lightSeconds: 200, graceUntilFirstMove: true, radius: 118,
      nodes: [{ id: 'A', x: 0.29, y: 0.47, blades: 4 }, { id: 'B', x: 0.71, y: 0.47, blades: 6 }],
      links: [], knots: [],
      start: { A: N(1, 0, 2), B: N(1, 0, 2) },
      targets: [
        { name: 'Open the irises', nodes: { A: N(3, 0, 2), B: N(2, 0, 2) } },
        { name: 'Turn the blades', nodes: { A: N(3, 2, 2), B: N(2, 1, 2) } },
        { name: 'Pull the focus', nodes: { A: N(4, 2, 4), B: N(2, 3, 1) } },
      ],
      tutorial: [
        { on: 'node', text: 'Two apertures hang on the loom. Press <kbd>E</kbd> or click the other aperture to switch between them.' },
        { on: 'ring', text: 'Each aperture has three rings: iris, blades and focus. Press <kbd>W</kbd> / <kbd>S</kbd> or click a ring to choose one.' },
        { on: 'adjust', text: 'Press <kbd>Space</kbd> to turn the chosen ring one step (<kbd>Shift</kbd>+<kbd>Space</kbd> turns it back). Every turn costs one move.' },
        { on: 'capture', text: 'Make your gold projection match the cream target: same size, same angle, sharp edges. Then press <kbd>Enter</kbd> to capture.' },
        { on: 'done', text: 'An exact match refunds moves. Capture all three silhouettes before the light fades.' },
      ],
    },
    {
      id: 2, name: 'Tangled Threads', objective: 'Work the linked apertures around the warp knots',
      moves: 15, refund: 4, wrongPenalty: 1, lightSeconds: 170, knotLight: 4, radius: 76,
      nodes: [
        { id: 'A', x: 0.2, y: 0.25, blades: 3 }, { id: 'B', x: 0.8, y: 0.25, blades: 4 }, { id: 'C', x: 0.5, y: 0.5, blades: 6 },
        { id: 'D', x: 0.2, y: 0.75, blades: 5 }, { id: 'E', x: 0.8, y: 0.75, blades: 4 },
      ],
      // A weft link carries one kind of ring: turning that ring on one aperture also turns it on the other.
      links: [
        { ring: 'iris', a: 'A', b: 'C' }, { ring: 'iris', a: 'C', b: 'E' },
        { ring: 'blade', a: 'B', b: 'C' }, { ring: 'blade', a: 'C', b: 'D' },
        { ring: 'focus', a: 'A', b: 'B' }, { ring: 'focus', a: 'D', b: 'E' },
      ],
      // Warp knots travel between apertures. A knotted aperture cannot be turned and ignores its links.
      // '-' is a rest stop on the loom frame: while a knot rests there, no aperture is jammed by it.
      knots: [
        { path: ['A', 'C', 'E', '-'], dwell: 5, phase: 0, rest: { x: 0.94, y: 0.5 } },
        { path: ['B', '-', 'D', '-'], dwell: 5.5, phase: 0.25, rest: { x: 0.06, y: 0.5 } },
      ],
      start: { A: N(1, 0, 2), B: N(2, 0, 2), C: N(1, 0, 2), D: N(1, 0, 2), E: N(2, 0, 2) },
      targets: [], // filled in below
    },
  ];
  // Each target was checked with Logic.solve: fewest turns from the previous one are 5, 6, 6 and 7.
  LEVELS[1].targets = [
    { name: 'The shuttle', nodes: { A: N(1, 0, 3), B: N(2, 1, 3), C: N(1, 1, 3), D: N(2, 1, 1), E: N(2, 0, 1) } },
    { name: 'The heddle', nodes: { A: N(2, 0, 3), B: N(2, 1, 3), C: N(1, 2, 3), D: N(2, 2, 4), E: N(1, 3, 4) } },
    { name: 'The reed', nodes: { A: N(0, 0, 3), B: N(2, 1, 3), C: N(4, 3, 4), D: N(2, 3, 0), E: N(4, 0, 0) } },
    { name: 'The selvedge', nodes: { A: N(4, 0, 4), B: N(2, 3, 4), C: N(0, 2, 2), D: N(2, 2, 0), E: N(1, 1, 0) } },
  ];

  // ───────────────────────── 2. LOGIC (pure rules, no DOM) ─────────────────────────
  const Logic = {
    createState(level) {
      return {
        levelId: level.id,
        nodes: level.nodes.map((n) => ({ id: n.id, ...level.start[n.id] })), // aperture positions: iris, blade angle, focus
        selected: 0, ring: 0,               // selected aperture and ring
        moves: level.moves,                  // move budget
        light: 100,                          // light level, 0..100
        targetIndex: 0, captures: 0,         // which silhouette is wanted
        knots: level.knots.map((k) => ({ i: Math.floor(k.phase * k.path.length) % k.path.length, t: k.dwell * (1 - ((k.phase * k.path.length) % 1)) })), // hazards
        started: false, status: 'playing', lostReason: null, time: 0,
        stats: { used: 0, refunded: 0, wrong: 0, blocked: 0 },
      };
    },
    target(state, level) { return level.targets[Math.min(state.targetIndex, level.targets.length - 1)]; },
    nodeIndex(level, id) { return level.nodes.findIndex((n) => n.id === id); },
    knotted(state, level, idx) { return state.knots.some((k, j) => level.knots[j].path[k.i] === level.nodes[idx].id); },

    /** How far a ring is from the target, the short way round the dial. */
    ringError(node, want, ring) { const m = MOD[ring], d = Math.abs(node[ring] - want[ring]) % m; return Math.min(d, m - d); },
    /** 'none' when the projection is an exact, sharp match; otherwise what is wrong first. */
    mismatch(state, level) {
      const want = Logic.target(state, level).nodes; let focusOnly = false;
      for (const n of state.nodes) {
        const w = want[n.id];
        if (w.iris === 0) { if (n.iris !== 0) return 'shape'; continue; } // a closed aperture casts nothing: only "closed" matters
        if (n.iris !== w.iris || n.blade !== w.blade) return 'shape';
        if (n.focus !== w.focus) focusOnly = true;
      }
      return focusOnly ? 'focus' : 'none';
    },
    matches(state, level) { return Logic.mismatch(state, level) === 'none'; },

    /** Turn one ring one step (dir +1 or -1). A valid turn costs one move; linked apertures turn with it. */
    adjust(state, level, idx, ring, dir) {
      if (state.status !== 'playing') return { ok: false };
      if (Logic.knotted(state, level, idx)) { // hazard: the warp knot jams this aperture. No move is spent, but light is lost.
        state.stats.blocked++; state.light = Math.max(0, state.light - (level.knotLight || 0));
        if (state.light <= 0) { state.status = 'lost'; state.lostReason = 'light'; }
        return { ok: false, blocked: true };
      }
      if (state.moves <= 0) return { ok: false, noMoves: true };
      const m = MOD[ring], step = (n) => { n[ring] = (((n[ring] + dir) % m) + m) % m; };
      const affected = [idx]; step(state.nodes[idx]);
      const id = level.nodes[idx].id;
      for (const l of level.links) {
        if (l.ring !== ring || (l.a !== id && l.b !== id)) continue;
        const j = Logic.nodeIndex(level, l.a === id ? l.b : l.a);
        if (Logic.knotted(state, level, j)) continue; // a knotted aperture does not follow its link
        step(state.nodes[j]); affected.push(j);
      }
      state.moves--; state.stats.used++; state.started = true;
      if (state.moves === 0 && !Logic.matches(state, level)) { state.status = 'lost'; state.lostReason = 'moves'; }
      return { ok: true, affected };
    },

    /** Capture the silhouette. Exact match: refund moves and advance. Otherwise: lose a move, nothing refunded. */
    capture(state, level) {
      if (state.status !== 'playing') return { ok: false };
      const kind = Logic.mismatch(state, level);
      if (kind === 'none') {
        state.moves += level.refund; state.stats.refunded += level.refund; state.captures++; state.targetIndex++; state.started = true;
        if (state.targetIndex >= level.targets.length) state.status = 'won';
        return { ok: true, refund: level.refund, won: state.status === 'won' };
      }
      state.stats.wrong++; state.moves = Math.max(0, state.moves - level.wrongPenalty);
      if (state.moves === 0) { state.status = 'lost'; state.lostReason = 'moves'; }
      return { ok: false, kind };
    },

    /** Advance time: the light fades continuously and the warp knots travel. */
    tick(state, level, dt) {
      if (state.status !== 'playing') return {};
      const ev = {};
      state.time += dt;
      if (!(level.graceUntilFirstMove && !state.started)) state.light = Math.max(0, state.light - (100 / level.lightSeconds) * dt);
      state.knots.forEach((k, j) => {
        k.t -= dt;
        if (k.t <= 0) { const def = level.knots[j]; k.i = (k.i + 1) % def.path.length; k.t += def.dwell; ev.knotMoved = true; }
      });
      if (state.light <= 0) { state.status = 'lost'; state.lostReason = 'light'; }
      return ev;
    },

    /** Fewest turns from `nodes` to `target`, ignoring knots. Rings are independent, so each is a small search. */
    solve(level, nodes, target) {
      let total = 0;
      for (const ring of RINGS) {
        const m = MOD[ring], n = level.nodes.length;
        const moves = level.nodes.map((nd, i) => {
          const hit = [i];
          for (const l of level.links) if (l.ring === ring && (l.a === nd.id || l.b === nd.id)) hit.push(Logic.nodeIndex(level, l.a === nd.id ? l.b : l.a));
          return hit;
        });
        // For iris, a target of 0 must be exact; for blade/focus a closed target aperture is "don't care".
        const want = level.nodes.map((nd) => target[nd.id]);
        const done = (v) => v.every((x, i) => (ring !== 'iris' && want[i].iris === 0) || x === want[i][ring]);
        const start = nodes.map((nd) => nd[ring]);
        const key = (v) => v.join('');
        const seen = new Set([key(start)]); let frontier = [start], depth = 0, found = done(start) ? 0 : -1;
        while (found < 0 && frontier.length && depth < 30) {
          depth++; const next = [];
          for (const v of frontier) for (let i = 0; i < n && found < 0; i++) for (const d of [1, -1]) {
            const u = v.slice(); for (const j of moves[i]) u[j] = (((u[j] + d) % m) + m) % m;
            const k = key(u); if (seen.has(k)) continue; seen.add(k);
            if (done(u)) { found = depth; break; } next.push(u);
          }
          frontier = next;
        }
        if (found < 0) return -1;
        total += found;
      }
      return total;
    },
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = { Logic, LEVELS, MOD, RINGS };
  if (typeof document === 'undefined') return;

  // ───────────────────────── 3. STORAGE ─────────────────────────
  const KEY = 'loom-aperture:v1';
  const Store = {
    data: { unlocked: 1, stars: {}, sound: { on: true, music: 0.6, sfx: 0.8 } },
    load() { try { const d = JSON.parse(localStorage.getItem(KEY)); if (d) Store.data = { ...Store.data, ...d, sound: { ...Store.data.sound, ...(d.sound || {}) } }; } catch { /* storage unavailable */ } },
    save() { try { localStorage.setItem(KEY, JSON.stringify(Store.data)); } catch { /* storage unavailable */ } },
  };

  // ───────────────────────── 4. SOUND (Web Audio, all synthesised) ─────────────────────────
  const Sound = {
    ctx: null, master: null, musicBus: null, sfxBus: null, timer: null, last: {}, step: 0, noiseBuf: null,
    unlock() { // call from a user gesture: browsers do not allow audio before one
      try {
        if (!Sound.ctx) {
          const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
          const c = (Sound.ctx = new AC());
          Sound.master = c.createGain(); Sound.master.connect(c.destination);
          Sound.musicBus = c.createGain(); Sound.sfxBus = c.createGain();
          Sound.musicBus.connect(Sound.master); Sound.sfxBus.connect(Sound.master);
          const len = c.sampleRate * 2; Sound.noiseBuf = c.createBuffer(1, len, c.sampleRate);
          const d = Sound.noiseBuf.getChannelData(0); for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
          Sound.apply(); Sound.startMusic();
        }
        if (Sound.ctx.state === 'suspended') Sound.ctx.resume();
      } catch { /* no audio: the game is fully playable without it */ }
    },
    apply() {
      if (!Sound.ctx) return; const s = Store.data.sound, t = Sound.ctx.currentTime;
      Sound.master.gain.setTargetAtTime(s.on ? 1 : 0, t, 0.03);
      Sound.musicBus.gain.setTargetAtTime(s.music * 0.9, t, 0.05); Sound.sfxBus.gain.setTargetAtTime(s.sfx, t, 0.03);
    },
    tone({ type = 'sine', f = 440, f2, dur = 0.2, vol = 0.2, attack = 0.005, delay = 0, bus }) {
      const c = Sound.ctx; if (!c) return; const t = c.currentTime + delay, o = c.createOscillator(), g = c.createGain();
      o.type = type; o.frequency.setValueAtTime(f, t); if (f2) o.frequency.exponentialRampToValueAtTime(Math.max(1, f2), t + dur);
      g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g); g.connect(bus || Sound.sfxBus); o.start(t); o.stop(t + dur + 0.05);
    },
    noise({ dur = 0.1, vol = 0.2, type = 'bandpass', f = 1000, f2, q = 1, delay = 0, bus }) {
      const c = Sound.ctx; if (!c) return; const t = c.currentTime + delay, s = c.createBufferSource(), fl = c.createBiquadFilter(), g = c.createGain();
      s.buffer = Sound.noiseBuf; s.loop = true; fl.type = type; fl.Q.value = q; fl.frequency.setValueAtTime(f, t);
      if (f2) fl.frequency.exponentialRampToValueAtTime(Math.max(20, f2), t + dur);
      g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      s.connect(fl); fl.connect(g); g.connect(bus || Sound.sfxBus); s.start(t, Math.random()); s.stop(t + dur + 0.05);
    },
    /** Soft workshop ambience: a low drone, slow plucked notes in a medieval (Dorian) mode, and a distant loom beat. */
    startMusic() {
      const c = Sound.ctx, out = Sound.musicBus;
      const filt = c.createBiquadFilter(); filt.type = 'lowpass'; filt.frequency.value = 520; filt.connect(out);
      for (const [f, det] of [[73.42, -5], [73.42, 6], [110, 3], [146.83, -4]]) {
        const o = c.createOscillator(), g = c.createGain(); o.type = 'triangle'; o.frequency.value = f; o.detune.value = det; g.gain.value = 0.05;
        o.connect(g); g.connect(filt); o.start();
      }
      const delay = c.createDelay(1), fb = c.createGain(); delay.delayTime.value = 0.42; fb.gain.value = 0.35; delay.connect(fb); fb.connect(delay); delay.connect(out);
      const scale = [0, 2, 3, 5, 7, 9, 10, 12, 14, 15]; // D Dorian
      const pluck = (n, vol, when) => {
        const f = 293.66 * Math.pow(2, n / 12), t = c.currentTime + when;
        for (const [mult, v] of [[1, 1], [2, 0.3], [3, 0.12]]) {
          const o = c.createOscillator(), g = c.createGain(); o.type = 'triangle'; o.frequency.value = f * mult;
          g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol * v, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + 1.6 / mult);
          o.connect(g); g.connect(out); g.connect(delay); o.start(t); o.stop(t + 1.8);
        }
      };
      const phrase = [0, 4, 2, 5, 4, 7, 5, 3, 2, 4, 1, 0, 3, 2, 4, 6];
      Sound.timer = setInterval(() => {
        if (c.state !== 'running') return;
        const s = Sound.step++;
        if (s % 2 === 0) pluck(scale[phrase[(s / 2) % phrase.length]], 0.05, 0);
        if (s % 8 === 3) pluck(scale[phrase[(s / 2 + 5) % phrase.length | 0]] - 12, 0.04, 0.2);
        if (s % 4 === 0) { Sound.noise({ dur: 0.07, vol: 0.035, f: 700, q: 3, bus: out }); Sound.noise({ dur: 0.05, vol: 0.02, f: 1400, q: 4, delay: 0.24, bus: out }); } // loom beater
      }, 620);
    },
    play(name) {
      const c = Sound.ctx; if (!c || c.state !== 'running' || !Store.data.sound.on) return;
      const now = c.currentTime; if (now - (Sound.last[name] || -1) < 0.05) return; Sound.last[name] = now;
      const t = Sound.tone, n = Sound.noise;
      switch (name) {
        case 'ui': t({ type: 'triangle', f: 520, f2: 700, dur: 0.07, vol: 0.08 }); break;
        case 'select': t({ type: 'triangle', f: 392, dur: 0.06, vol: 0.06 }); break;
        case 'iris': n({ dur: 0.05, vol: 0.3, type: 'highpass', f: 2500 }); t({ type: 'square', f: 150, f2: 90, dur: 0.09, vol: 0.1 }); n({ dur: 0.12, vol: 0.1, f: 900, f2: 400, q: 2, delay: 0.03 }); break; // shutter blades
        case 'blade': for (let i = 0; i < 3; i++) n({ dur: 0.025, vol: 0.22, type: 'highpass', f: 3200, delay: i * 0.035 }); t({ type: 'square', f: 110, dur: 0.06, vol: 0.06 }); break; // ratchet
        case 'focus': t({ f: 660, f2: 990, dur: 0.16, vol: 0.07 }); n({ dur: 0.14, vol: 0.05, f: 2600, q: 6 }); break; // glassy ring
        case 'thread': t({ type: 'sawtooth', f: 330, f2: 262, dur: 0.22, vol: 0.06 }); n({ dur: 0.1, vol: 0.06, f: 1800, q: 8 }); break; // thread tension
        case 'blocked': t({ type: 'sawtooth', f: 196, f2: 98, dur: 0.3, vol: 0.14 }); n({ dur: 0.12, vol: 0.2, type: 'lowpass', f: 500 }); break;
        case 'knot': t({ type: 'sawtooth', f: 247, f2: 233, dur: 0.18, vol: 0.05 }); break;
        case 'capture': n({ dur: 0.06, vol: 0.3, type: 'highpass', f: 3000 }); n({ dur: 0.08, vol: 0.2, type: 'highpass', f: 2600, delay: 0.09 }); [587, 740, 880, 1175].forEach((f, i) => t({ type: 'triangle', f, dur: 0.5, vol: 0.12, delay: 0.1 + i * 0.09 })); break;
        case 'refund': t({ f: 1568, dur: 0.12, vol: 0.09, delay: 0.5 }); t({ f: 2093, dur: 0.2, vol: 0.09, delay: 0.6 }); break;
        case 'wrong': t({ type: 'sawtooth', f: 220, f2: 180, dur: 0.22, vol: 0.12 }); t({ type: 'sawtooth', f: 165, f2: 130, dur: 0.3, vol: 0.12, delay: 0.16 }); break;
        case 'warn': t({ type: 'triangle', f: 880, dur: 0.1, vol: 0.08 }); t({ type: 'triangle', f: 660, dur: 0.14, vol: 0.08, delay: 0.14 }); break;
        case 'complete': [587, 740, 880, 1175, 1480].forEach((f, i) => t({ type: 'triangle', f, dur: 0.6, vol: 0.12, delay: i * 0.12 })); break;
        case 'victory': [392, 587, 740, 880, 1175, 1480, 1760].forEach((f, i) => { t({ type: 'triangle', f, dur: 0.8, vol: 0.11, delay: i * 0.14 }); t({ f: f / 2, dur: 0.8, vol: 0.05, delay: i * 0.14 }); }); break;
        case 'gameover': [392, 349, 294, 220].forEach((f, i) => t({ type: 'triangle', f, dur: 0.5, vol: 0.11, delay: i * 0.22 })); break;
        default: break;
      }
    },
  };

  // ───────────────────────── 5. RENDERER ─────────────────────────
  const rgba = (hex, a) => { const n = parseInt(hex.slice(1), 16); return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`; };
  const hash = (n) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
  const lerp = (a, b, t) => a + (b - a) * t;

  const Renderer = {
    canvas: null, ctx: null, backdrop: null, scale: 1,
    init(canvas) { Renderer.canvas = canvas; Renderer.ctx = canvas.getContext('2d'); Renderer.backdrop = Renderer.buildBackdrop(); },
    resize(scale) {
      const dpr = Math.min(window.devicePixelRatio || 1, 2), k = Math.max(0.3, scale * dpr);
      Renderer.canvas.width = Math.round(W * k); Renderer.canvas.height = Math.round(H * k); Renderer.scale = k;
    },

    // Static art, drawn once: loft wall, loom frame, woven cloth, the tapestry frame on the right.
    buildBackdrop() {
      const c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d');
      const g = x.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#0a1422'); g.addColorStop(0.55, PAL.teal); g.addColorStop(1, '#0a1c22');
      x.fillStyle = g; x.fillRect(0, 0, W, H);
      x.strokeStyle = 'rgba(0,0,0,0.22)'; x.lineWidth = 2; // stone courses
      for (let row = 0, y = 0; y < H; y += 46, row++) { x.beginPath(); x.moveTo(0, y); x.lineTo(W, y); x.stroke(); for (let sx = row % 2 ? 60 : 0; sx < W; sx += 120) { x.beginPath(); x.moveTo(sx, y); x.lineTo(sx, y + 46); x.stroke(); } }
      const wood = (rx, ry, rw, rh, horiz) => {
        const wg = horiz ? x.createLinearGradient(0, ry, 0, ry + rh) : x.createLinearGradient(rx, 0, rx + rw, 0);
        wg.addColorStop(0, PAL.woodLight); wg.addColorStop(0.45, PAL.wood); wg.addColorStop(1, PAL.woodDark);
        x.fillStyle = wg; x.fillRect(rx, ry, rw, rh);
        x.strokeStyle = 'rgba(0,0,0,0.25)'; x.lineWidth = 1;
        for (let i = 0; i < 5; i++) { x.beginPath(); if (horiz) { const yy = ry + 3 + hash(i + rx) * (rh - 6); x.moveTo(rx, yy); x.bezierCurveTo(rx + rw * 0.3, yy + 3, rx + rw * 0.6, yy - 3, rx + rw, yy + 1); } else { const xx = rx + 3 + hash(i + ry) * (rw - 6); x.moveTo(xx, ry); x.bezierCurveTo(xx + 3, ry + rh * 0.3, xx - 3, ry + rh * 0.6, xx + 1, ry + rh); } x.stroke(); }
      };
      const cloth = (r, base, seed) => { // woven cloth: warp threads and faint weft
        x.fillStyle = base; x.fillRect(r.x, r.y, r.w, r.h);
        for (let i = 0, xx = r.x + 4; xx < r.x + r.w; xx += 7, i++) { x.fillStyle = `rgba(241,230,204,${0.035 + hash(i + seed) * 0.06})`; x.fillRect(xx, r.y, 1.6, r.h); }
        for (let yy = r.y + 3; yy < r.y + r.h; yy += 5) { x.fillStyle = 'rgba(0,0,0,0.14)'; x.fillRect(r.x, yy, r.w, 1); }
      };
      const band = (bx, by, bw, bh) => { // decorative woven border: diamonds and chevrons
        x.fillStyle = PAL.burgundy; x.fillRect(bx, by, bw, bh);
        x.fillStyle = PAL.gold; x.fillRect(bx, by, bw, 2); x.fillRect(bx, by + bh - 2, bw, 2);
        for (let i = 0, cx = bx + bh / 2; cx < bx + bw; cx += bh, i++) {
          x.fillStyle = i % 2 ? PAL.purple : PAL.gold; x.beginPath(); x.moveTo(cx, by + 5); x.lineTo(cx + bh / 2 - 5, by + bh / 2); x.lineTo(cx, by + bh - 5); x.lineTo(cx - bh / 2 + 5, by + bh / 2); x.closePath(); x.fill();
          x.fillStyle = PAL.cream; x.beginPath(); x.arc(cx, by + bh / 2, 2.2, 0, TAU); x.fill();
        }
      };
      // loom
      cloth(LOOM, '#0f2a31', 1);
      band(LOOM.x, LOOM.y, LOOM.w, 26); band(LOOM.x, LOOM.y + LOOM.h - 26, LOOM.w, 26);
      wood(LOOM.x - 22, LOOM.y - 20, 22, LOOM.h + 40, false); wood(LOOM.x + LOOM.w, LOOM.y - 20, 22, LOOM.h + 40, false);
      wood(LOOM.x - 30, LOOM.y - 22, LOOM.w + 60, 22, true); wood(LOOM.x - 30, LOOM.y + LOOM.h, LOOM.w + 60, 22, true);
      for (let i = 0; i < 40; i++) { x.fillStyle = i % 2 ? rgba(PAL.cream, 0.5) : rgba(PAL.gold, 0.45); x.fillRect(LOOM.x + 8 + i * ((LOOM.w - 16) / 40), LOOM.y - 20, 9, 18); } // warp wound on the beam
      for (const [px, py] of [[LOOM.x - 11, LOOM.y - 11], [LOOM.x + LOOM.w + 11, LOOM.y - 11], [LOOM.x - 11, LOOM.y + LOOM.h + 11], [LOOM.x + LOOM.w + 11, LOOM.y + LOOM.h + 11]]) { x.fillStyle = PAL.woodDark; x.beginPath(); x.arc(px, py, 6, 0, TAU); x.fill(); x.fillStyle = PAL.gold; x.beginPath(); x.arc(px, py, 2.5, 0, TAU); x.fill(); }
      // tapestry frame
      cloth(PANEL, '#101d33', 9);
      x.fillStyle = 'rgba(0,0,0,0.3)'; x.fillRect(PANEL.x, PANEL.y + PANEL.h / 2 - 1, PANEL.w, 2);
      wood(PANEL.x - 16, PANEL.y - 16, 16, PANEL.h + 32, false); wood(PANEL.x + PANEL.w, PANEL.y - 16, 16, PANEL.h + 32, false);
      wood(PANEL.x - 16, PANEL.y - 16, PANEL.w + 32, 16, true); wood(PANEL.x - 16, PANEL.y + PANEL.h, PANEL.w + 32, 16, true);
      return c;
    },

    nodePos(level, i) { const n = level.nodes[i]; return { x: LOOM.x + n.x * LOOM.w, y: LOOM.y + 30 + n.y * (LOOM.h - 60) }; },
    panelPos(level, i, top) { const n = level.nodes[i], h = PANEL.h / 2; return { x: PANEL.x + 30 + n.x * (PANEL.w - 60), y: PANEL.y + (top ? 0 : h) + 44 + n.y * (h - 70) }; },
    irisRadius(R, open) { return open <= 0.02 ? R * 0.018 : R * 0.5 * (0.2 + 0.19 * open); }, // radius of the opening for iris 0..4

    polygon(ctx, x, y, r, sides, rot) { ctx.beginPath(); for (let i = 0; i < sides; i++) { const a = rot + (i * TAU) / sides; if (i) ctx.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r); else ctx.moveTo(x + Math.cos(a) * r, y + Math.sin(a) * r); } ctx.closePath(); },

    /** One iris mechanism: brass housing, focus ring, blade ring, animated blades and the light through them. */
    drawIris(ctx, x, y, R, def, anim, o) {
      const { sides } = def, light = o.light;
      ctx.save(); ctx.translate(x, y);
      if (o.selected) { // selection halo
        ctx.strokeStyle = rgba(PAL.glow, 0.9); ctx.lineWidth = 3; ctx.setLineDash([10, 8]); ctx.lineDashOffset = -o.t * 26;
        ctx.beginPath(); ctx.arc(0, 0, R + 10, 0, TAU); ctx.stroke(); ctx.setLineDash([]);
      }
      ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.beginPath(); ctx.arc(4, 7, R + 2, 0, TAU); ctx.fill(); // shadow
      const hg = ctx.createRadialGradient(-R * 0.3, -R * 0.4, R * 0.2, 0, 0, R); hg.addColorStop(0, '#f1cd7a'); hg.addColorStop(0.6, PAL.gold); hg.addColorStop(1, '#7a5418');
      ctx.fillStyle = hg; ctx.beginPath(); ctx.arc(0, 0, R, 0, TAU); ctx.fill();
      const ringBand = (r0, r1, color, sel, steps, value, name) => {
        ctx.beginPath(); ctx.arc(0, 0, r1, 0, TAU); ctx.arc(0, 0, r0, 0, TAU, true); ctx.closePath();
        ctx.fillStyle = sel ? color : RING_ENAMEL[name]; ctx.fill();
        if (sel) { ctx.strokeStyle = PAL.ivory; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(0, 0, r1, 0, TAU); ctx.stroke(); ctx.beginPath(); ctx.arc(0, 0, r0, 0, TAU); ctx.stroke(); }
        for (let i = 0; i < steps; i++) { // notches
          const a = -Math.PI / 2 + (i * TAU) / steps; ctx.strokeStyle = 'rgba(13,24,40,0.7)'; ctx.lineWidth = 2;
          ctx.beginPath(); ctx.moveTo(Math.cos(a) * (r0 + 2), Math.sin(a) * (r0 + 2)); ctx.lineTo(Math.cos(a) * (r1 - 2), Math.sin(a) * (r1 - 2)); ctx.stroke();
        }
        const a = -Math.PI / 2 + (value * TAU) / steps + TAU / steps / 2, rm = (r0 + r1) / 2; // pointer bead sits between notches
        ctx.fillStyle = PAL.ivory; ctx.beginPath(); ctx.arc(Math.cos(a) * rm, Math.sin(a) * rm, (r1 - r0) * 0.3, 0, TAU); ctx.fill();
        ctx.strokeStyle = 'rgba(13,24,40,0.8)'; ctx.lineWidth = 1.5; ctx.stroke();
      };
      ringBand(R * 0.8, R * 0.97, RING_COLOR.focus, o.selected && o.ring === 2, MOD.focus, anim.focus, 'focus');
      ringBand(R * 0.58, R * 0.77, RING_COLOR.blade, o.selected && o.ring === 1, MOD.blade, anim.blade, 'blade');
      // iris well
      const Ri = R * 0.54, ra = Renderer.irisRadius(R, anim.iris), rot = -Math.PI / 2 + (anim.blade * TAU) / sides / MOD.blade;
      ctx.fillStyle = '#060b12'; ctx.beginPath(); ctx.arc(0, 0, Ri, 0, TAU); ctx.fill();
      ctx.save(); ctx.beginPath(); ctx.arc(0, 0, Ri, 0, TAU); ctx.clip();
      // light through the opening
      ctx.save(); ctx.shadowColor = PAL.amber; ctx.shadowBlur = 30 * light;
      const lg = ctx.createRadialGradient(0, 0, 0, 0, 0, Math.max(4, ra)); lg.addColorStop(0, rgba(PAL.ivory, 0.25 + 0.75 * light)); lg.addColorStop(1, rgba(PAL.amber, 0.2 + 0.75 * light));
      ctx.fillStyle = lg; Renderer.polygon(ctx, 0, 0, ra, sides, rot); ctx.fill(); ctx.restore();
      // blades: each spans one edge of the opening and sweeps out to the housing
      const swirl = 0.95;
      for (let i = 0; i < sides; i++) {
        const a0 = rot + (i * TAU) / sides, a1 = rot + ((i + 1) * TAU) / sides;
        const bg = ctx.createLinearGradient(Math.cos(a0) * ra, Math.sin(a0) * ra, Math.cos(a0 + swirl) * Ri, Math.sin(a0 + swirl) * Ri);
        bg.addColorStop(0, i % 2 ? '#3d4a5c' : '#4a586c'); bg.addColorStop(1, '#151d29');
        ctx.fillStyle = bg; ctx.beginPath();
        ctx.moveTo(Math.cos(a0) * ra, Math.sin(a0) * ra); ctx.lineTo(Math.cos(a1) * ra, Math.sin(a1) * ra);
        ctx.lineTo(Math.cos(a1 + swirl) * Ri * 1.1, Math.sin(a1 + swirl) * Ri * 1.1); ctx.arc(0, 0, Ri * 1.1, a1 + swirl, a0 + swirl, true); ctx.closePath(); ctx.fill();
        ctx.strokeStyle = rgba(PAL.glow, 0.25 + 0.45 * light); ctx.lineWidth = 1.4;
        ctx.beginPath(); ctx.moveTo(Math.cos(a0 + swirl) * Ri * 1.1, Math.sin(a0 + swirl) * Ri * 1.1); ctx.lineTo(Math.cos(a0) * ra, Math.sin(a0) * ra); ctx.lineTo(Math.cos(a1) * ra, Math.sin(a1) * ra); ctx.stroke();
      }
      ctx.restore();
      if (o.selected && o.ring === 0) { ctx.strokeStyle = PAL.ivory; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.arc(0, 0, Ri, 0, TAU); ctx.stroke(); ctx.strokeStyle = RING_COLOR.iris; ctx.lineWidth = 5; ctx.beginPath(); ctx.arc(0, 0, Ri - 4, 0, TAU); ctx.stroke(); }
      else { ctx.strokeStyle = '#7a5418'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(0, 0, Ri, 0, TAU); ctx.stroke(); }
      // name plate
      if (def.id) {
      ctx.fillStyle = PAL.woodDark; ctx.beginPath(); ctx.roundRect(-17, R + 8, 34, 24, 5); ctx.fill();
      ctx.strokeStyle = PAL.gold; ctx.lineWidth = 1.5; ctx.stroke();
      ctx.fillStyle = PAL.ivory; ctx.font = '700 17px "Cormorant Garamond", Georgia, serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(def.id, 0, R + 21);
      }
      if (o.knotted) Renderer.drawTangle(ctx, 0, 0, R, o.t, o.knotT);
      if (o.pulse > 0) { ctx.strokeStyle = rgba(PAL.glow, o.pulse); ctx.lineWidth = 6 * o.pulse; ctx.beginPath(); ctx.arc(0, 0, R + 4 + (1 - o.pulse) * 16, 0, TAU); ctx.stroke(); }
      ctx.restore();
    },

    // A tangled warp knot wrapped over an aperture, with a ring showing how long until it moves on.
    drawTangle(ctx, x, y, R, t, left) {
      ctx.save(); ctx.translate(x, y);
      ctx.fillStyle = rgba(PAL.warn, 0.14 + 0.06 * Math.sin(t * 6)); ctx.beginPath(); ctx.arc(0, 0, R, 0, TAU); ctx.fill();
      ctx.lineCap = 'round';
      for (let i = 0; i < 9; i++) {
        const a = hash(i) * TAU + Math.sin(t * 0.8 + i) * 0.08, b = a + 1.7 + hash(i + 3) * 1.6;
        ctx.strokeStyle = i % 3 ? rgba(PAL.warn, 0.95) : rgba('#ffb347', 0.95); ctx.lineWidth = 3 + (i % 2);
        ctx.beginPath(); ctx.moveTo(Math.cos(a) * R * 1.02, Math.sin(a) * R * 1.02);
        ctx.bezierCurveTo(Math.cos(a + 0.9) * R * 0.25, Math.sin(a + 0.9) * R * 0.25, Math.cos(b - 0.9) * R * 0.3, Math.sin(b - 0.9) * R * 0.3, Math.cos(b) * R * 1.02, Math.sin(b) * R * 1.02); ctx.stroke();
      }
      ctx.fillStyle = PAL.warn; ctx.beginPath(); ctx.arc(0, 0, R * 0.16, 0, TAU); ctx.fill(); // the knot itself
      ctx.strokeStyle = '#3a1208'; ctx.lineWidth = 2; ctx.stroke();
      ctx.strokeStyle = 'rgba(13,24,40,0.7)'; ctx.lineWidth = 6; ctx.beginPath(); ctx.arc(0, 0, R + 16, 0, TAU); ctx.stroke();
      ctx.strokeStyle = PAL.warn; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(0, 0, R + 16, -Math.PI / 2, -Math.PI / 2 + TAU * left); ctx.stroke();
      ctx.restore();
    },

    // A weft link: a coloured thread between two apertures with a shuttle riding along it.
    drawLink(ctx, a, b, R, ring, t, flash) {
      const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy), ux = dx / d, uy = dy / d;
      const x0 = a.x + ux * (R + 6), y0 = a.y + uy * (R + 6), x1 = b.x - ux * (R + 6), y1 = b.y - uy * (R + 6), mx = (x0 + x1) / 2 - uy * 14, my = (y0 + y1) / 2 + ux * 14;
      ctx.save(); ctx.lineCap = 'round';
      ctx.strokeStyle = 'rgba(0,0,0,0.4)'; ctx.lineWidth = 7; ctx.beginPath(); ctx.moveTo(x0, y0 + 3); ctx.quadraticCurveTo(mx, my + 3, x1, y1 + 3); ctx.stroke();
      ctx.strokeStyle = RING_COLOR[ring]; ctx.lineWidth = 4 + flash * 5; if (flash > 0) { ctx.shadowColor = RING_COLOR[ring]; ctx.shadowBlur = 18 * flash; }
      ctx.beginPath(); ctx.moveTo(x0, y0); ctx.quadraticCurveTo(mx, my, x1, y1); ctx.stroke(); ctx.shadowBlur = 0;
      ctx.strokeStyle = rgba(PAL.ivory, 0.5); ctx.lineWidth = 1; ctx.setLineDash([3, 5]); ctx.beginPath(); ctx.moveTo(x0, y0); ctx.quadraticCurveTo(mx, my, x1, y1); ctx.stroke(); ctx.setLineDash([]);
      const u = 0.5 + 0.34 * Math.sin(t * 0.9 + a.x * 0.01 + (ring === 'blade' ? 2 : ring === 'focus' ? 4 : 0)), q = (p0, p1, p2) => (1 - u) * (1 - u) * p0 + 2 * (1 - u) * u * p1 + u * u * p2;
      const sx = q(x0, mx, x1), sy = q(y0, my, y1);
      ctx.translate(sx, sy); ctx.rotate(Math.atan2(dy, dx));
      ctx.fillStyle = PAL.woodLight; ctx.beginPath(); ctx.moveTo(-15, 0); ctx.quadraticCurveTo(0, -8, 15, 0); ctx.quadraticCurveTo(0, 8, -15, 0); ctx.fill();
      ctx.strokeStyle = PAL.woodDark; ctx.lineWidth = 1.2; ctx.stroke(); ctx.fillStyle = RING_COLOR[ring]; ctx.fillRect(-6, -2.2, 12, 4.4);
      ctx.restore();
    },

    // The route a warp knot follows, as a frayed warning thread.
    drawKnotPath(ctx, pts, t) {
      ctx.save(); ctx.strokeStyle = rgba(PAL.warn, 0.4); ctx.lineWidth = 2.5; ctx.setLineDash([2, 9]); ctx.lineCap = 'round'; ctx.lineDashOffset = -t * 18;
      ctx.beginPath(); pts.forEach((p, i) => { const j = Math.sin(i * 2.1) * 10; if (i) ctx.lineTo(p.x + j, p.y - 6); else ctx.moveTo(p.x + j, p.y - 6); }); ctx.stroke(); ctx.restore();
    },

    // A silhouette cast on cloth. blur 0 = sharp edges; higher = out of focus.
    drawShape(ctx, x, y, r, sides, rot, color, blur, alpha) {
      if (r < 1.5) return;
      ctx.save();
      if (blur <= 0.01) {
        ctx.fillStyle = rgba(color, alpha); Renderer.polygon(ctx, x, y, r, sides, rot); ctx.fill();
        ctx.strokeStyle = rgba(PAL.ivory, alpha); ctx.lineWidth = 1.5; ctx.stroke();
      } else {
        const spread = blur * r * 0.2, n = 10; ctx.fillStyle = rgba(color, (alpha * 0.9) / n * 1.6);
        for (let i = 0; i < n; i++) { const a = (i * TAU) / n; Renderer.polygon(ctx, x + Math.cos(a) * spread, y + Math.sin(a) * spread, r * (1 + blur * 0.04), sides, rot); ctx.fill(); }
      }
      ctx.restore();
    },

    drawPanel(ctx, level, state, anim, t, flash) {
      const want = Logic.target(state, level).nodes, h = PANEL.h / 2, scale = level.radius > 100 ? 0.5 : 0.62, R = level.radius * scale, big = level.nodes.length > 2 ? 1.55 : 1.9;
      const label = (text, y) => { ctx.fillStyle = rgba(PAL.cream, 0.85); ctx.font = '600 15px "Cormorant Garamond", Georgia, serif'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillText(text, PANEL.x + 14, y); };
      label(`Target silhouette ${Math.min(state.targetIndex + 1, level.targets.length)} of ${level.targets.length}`, PANEL.y + 18);
      label('Your projection', PANEL.y + h + 18);
      level.nodes.forEach((n, i) => {
        const w = want[n.id], tp = Renderer.panelPos(level, i, true), pp = Renderer.panelPos(level, i, false), a = anim[i];
        const rotOf = (blade) => -Math.PI / 2 + (blade * TAU) / n.blades / MOD.blade;
        Renderer.drawShape(ctx, tp.x, tp.y, Renderer.irisRadius(R, w.iris) * big, n.blades, rotOf(w.blade), PAL.cream, 0, 0.95);
        // live projection, with the target outline behind it to line up against
        if (w.iris > 0) { ctx.save(); ctx.strokeStyle = rgba(PAL.cream, 0.4); ctx.lineWidth = 1.2; ctx.setLineDash([4, 4]); Renderer.polygon(ctx, pp.x, pp.y, Renderer.irisRadius(R, w.iris) * big, n.blades, rotOf(w.blade)); ctx.stroke(); ctx.restore(); }
        const blur = w.iris === 0 ? 0 : a.focusErr;
        Renderer.drawShape(ctx, pp.x, pp.y, Renderer.irisRadius(R, a.iris) * big, n.blades, rotOf(a.blade), PAL.amber, blur, (0.35 + 0.6 * (state.light / 100)));
        ctx.fillStyle = rgba(PAL.cream, 0.55); ctx.font = '600 12px "Cormorant Garamond", Georgia, serif'; ctx.textAlign = 'center';
        ctx.fillText(n.id, tp.x, tp.y + R * 1.12 + 6); ctx.fillText(n.id, pp.x, pp.y + R * 1.12 + 6);
      });
      if (flash > 0) { ctx.fillStyle = rgba(PAL.ivory, flash * 0.55); ctx.fillRect(PANEL.x, PANEL.y, PANEL.w, PANEL.h); }
    },

    /** Draw one frame. `g` is the Game controller. */
    render(g) {
      const ctx = Renderer.ctx, t = g.clock, level = g.level, state = g.state;
      ctx.setTransform(Renderer.scale, 0, 0, Renderer.scale, 0, 0);
      ctx.drawImage(Renderer.backdrop, 0, 0);
      const light = state ? state.light / 100 : 0.9;
      // golden light shaft and dust
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      const sg = ctx.createLinearGradient(200, 0, 520, H); sg.addColorStop(0, rgba(PAL.glow, 0.16 * light)); sg.addColorStop(1, rgba(PAL.glow, 0));
      ctx.fillStyle = sg; ctx.beginPath(); ctx.moveTo(140, 0); ctx.lineTo(470, 0); ctx.lineTo(860, H); ctx.lineTo(260, H); ctx.closePath(); ctx.fill();
      for (let i = 0; i < 46; i++) {
        const life = (t * (0.012 + hash(i) * 0.02) + hash(i + 5)) % 1, x = 150 + hash(i + 2) * 620 + life * 120 + Math.sin(t * 0.7 + i) * 10, y = life * H;
        ctx.fillStyle = rgba(PAL.glow, Math.sin(life * Math.PI) * 0.55 * light); ctx.beginPath(); ctx.arc(x, y, 1 + hash(i + 8) * 1.4, 0, TAU); ctx.fill();
      }
      ctx.restore();

      if (level && state) {
        const R = level.radius, pos = level.nodes.map((_, i) => Renderer.nodePos(level, i));
        const restPos = (k) => ({ x: LOOM.x + k.rest.x * LOOM.w, y: LOOM.y + 30 + k.rest.y * (LOOM.h - 60) });
        level.knots.forEach((k, j) => {
          const pts = k.path.map((id) => (id === '-' ? restPos(k) : pos[Logic.nodeIndex(level, id)]));
          Renderer.drawKnotPath(ctx, [...pts, pts[0]], t);
          if (k.path[state.knots[j].i] === '-') { const p = restPos(k); Renderer.drawTangle(ctx, p.x, p.y, 20, t, state.knots[j].t / k.dwell); } // resting on the frame
        });
        level.links.forEach((l, i) => Renderer.drawLink(ctx, pos[Logic.nodeIndex(level, l.a)], pos[Logic.nodeIndex(level, l.b)], R, l.ring, t, g.linkFlash[i] || 0));
        level.nodes.forEach((n, i) => {
          const ki = state.knots.findIndex((k, j) => level.knots[j].path[k.i] === n.id);
          Renderer.drawIris(ctx, pos[i].x, pos[i].y, R, { sides: n.blades, id: n.id }, g.anim[i], {
            selected: state.selected === i && state.status === 'playing', ring: state.ring, light, t, pulse: g.pulse[i] || 0,
            knotted: ki >= 0, knotT: ki >= 0 ? state.knots[ki].t / level.knots[ki].dwell : 0,
          });
        });
        Renderer.drawPanel(ctx, level, state, g.anim, t, g.flash);
        // the light fades: the whole loft dims and the edges close in
        const dark = 1 - light;
        ctx.fillStyle = `rgba(4,8,14,${dark * 0.62})`; ctx.fillRect(0, 0, W, H);
        const vg = ctx.createRadialGradient(W / 2, H / 2, H * (0.75 - dark * 0.45), W / 2, H / 2, W * 0.75);
        vg.addColorStop(0, 'rgba(4,8,14,0)'); vg.addColorStop(1, `rgba(4,8,14,${0.35 + dark * 0.6})`); ctx.fillStyle = vg; ctx.fillRect(0, 0, W, H);
        if (light < 0.25 && state.status === 'playing') { ctx.strokeStyle = rgba(PAL.warn, (0.25 - light) * 3 * (0.5 + 0.5 * Math.sin(t * 7))); ctx.lineWidth = 14; ctx.strokeRect(7, 7, W - 14, H - 14); }
      } else {
        // menu backdrop: one great iris breathing in front of the loom
        const open = 2.2 + 1.6 * Math.sin(t * 0.5);
        Renderer.drawIris(ctx, 990, 380, 210, { sides: 7, id: '' }, { iris: open, blade: t * 0.35, focus: t * 0.2, focusErr: 0 }, { selected: false, ring: -1, light: 0.9, t, pulse: 0 });
        const vg = ctx.createRadialGradient(W / 2, H / 2, H * 0.4, W / 2, H / 2, W * 0.75); vg.addColorStop(0, 'rgba(4,8,14,0)'); vg.addColorStop(1, 'rgba(4,8,14,0.7)'); ctx.fillStyle = vg; ctx.fillRect(0, 0, W, H);
      }
      // level transition: an iris wipe
      if (g.wipe > 0) {
        const r = (1 - g.wipe) * 820;
        ctx.save(); ctx.fillStyle = '#04070c'; ctx.beginPath(); ctx.rect(0, 0, W, H); Renderer.polygon(ctx, W / 2, H / 2, r, 8, t * 0.6); ctx.fill('evenodd');
        if (r > 4) { ctx.strokeStyle = PAL.gold; ctx.lineWidth = 4; Renderer.polygon(ctx, W / 2, H / 2, r, 8, t * 0.6); ctx.stroke(); }
        ctx.restore();
      }
    },
  };

  // ───────────────────────── 6. GAME (controller, HUD, input, loop) ─────────────────────────
  const $ = (id) => document.getElementById(id);
  const Game = {
    screen: 'menu', level: null, state: null, anim: [], pulse: [], linkFlash: [], flash: 0, wipe: 0, wipeDir: 0, wipeThen: null,
    clock: 0, last: 0, paused: false, hold: 0, warned: false, tut: 0, scale: 1, bannerTimer: null,

    boot() {
      Store.load(); Renderer.init($('stage'));
      Game.bind(); Game.fit(); window.addEventListener('resize', Game.fit);
      Game.show('menu'); Game.refreshMenus();
      requestAnimationFrame((t) => { Game.last = t; requestAnimationFrame(Game.frame); }); // one loop for the whole session
    },

    // Responsive scaling: the 1280x720 stage is scaled to fit the window, canvas and HUD together.
    fit() {
      const s = Math.min(window.innerWidth / W, window.innerHeight / H); Game.scale = s;
      const f = $('frame'); f.style.transform = `translate(-50%, -50%) scale(${s})`;
      Renderer.resize(s);
      $('rotate').hidden = !(window.innerHeight > window.innerWidth && window.innerWidth < 700);
    },

    show(name) {
      Game.screen = name;
      for (const el of document.querySelectorAll('.screen')) el.hidden = el.id !== name;
      $('hud').hidden = !['play', 'pause', 'complete', 'gameover', 'victory'].includes(name) || !Game.state;
      $('coach').hidden = name !== 'play' || !Game.coachText;
      const first = document.querySelector(`#${name} button`); if (first && name !== 'play') first.focus({ preventScroll: true });
    },
    refreshMenus() {
      const d = Store.data;
      document.querySelectorAll('[data-level]').forEach((b) => {
        const id = Number(b.dataset.level), locked = id > d.unlocked; b.disabled = locked;
        b.querySelector('.lv-status').textContent = locked ? 'Locked: finish level 1 first' : d.stars[id] ? `${'★'.repeat(d.stars[id])}${'☆'.repeat(3 - d.stars[id])}  Completed` : 'Not yet completed';
      });
      $('snd-on').checked = d.sound.on; $('snd-music').value = Math.round(d.sound.music * 100); $('snd-sfx').value = Math.round(d.sound.sfx * 100);
      $('btn-sound').setAttribute('aria-pressed', String(d.sound.on)); $('btn-sound').textContent = d.sound.on ? 'Sound on' : 'Sound off';
    },

    // ── starting, restarting, finishing ──
    startLevel(id, instant) {
      const begin = () => {
        Game.level = LEVELS[id - 1]; Game.state = Logic.createState(Game.level);
        Game.anim = Game.state.nodes.map((n) => ({ iris: n.iris, blade: n.blade, focus: n.focus, focusErr: 0, tIris: n.iris, tBlade: n.blade, tFocus: n.focus }));
        Game.pulse = []; Game.linkFlash = []; Game.flash = 0; Game.paused = false; Game.hold = 0; Game.warned = false; Game.tut = 0;
        Game.coachText = Game.level.tutorial ? Game.level.tutorial[0].text : ''; $('coach').innerHTML = Game.coachText;
        Game.show('play'); Game.updateHud(true);
        Game.banner(`Level ${id}: ${Game.level.name}`, 'info');
      };
      if (instant) begin(); else Game.transition(begin);
    },
    restart() { if (Game.level) { Sound.play('ui'); Game.startLevel(Game.level.id, true); } }, // instant, no reload
    transition(then) { Game.wipeDir = 1; Game.wipeThen = then; },
    finish() {
      const s = Game.state, lv = Game.level, d = Store.data;
      if (s.status === 'won') {
        const stars = s.light >= 50 && s.stats.wrong === 0 ? 3 : s.light >= 25 ? 2 : 1;
        d.stars[lv.id] = Math.max(d.stars[lv.id] || 0, stars); d.unlocked = Math.max(d.unlocked, Math.min(LEVELS.length, lv.id + 1)); Store.save(); Game.refreshMenus();
        const last = lv.id === LEVELS.length, pre = last ? 'v' : 'c';
        $(`${pre}-stars`).textContent = '★'.repeat(stars) + '☆'.repeat(3 - stars);
        $(`${pre}-stats`).innerHTML = `<div><dt>Moves left</dt><dd>${s.moves}</dd></div><div><dt>Turns made</dt><dd>${s.stats.used}</dd></div><div><dt>Moves refunded</dt><dd>${s.stats.refunded}</dd></div><div><dt>Wrong captures</dt><dd>${s.stats.wrong}</dd></div><div><dt>Light left</dt><dd>${Math.round(s.light)}%</dd></div>`;
        Sound.play(last ? 'victory' : 'complete'); Game.transition(() => Game.show(last ? 'victory' : 'complete'));
      } else {
        $('go-title').textContent = s.lostReason === 'light' ? 'The light has faded' : 'Out of moves';
        $('go-text').textContent = s.lostReason === 'light'
          ? `The loft went dark with ${lv.targets.length - s.captures} silhouette${lv.targets.length - s.captures === 1 ? '' : 's'} still to capture.`
          : 'The move budget ran out before the projection matched the target.';
        Sound.play('gameover'); Game.show('gameover');
      }
    },

    // ── player actions ──
    select(i, ring) {
      const s = Game.state; if (!s || s.status !== 'playing' || Game.paused) return;
      const n = Game.level.nodes.length, ni = ((i % n) + n) % n;
      if (ni !== s.selected) { s.selected = ni; Sound.play('select'); Game.tutorial('node'); }
      if (ring !== undefined && ring !== s.ring) { s.ring = ((ring % 3) + 3) % 3; Sound.play('select'); Game.tutorial('ring'); }
      Game.updateHud();
    },
    turn(dir) {
      const s = Game.state, lv = Game.level; if (!s || s.status !== 'playing' || Game.paused || Game.hold > 0 || Game.wipeDir) return;
      const ring = RINGS[s.ring], r = Logic.adjust(s, lv, s.selected, ring, dir);
      if (r.blocked) { Sound.play('blocked'); Game.banner('Warp Thread Blocked!', 'bad'); Game.pulse[s.selected] = 1; }
      else if (r.noMoves) { Sound.play('wrong'); Game.banner('No moves left', 'bad'); }
      else if (r.ok) {
        Sound.play(ring); if (r.affected.length > 1) Sound.play('thread');
        const a = Game.anim; r.affected.forEach((j) => { const k = ring === 'iris' ? 'tIris' : ring === 'blade' ? 'tBlade' : 'tFocus'; a[j][k] += dir; Game.pulse[j] = 0.8; });
        lv.links.forEach((l, i) => { if (l.ring === ring && r.affected.length > 1 && r.affected.includes(Logic.nodeIndex(lv, l.a)) && r.affected.includes(Logic.nodeIndex(lv, l.b))) Game.linkFlash[i] = 1; });
        Game.tutorial('adjust');
      }
      Game.updateHud(); if (s.status === 'lost') Game.finish();
    },
    capture() {
      const s = Game.state, lv = Game.level; if (!s || s.status !== 'playing' || Game.paused || Game.hold > 0 || Game.wipeDir) return;
      const r = Logic.capture(s, lv);
      if (r.ok) {
        Sound.play('capture'); Sound.play('refund'); Game.flash = 1; Game.hold = r.won ? 1.5 : 1.1; // light does not fade during the capture flourish
        Game.banner('Perfect Match!', 'good'); setTimeout(() => Game.banner(r.won ? 'Level Completed!' : `Move Refunded! +${r.refund}`, 'good'), 900);
        Game.tutorial('capture');
      } else {
        Sound.play('wrong'); Game.banner(r.kind === 'focus' ? 'Focus Incorrect!' : 'Silhouette Incorrect!', 'bad');
      }
      Game.updateHud(); if (s.status === 'lost') Game.finish();
    },
    togglePause() {
      if (Game.screen === 'play' && Game.state.status === 'playing') { Game.paused = true; Sound.play('ui'); Game.show('pause'); }
      else if (Game.screen === 'pause') { Game.paused = false; Sound.play('ui'); Game.show('play'); }
    },
    tutorial(event) {
      const tut = Game.level && Game.level.tutorial; if (!tut || Game.tut >= tut.length) return;
      if (tut[Game.tut].on !== event) return;
      Game.tut++;
      if (Game.tut < tut.length) { Game.coachText = tut[Game.tut].text; $('coach').innerHTML = Game.coachText; if (tut[Game.tut].on === 'done') setTimeout(() => { if (Game.tut === tut.length - 1) { Game.coachText = ''; $('coach').hidden = true; } }, 9000); }
      else { Game.coachText = ''; $('coach').hidden = true; }
    },
    banner(text, kind) {
      const b = $('banner'); b.textContent = text; b.className = `banner banner--${kind} is-on`; b.hidden = false;
      clearTimeout(Game.bannerTimer); Game.bannerTimer = setTimeout(() => b.classList.remove('is-on'), 1500);
    },

    updateHud() {
      const s = Game.state, lv = Game.level; if (!s) return;
      const tg = Logic.target(s, lv);
      $('h-level').textContent = `Level ${lv.id}: ${lv.name}`;
      $('h-objective').textContent = s.status === 'won' ? 'All silhouettes captured' : `Capture silhouette ${Math.min(s.targetIndex + 1, lv.targets.length)} of ${lv.targets.length}: ${tg.name}`;
      $('h-moves').textContent = s.moves; $('h-moves').parentElement.classList.toggle('is-low', s.moves <= 3);
      $('h-node').textContent = `Aperture ${lv.nodes[s.selected].id}`; $('h-ring').textContent = RING_NAME[RINGS[s.ring]]; $('h-ring').style.color = RING_COLOR[RINGS[s.ring]];
      $('h-knot').hidden = !Logic.knotted(s, lv, s.selected);
    },
    updateLight() {
      const s = Game.state; if (!s) return;
      $('h-light').style.width = `${s.light}%`; $('h-lightwrap').classList.toggle('is-low', s.light < 25); $('h-lightpct').textContent = `${Math.ceil(s.light)}%`;
    },

    // ── the loop ──
    frame(now) {
      requestAnimationFrame(Game.frame);
      const dt = Math.min(0.1, (now - Game.last) / 1000); Game.last = now; Game.clock += dt;
      // iris wipe between screens (the callback may swap the level, so read the state after it)
      if (Game.wipeDir > 0) { Game.wipe = Math.min(1, Game.wipe + dt * 2.6); if (Game.wipe >= 1) { Game.wipeDir = -1; const f = Game.wipeThen; Game.wipeThen = null; if (f) f(); } }
      else if (Game.wipeDir < 0) { Game.wipe = Math.max(0, Game.wipe - dt * 2.2); if (Game.wipe <= 0) Game.wipeDir = 0; }
      const s = Game.state, lv = Game.level;
      if (s && lv) {
        if (Game.screen === 'play' && !Game.paused && Game.wipeDir === 0) {
          if (Game.hold > 0) { Game.hold -= dt; if (Game.hold <= 0 && s.status === 'won') Game.finish(); }
          else if (s.status === 'playing') {
            const ev = Logic.tick(s, lv, dt);
            if (ev.knotMoved) { Sound.play('knot'); Game.updateHud(); }
            if (s.light < 25 && !Game.warned) { Game.warned = true; Sound.play('warn'); Game.banner('Light Fading!', 'bad'); }
            if (s.light < 25 && Math.floor(Game.clock * 0.5) !== Math.floor((Game.clock - dt) * 0.5)) Sound.play('warn');
            if (s.status === 'lost') Game.finish();
          }
          Game.updateLight();
        }
        // smooth iris animation: displayed values ease toward the real ones
        const want = Logic.target(s, lv).nodes, k = Math.min(1, dt * 10);
        Game.anim.forEach((a, i) => {
          const n = s.nodes[i];
          a.iris = lerp(a.iris, n.iris, k); a.blade = lerp(a.blade, a.tBlade, k); a.focus = lerp(a.focus, a.tFocus, k);
          a.focusErr = lerp(a.focusErr, Logic.ringError(n, want[n.id], 'focus'), k);
          Game.pulse[i] = Math.max(0, (Game.pulse[i] || 0) - dt * 2.2);
        });
        Game.linkFlash = Game.linkFlash.map((v) => Math.max(0, (v || 0) - dt * 2));
        Game.flash = Math.max(0, Game.flash - dt * 1.6);
      }
      Renderer.render(Game);
    },

    // ── input ──
    bind() {
      const on = (id, fn) => $(id).addEventListener('click', () => { Sound.unlock(); Sound.play('ui'); fn(); });
      on('m-play', () => Game.startLevel(Math.min(Store.data.unlocked, LEVELS.length) === 2 && !Store.data.stars[2] ? 2 : 1));
      on('m-levels', () => Game.show('levels')); on('m-how', () => Game.show('howto')); on('m-sound', () => Game.show('sound'));
      document.querySelectorAll('[data-back]').forEach((b) => b.addEventListener('click', () => { Sound.play('ui'); Game.show(Game.state && Game.paused ? 'pause' : 'menu'); }));
      document.querySelectorAll('[data-level]').forEach((b) => b.addEventListener('click', () => { Sound.unlock(); Sound.play('ui'); Game.startLevel(Number(b.dataset.level)); }));
      document.querySelectorAll('[data-menu]').forEach((b) => b.addEventListener('click', () => { Sound.play('ui'); Game.transition(() => { Game.state = null; Game.level = null; Game.paused = false; Game.show('menu'); }); }));
      document.querySelectorAll('[data-restart]').forEach((b) => b.addEventListener('click', () => Game.restart()));
      on('p-resume', () => Game.togglePause()); on('p-how', () => Game.show('howto')); on('p-sound', () => Game.show('sound'));
      on('c-next', () => Game.startLevel(Game.level.id + 1)); on('v-again', () => Game.startLevel(1));
      on('btn-capture', () => Game.capture()); on('btn-back', () => Game.turn(-1)); on('btn-fwd', () => Game.turn(1));
      on('btn-pause', () => Game.togglePause());
      on('btn-sound', () => { Store.data.sound.on = !Store.data.sound.on; Store.save(); Sound.apply(); Game.refreshMenus(); });
      $('snd-on').addEventListener('change', (e) => { Store.data.sound.on = e.target.checked; Store.save(); Sound.unlock(); Sound.apply(); Game.refreshMenus(); Sound.play('ui'); });
      $('snd-music').addEventListener('input', (e) => { Store.data.sound.music = e.target.value / 100; Store.save(); Sound.unlock(); Sound.apply(); });
      $('snd-sfx').addEventListener('input', (e) => { Store.data.sound.sfx = e.target.value / 100; Store.save(); Sound.unlock(); Sound.apply(); Sound.play('iris'); });

      window.addEventListener('keydown', (e) => {
        if (e.target.tagName === 'INPUT') return;
        Sound.unlock();
        const k = e.code, s = Game.state;
        if (k === 'Escape') { e.preventDefault(); if (Game.screen === 'play' || Game.screen === 'pause') Game.togglePause(); else if (['levels', 'howto', 'sound'].includes(Game.screen)) Game.show(s && Game.paused ? 'pause' : 'menu'); return; }
        if (k === 'KeyR' && s && ['play', 'pause', 'gameover'].includes(Game.screen)) { e.preventDefault(); Game.restart(); return; }
        if (Game.screen !== 'play' || !s) return;
        if (['Space', 'Enter', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(k)) e.preventDefault();
        if (e.repeat && k !== 'Space') return;
        if (k === 'ArrowLeft' || k === 'KeyA') Game.select(s.selected - 1);
        else if (k === 'ArrowRight' || k === 'KeyD' || k === 'KeyE') Game.select(s.selected + 1);
        else if (k === 'ArrowUp' || k === 'KeyW') Game.select(s.selected, s.ring + 1);
        else if (k === 'ArrowDown' || k === 'KeyS') Game.select(s.selected, s.ring - 1);
        else if (k === 'Space') { if (!e.repeat) Game.turn(e.shiftKey ? -1 : 1); }
        else if (k === 'Enter' || k === 'NumpadEnter') Game.capture();
      });

      // Mouse / touch on the canvas: hit-test apertures and their rings.
      const canvas = $('stage');
      const hit = (e) => {
        const r = canvas.getBoundingClientRect(), x = ((e.clientX - r.left) / r.width) * W, y = ((e.clientY - r.top) / r.height) * H, lv = Game.level;
        if (!lv) return null;
        for (let i = 0; i < lv.nodes.length; i++) {
          const p = Renderer.nodePos(lv, i), d = Math.hypot(x - p.x, y - p.y) / lv.radius;
          if (d <= 1.04) return { node: i, ring: d < 0.56 ? 0 : d < 0.785 ? 1 : 2 };
        }
        return null;
      };
      const act = (e, dir) => {
        Sound.unlock(); if (Game.screen !== 'play' || !Game.state) return;
        const h = hit(e); if (!h) return; e.preventDefault();
        const s = Game.state;
        if (h.node === s.selected && h.ring === s.ring) Game.turn(dir); // clicking the chosen ring turns it
        else Game.select(h.node, h.ring);                               // otherwise the click selects
      };
      canvas.addEventListener('click', (e) => act(e, 1));
      canvas.addEventListener('contextmenu', (e) => { e.preventDefault(); act(e, -1); });
      canvas.addEventListener('mousemove', (e) => { canvas.style.cursor = Game.screen === 'play' && hit(e) ? 'pointer' : 'default'; });
      document.addEventListener('visibilitychange', () => { if (document.hidden && Game.screen === 'play' && Game.state && Game.state.status === 'playing') Game.togglePause(); });
    },
  };

  window.LoomAperture = { Game, Logic, LEVELS, Store }; // handy for debugging in the console
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', Game.boot); else Game.boot();
})();
