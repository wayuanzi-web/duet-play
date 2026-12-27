// 對位防線 — 規則核心。固定 60Hz、一拍 30 格、一小節 16 拍（8 秒）。沒有亂數、不讀時間，同輸入必同結果。
(function (root) {
  'use strict';
  var W = 360, H = 440, TPB = 30, BEATS = 16, BAR = TPB * BEATS;
  var AMMO = 8, RANGE = 200, CONE = 0.87, SPEED = 5, ESPEED = 1.25, BASE = 12;
  // 敵人走的固定路線：從上方進來，彎三次，走到下方的基地
  var PATH = [[60, -20], [60, 75], [300, 75], [300, 185], [60, 185], [60, 295], [300, 295], [300, 385], [180, 385], [180, 425]];
  var SEG = [], TOTAL = 0;
  for (var i = 1; i < PATH.length; i++) {
    var dx = PATH[i][0] - PATH[i - 1][0], dy = PATH[i][1] - PATH[i - 1][1], L = Math.sqrt(dx * dx + dy * dy);
    SEG.push({ x: PATH[i - 1][0], y: PATH[i - 1][1], ux: dx / L, uy: dy / L, a: TOTAL, len: L }); TOTAL += L;
  }
  function at(d) {
    for (var i = 0; i < SEG.length; i++) if (d <= SEG[i].a + SEG[i].len || i === SEG.length - 1) {
      var s = SEG[i], k = d - s.a; return { x: s.x + s.ux * k, y: s.y + s.uy * k };
    }
  }
  // 每一波：幾小節、開幾個分身槽、小兵與盾兵在第幾拍進場（每小節都一樣，所以分身可以對拍編排）
  var WAVES = [
    { bars: 2, slots: 1, ammo: 99, m: [0, 4, 8, 12], s: [] },
    { bars: 4, slots: 2, ammo: AMMO, m: [1, 5], s: [10], calm: true },
    { bars: 5, slots: 3, ammo: AMMO, m: [0, 1, 2, 3], s: [10] },
    { bars: 5, slots: 4, ammo: AMMO, m: [4, 5, 12, 13], s: [0, 8] },
    { bars: 6, slots: 4, ammo: AMMO, m: [2, 3, 4, 13, 14], s: [0, 8, 11] }
  ];

  // 困難：通關普通後才開。前兩波一樣，第三波起盾兵變多、小兵成串
  var HARD = WAVES.slice(0, 2).concat([
    { bars: 5, slots: 3, ammo: AMMO, m: [0, 1, 2, 3, 6, 7], s: [10, 13] },
    { bars: 5, slots: 4, ammo: AMMO, m: [2, 3, 4, 5, 10, 11, 12, 13], s: [0, 7, 15] },
    { bars: 6, slots: 4, ammo: AMMO, m: [2, 3, 4, 5, 10, 11, 12, 13, 14], s: [0, 1, 7, 8, 15] }
  ]);
  function waves(G) { return G.hard ? HARD : WAVES; }

  function create(wave, hard) {
    var G = { hard: !!hard, t: 0, wave: wave || 0, wbar: 0, slots: [null, null, null, null], redo: -1, recTo: -1, rec: null,
      live: { x: 180, y: 240, fx: 0, fy: -1, ammo: 0, out: false, held: false }, enemies: [], nid: 1, base: BASE,
      over: false, win: false, ev: [], stat: { kills: 0, leaks: 0, unison: 0, liveUnison: 0, firstLive: 0, redo: 0, clang: 0, hurt: 0 } };
    startBar(G); return G;
  }
  function W_(G) { return waves(G)[G.wave]; }
  function blank(G) { return { p: [], shot: [], n: 0 }; }

  function startBar(G) {
    var w = W_(G);
    G.live.ammo = w.ammo; G.live.out = false; G.recTo = -1;
    if (G.redo >= 0 && G.redo < w.slots) { G.recTo = G.redo; G.slots[G.redo] = null; G.stat.redo++; }
    else for (var i = 0; i < w.slots; i++) if (!G.slots[i]) { G.recTo = i; break; }
    G.redo = -1; G.rec = blank(G);
    G.ev.push({ k: 'bar', rec: G.recTo });
  }
  // 第二波送一個示範分身：站在第一段路下方，盾兵經過時固定連打三拍，玩家只要從旁邊一起打
  function coach() {
    var r = { p: [], shot: [], n: 3, coach: true }; for (var i = 0; i < BAR; i++) r.p.push([180, 165, 0, -1]);
    r.shot[15] = r.shot[0] = r.shot[1] = true; return r;
  }
  function endBar(G) {
    // 一發都沒打的小節不留，下一小節同一槽再錄
    if (G.recTo >= 0 && G.rec.n > 0) { G.slots[G.recTo] = G.rec; G.ev.push({ k: 'saved', slot: G.recTo }); }
    if (G.wbar + 1 < W_(G).bars) G.wbar++;
    else if (G.wave + 1 < WAVES.length) {
      G.wave++; G.wbar = 0;
      if (G.wave === 1) G.slots = [coach(), null, null, null];      // 不限彈藥時錄的分身不帶過來
      G.ev.push({ k: 'wave', wave: G.wave });
    } else G.wbar++;                                             // 最後一波出完兵，打到場上清空
  }

  // 從 (x,y) 朝 (fx,fy) 看出去，範圍與角度內最近的敵人
  function aim(G, v) {
    var best = null, bs = 1e9;
    for (var i = 0; i < G.enemies.length; i++) {
      var e = G.enemies[i], dx = e.x - v.x, dy = e.y - v.y, d = Math.sqrt(dx * dx + dy * dy);
      if (e.y < 0 || d > RANGE || d < 1) continue;
      var c = (dx * v.fx + dy * v.fy) / d; if (c < CONE) continue;
      var sc = d * (1 + 6 * (1 - c)) * (e.sh && e.crack > G.t - TPB * 2 ? 0.4 : 1);   // 優先瞄裂開的盾
      if (sc < bs) { bs = sc; best = e; }
    }
    return best;
  }
  function voiceAt(rec, k) { var p = rec.p[Math.min(k, rec.p.length - 1)]; return { x: p[0], y: p[1], fx: p[2], fy: p[3] }; }

  // 同一拍打中同一隻的光束，方向要夠不一樣（約 20 度以上）才各算一道；疊在一起的只算一道。
  // 盾兵被單獨打中時，盾會裂開一拍：下一拍從別的方向補上也算
  function distinct(hs, old, keep) {
    var dirs = (old || []).slice();
    hs.forEach(function (s) {
      var dx = s.e.x - s.p.x, dy = s.e.y - s.p.y, d = Math.sqrt(dx * dx + dy * dy) || 1; dx /= d; dy /= d;
      if (dirs.every(function (q) { return q[0] * dx + q[1] * dy < 0.94; })) dirs.push([dx, dy]);
    });
    if (keep) keep.push.apply(keep, dirs);
    return dirs.length;
  }

  // input: { held, x, y }：手指按著時本尊要去的位置
  function step(G, input) {
    G.ev = [];
    if (G.over) return G;
    var k = G.t % BAR, L = G.live, i, e;
    if (k === 0 && G.t > 0) { endBar(G); startBar(G); }
    var w = W_(G), beat = k / TPB, isBeat = k % TPB === 0;

    // 出兵：鎖在小節的拍子上
    if (isBeat && G.wbar < w.bars) {
      if (w.m.indexOf(beat) >= 0) G.enemies.push({ id: G.nid++, d: 0, hp: 1, sh: false, x: PATH[0][0], y: PATH[0][1] });
      if (w.s.indexOf(beat) >= 0 && !(w.calm && G.wbar === 0)) G.enemies.push({ id: G.nid++, d: 0, hp: 3, sh: true, x: PATH[0][0], y: PATH[0][1] });
    }
    // 敵人前進
    for (i = G.enemies.length - 1; i >= 0; i--) {
      e = G.enemies[i]; e.d += ESPEED; var q = at(e.d); e.x = q.x; e.y = q.y;
      if (e.d >= TOTAL) { G.enemies.splice(i, 1); G.base -= e.sh ? 2 : 1; G.stat.leaks++; G.ev.push({ k: 'leak', x: e.x, y: e.y }); }
    }
    // 本尊移動；面向＝移動方向
    L.held = !!(input && input.held);
    if (L.held) {
      var tx = Math.max(14, Math.min(W - 14, input.x)), ty = Math.max(14, Math.min(H - 14, input.y));
      var mx = tx - L.x, my = ty - L.y, md = Math.sqrt(mx * mx + my * my);
      if (md > 0.01) {
        var s = Math.min(1, SPEED / md); L.x += mx * s; L.y += my * s;
        var mv = Math.min(md, SPEED), f = Math.min(1, mv * 0.16), nx = L.fx * (1 - f) + mx / md * f, ny = L.fy * (1 - f) + my / md * f, nn = Math.sqrt(nx * nx + ny * ny);
        if (nn > 0.05) { L.fx = nx / nn; L.fy = ny / nn; } else { L.fx = mx / md; L.fy = my / md; }
      }
    }
    // 碰到敵人：這一小節剩下的拍子都變休止
    if (!L.out) for (i = 0; i < G.enemies.length; i++) {
      e = G.enemies[i]; var ax = e.x - L.x, ay = e.y - L.y;
      if (ax * ax + ay * ay < 22 * 22) { L.out = true; G.stat.hurt++; G.ev.push({ k: 'hurt', x: L.x, y: L.y }); break; }
    }
    // 拍點：所有聲部同時出手，再一起結算
    if (isBeat) {
      var hits = {}, shots = [], cnt = {};
      for (i = 0; i < 4; i++) if (G.slots[i] && G.slots[i].shot[beat]) { var v = voiceAt(G.slots[i], k); shots.push({ v: i, p: v, e: aim(G, v) }); }
      if (L.held && !L.out && L.ammo > 0) {
        var t = aim(G, L);
        if (t) { L.ammo--; G.rec.shot[beat] = true; G.rec.n++; shots.push({ v: 4, p: { x: L.x, y: L.y, fx: L.fx, fy: L.fy }, e: t }); }   // 沒對準敵人就不出手、不耗彈
      }
      shots.forEach(function (s) { if (s.e) (hits[s.e.id] = hits[s.e.id] || []).push(s); });
      for (var h in hits) { var he = hits[h][0].e, live = he.sh && he.crack === G.t - TPB; cnt[h] = distinct(hits[h], live ? he.dirs : null); }
      shots.forEach(function (s) {
        var n = s.e ? cnt[s.e.id] : 0;
        G.ev.push({ k: 'shot', v: s.v, x: s.p.x, y: s.p.y, tx: s.e ? s.e.x : s.p.x + s.p.fx * 90, ty: s.e ? s.e.y : s.p.y + s.p.fy * 90, n: n });
      });
      for (var id in hits) {
        var hs = hits[id]; e = hs[0].e; var n = cnt[id];
        if (n > 1) {
          var lv = hs.some(function (s) { return s.v === 4; });
          G.stat.unison++; if (lv) { G.stat.liveUnison++; if (!G.stat.firstLive) G.stat.firstLive = G.t; }
          G.ev.push({ k: 'unison', n: n, x: e.x, y: e.y, live: lv, shield: e.sh });
        }
        if (e.sh && n < 2) { G.stat.clang++; e.crack = G.t; e.dirs = []; distinct(hs, null, e.dirs); G.ev.push({ k: 'clang', x: e.x, y: e.y }); continue; }
        e.hp -= n * n;
        if (e.hp <= 0) { G.enemies.splice(G.enemies.indexOf(e), 1); G.stat.kills++; G.ev.push({ k: 'kill', x: e.x, y: e.y, sh: e.sh }); }
      }
    }
    G.rec.p.push([L.x, L.y, L.fx, L.fy]);
    G.t++;
    if (G.base <= 0) { G.base = 0; G.over = true; G.ev.push({ k: 'lose' }); }
    else if (G.wave === WAVES.length - 1 && G.wbar >= w.bars && !G.enemies.length) { G.over = true; G.win = true; G.ev.push({ k: 'win' }); }
    return G;
  }

  var api = { W: W, H: H, TPB: TPB, BEATS: BEATS, BAR: BAR, AMMO: AMMO, RANGE: RANGE, PATH: PATH, WAVES: WAVES, waves: waves, BASE: BASE, create: create, step: step, aim: aim, voiceAt: voiceAt };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.DC = api;
})(typeof self !== 'undefined' ? self : this);
