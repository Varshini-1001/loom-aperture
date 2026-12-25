// Rule tests for Loom Aperture. Runs the real game logic from game.js in Node (no browser).
//   node tests/logic.test.js
const { Logic, LEVELS } = require('../game.js');
let failed = 0;
const ok = (name, cond, extra = '') => { if (!cond) failed++; console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${extra ? `  (${extra})` : ''}`); };
const [L1, L2] = LEVELS;
const noKnots = (lv) => ({ ...lv, knots: [] });
const set = (s, lv, nodes) => s.nodes.forEach((n) => Object.assign(n, nodes[n.id]));
const idx = (lv, id) => lv.nodes.findIndex((n) => n.id === id);

{ // move budget
  const s = Logic.createState(L1);
  ok('level starts with its fixed move budget and full light', s.moves === 22 && s.light === 100);
  const r = Logic.adjust(s, L1, 0, 'iris', 1);
  ok('a valid turn changes the ring and costs exactly one move', r.ok && s.nodes[0].iris === 2 && s.moves === 21 && s.stats.used === 1);
  Logic.adjust(s, L1, 0, 'iris', -1);
  ok('turning back also costs one move', s.nodes[0].iris === 1 && s.moves === 20);
  for (let i = 0; i < 4; i++) Logic.adjust(s, L1, 1, 'blade', 1);
  ok('rings wrap around (4 blade steps return to the start)', s.nodes[1].blade === 0 && s.moves === 16);
  ok('level 1 has no links: other apertures are untouched', s.nodes[0].blade === 0);
}
{ // exact match and refunds
  const s = Logic.createState(L1); const before = s.moves;
  const wrong = Logic.capture(s, L1);
  ok('incorrect capture: no refund, costs one move, target unchanged', !wrong.ok && s.moves === before - 1 && s.targetIndex === 0 && s.stats.refunded === 0);
  set(s, L1, L1.targets[0].nodes); const m = s.moves;
  const good = Logic.capture(s, L1);
  ok('exact match: refunds the level\'s moves and advances to the next silhouette', good.ok && s.moves === m + L1.refund && s.targetIndex === 1 && s.captures === 1);
  set(s, L1, L1.targets[1].nodes); s.nodes[0].focus = 3;
  ok('right shape but wrong focus is reported as a focus error, not a match', Logic.mismatch(s, L1) === 'focus' && !Logic.capture(s, L1).ok);
  s.nodes[0].focus = 2; s.nodes[1].blade = 2;
  ok('wrong blade angle is a silhouette error', Logic.mismatch(s, L1) === 'shape');
  s.nodes[1].blade = 1; Logic.capture(s, L1); set(s, L1, L1.targets[2].nodes);
  const last = Logic.capture(s, L1);
  ok('capturing every silhouette wins the level', last.won && s.status === 'won' && s.captures === 3);
}
{ // failure conditions
  let s = Logic.createState(L1); s.moves = 1; Logic.adjust(s, L1, 0, 'blade', 1);
  ok('running out of moves without a match loses', s.status === 'lost' && s.lostReason === 'moves');
  s = Logic.createState(L1); set(s, L1, L1.targets[0].nodes); s.nodes[0].iris = 2; s.moves = 1; Logic.adjust(s, L1, 0, 'iris', 1);
  ok('the last move may complete a match: capture is still allowed at 0 moves', s.status === 'playing' && s.moves === 0 && Logic.capture(s, L1).ok && s.moves === L1.refund);
  s = Logic.createState(L1); s.moves = 1; Logic.capture(s, L1);
  ok('a wrong capture on the last move loses', s.status === 'lost' && s.lostReason === 'moves');
  s = Logic.createState(L1); Logic.tick(s, L1, 30);
  ok('level 1 light waits for the first move (tutorial grace)', s.light === 100);
  Logic.adjust(s, L1, 0, 'iris', 1); Logic.tick(s, L1, L1.lightSeconds / 2);
  ok('light then fades continuously', Math.abs(s.light - 50) < 0.01);
  Logic.tick(s, L1, L1.lightSeconds);
  ok('light at zero loses', s.status === 'lost' && s.lostReason === 'light' && s.light === 0);
  const a = Logic.createState(L1), b = Logic.createState(L2); a.started = true; Logic.tick(a, L1, 10); Logic.tick(b, L2, 10);
  ok('level 2 light fades faster than level 1', 100 - b.light > 100 - a.light, `${(100 - a.light).toFixed(1)}% vs ${(100 - b.light).toFixed(1)}% per 10s`);
  ok('level 2 has a smaller move budget than level 1', L2.moves < L1.moves, `${L2.moves} vs ${L1.moves}`);
}
{ // links
  const lv = noKnots(L2), s = Logic.createState(lv);
  const C = idx(lv, 'C'), before = s.nodes.map((n) => n.blade), m = s.moves;
  const r = Logic.adjust(s, lv, C, 'blade', 1);
  ok('turning C\'s blades also turns linked B and D, for one move', r.affected.length === 3 && s.nodes[idx(lv, 'B')].blade === before[idx(lv, 'B')] + 1 && s.nodes[idx(lv, 'D')].blade === before[idx(lv, 'D')] + 1 && s.moves === m - 1);
  ok('links carry only their own ring: A and E blades did not move', s.nodes[idx(lv, 'A')].blade === before[idx(lv, 'A')] && s.nodes[idx(lv, 'E')].blade === before[idx(lv, 'E')]);
  const f = s.nodes.map((n) => n.focus); Logic.adjust(s, lv, C, 'focus', 1);
  ok('C has no focus link: only C\'s focus moves', s.nodes.filter((n, i) => n.focus !== f[i]).length === 1);
}
{ // warp knots
  const s = Logic.createState(L2);
  const A = idx(L2, 'A'), C = idx(L2, 'C');
  ok('a knot starts on aperture A', Logic.knotted(s, L2, A) && !Logic.knotted(s, L2, C));
  const m = s.moves, light = s.light, iris = s.nodes[A].iris;
  const r = Logic.adjust(s, L2, A, 'iris', 1);
  ok('turning a knotted aperture is blocked: no move spent, nothing turns, light is lost', r.blocked && s.moves === m && s.nodes[A].iris === iris && s.light === light - L2.knotLight && s.stats.blocked === 1);
  const cIris = s.nodes[C].iris; Logic.adjust(s, L2, C, 'iris', 1);
  ok('a knotted aperture ignores its link (C turns, knotted A does not follow)', s.nodes[C].iris === cIris + 1 && s.nodes[A].iris === iris);
  Logic.tick(s, L2, L2.knots[0].dwell + 0.01);
  ok('knots travel: after its dwell the knot leaves A for C', !Logic.knotted(s, L2, A) && Logic.knotted(s, L2, C));
  let free = 0; const probe = Logic.createState(L2); for (let i = 0; i < 400; i++) { Logic.tick(probe, L2, 0.1); if (!L2.nodes.some((_, j) => Logic.knotted(probe, L2, j))) free++; }
  ok('knots rest on the frame at times, leaving every aperture free', free > 0, `${Math.round(free / 4)}% of the time`);
  ok('once the knot has gone, A can be turned again', Logic.adjust(s, L2, A, 'iris', 1).ok);
}
{ // closed apertures and solvability
  const lv = noKnots(L2), s = Logic.createState(lv); s.targetIndex = 2; set(s, lv, lv.targets[2].nodes);
  s.nodes[idx(lv, 'A')].blade = 3; s.nodes[idx(lv, 'A')].focus = 1;
  ok('a closed aperture casts nothing, so its blade and focus do not matter', lv.targets[2].nodes.A.iris === 0 && Logic.matches(s, lv));
  for (const L of LEVELS) {
    let nodes = L.nodes.map((n) => ({ id: n.id, ...L.start[n.id] })), moves = L.moves; const costs = []; let fits = true;
    for (const t of L.targets) {
      const c = Logic.solve(L, nodes, t.nodes); costs.push(c); if (c < 0 || c > moves) fits = false;
      moves = moves - c + L.refund; nodes = L.nodes.map((n) => ({ id: n.id, ...t.nodes[n.id] }));
    }
    ok(`level ${L.id} is solvable inside its budget (fewest turns per silhouette: ${costs.join(', ')})`, fits, `${moves} moves to spare with perfect play`);
  }
  // play level 2 through the real rules with the solver's move counts, waiting out knots
  const st = Logic.createState(L2); let guard = 0;
  const bfs = (ring, target) => { // shortest list of [node, dir] for one ring, ignoring knots
    const m = { iris: 5, blade: 4, focus: 5 }[ring], n = L2.nodes.length, start = st.nodes.map((x) => x[ring]);
    const hit = L2.nodes.map((nd, i) => [i, ...L2.links.filter((l) => l.ring === ring && (l.a === nd.id || l.b === nd.id)).map((l) => idx(L2, l.a === nd.id ? l.b : l.a))]);
    const done = (v) => v.every((x, i) => (ring !== 'iris' && target[L2.nodes[i].id].iris === 0) || x === target[L2.nodes[i].id][ring]);
    const seen = new Map([[start.join(''), []]]); let q = [start];
    while (q.length) { const nx = []; for (const v of q) { const path = seen.get(v.join('')); if (done(v)) return path; for (let i = 0; i < n; i++) for (const d of [1, -1]) { const u = v.slice(); hit[i].forEach((j) => (u[j] = (((u[j] + d) % m) + m) % m)); if (!seen.has(u.join(''))) { seen.set(u.join(''), [...path, [i, d]]); nx.push(u); } } } q = nx; }
    return null;
  };
  while (st.status === 'playing' && guard++ < 400) {
    const target = Logic.target(st, L2).nodes;
    if (Logic.matches(st, L2)) { Logic.capture(st, L2); continue; }
    let moved = false;
    for (const ring of ['iris', 'blade', 'focus']) {
      const path = bfs(ring, target); if (!path || !path.length) continue;
      const [i, d] = path[0];
      const touched = [i, ...L2.links.filter((l) => l.ring === ring && (l.a === L2.nodes[i].id || l.b === L2.nodes[i].id)).map((l) => idx(L2, l.a === L2.nodes[i].id ? l.b : l.a))];
      if (touched.some((j) => Logic.knotted(st, L2, j))) continue; // wait for the knot to move on
      Logic.adjust(st, L2, i, ring, d); moved = true; Logic.tick(st, L2, 1.2); break;
    }
    if (!moved) Logic.tick(st, L2, 0.5);
  }
  ok('level 2 can be won under the full rules, knots included', st.status === 'won', `moves left ${st.moves}, light left ${Math.round(st.light)}%, blocked ${st.stats.blocked}, time ${Math.round(st.time)}s`);
}
console.log(failed ? `\n${failed} check(s) failed` : '\nAll checks passed');
process.exit(failed ? 1 : 0);
