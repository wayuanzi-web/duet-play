// 對位防線 — 畫面、操作、聲音、試玩紀錄。規則都在 core.js。
(function () {
  'use strict';
  var C = window.DC, $ = function (i) { return document.getElementById(i); };
  var COL = ['#ff8a6b', '#4fd1b5', '#f2c14e', '#7fb2ff', '#ffffff'], NAME = ['分身一', '分身二', '分身三', '分身四', '你'];
  var KEY = 'duet-proto-1', save = { v: 1, sound: true, seen: 0, runs: [] };
  try { var o = JSON.parse(localStorage.getItem(KEY) || 'null'); if (o && o.v === 1) save = o; } catch (e) { /* 沒有儲存空間也能玩 */ }
  function persist() { try { localStorage.setItem(KEY, JSON.stringify(save)); } catch (e) { /* 同上 */ } }
  var calm = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;

  var G, running = false, acc = 0, last = 0, freeze = 0, flash = 0, fx = [], liveRow, hint = '', started = 0, onCard = null;
  var want = { held: false, x: 180, y: 240 }, grab = null;
  var cv = $('cv'), g = cv.getContext('2d'), view = { s: 1, d: 1 };

  // ---------- 提示卡 ----------
  function card(t, b, s, go, cb) { running = false; release(); $('cT').textContent = t; $('cB').textContent = b; $('cS').textContent = s; $('cGo').textContent = go; $('cHard').hidden = true; onCard = cb; $('card').classList.add('on'); }
  $('cGo').onclick = function () { $('card').classList.remove('on'); audio(); var f = onCard; onCard = null; if (f) f(); running = true; last = 0; };
  // 困難：普通通關過一次才出現。挑了之後「再來一局」沿用同一個難度
  var hard = false;
  function beaten(h) { return save.runs.some(function (r) { return r.w && !!r.hd === !!h; }) || !!(save.beat && save.beat[h ? 1 : 0]); }
  $('cHard').onclick = function () { hard = !hard; G = C.create(0, hard); modeBtn(); };
  function modeBtn() { $('cHard').hidden = !beaten(false); $('cHard').textContent = hard ? '改玩普通' : '改玩困難'; $('cT').textContent = '對位防線' + (hard ? '（困難）' : ''); sync(); }
  function newGame() {
    G = C.create(0, hard); fx = []; flash = freeze = acc = 0; liveRow = []; want = { held: false, x: 180, y: 240 }; hint = '按住戰場拖曳：往敵人的方向拖，就會朝那邊開火';
    $('end').classList.remove('on'); buildScore(); sync();
    card('對位防線', '這裡沒有塔。按住拖曳來移動，朝敵人的方向拖就會自動開火。你每 8 秒的動作會變成一個分身，永遠重播。', '別讓敵人走到最下面。碰到敵人，這一小節剩下的時間就不能開火。', '開始', null); modeBtn();
  }
  $('pause').onclick = function () { if (!running) return; card('暫停', '', '', '繼續', null); };
  document.addEventListener('visibilitychange', function () { if (document.hidden && running) card('暫停', '', '', '繼續', null); });

  // ---------- 操作：相對拖曳，手指不會擋住自己 ----------
  function release() { want.held = false; grab = null; }
  $('stage').addEventListener('pointerdown', function (e) {
    if (!running || grab) return; e.preventDefault(); audio();
    grab = { id: e.pointerId, x: e.clientX, y: e.clientY, ox: G.live.x, oy: G.live.y }; want.held = true; want.x = G.live.x; want.y = G.live.y;
    try { $('stage').setPointerCapture(e.pointerId); } catch (x) { /* 舊瀏覽器 */ }
  });
  $('stage').addEventListener('pointermove', function (e) {
    if (!grab || e.pointerId !== grab.id) return; var k = 1.25 / view.s;
    want.x = grab.ox + (e.clientX - grab.x) * k; want.y = grab.oy + (e.clientY - grab.y) * k;
    // 拖出邊界時把起點跟著移，回頭才不會有空轉
    var cx = Math.max(14, Math.min(C.W - 14, want.x)), cy = Math.max(14, Math.min(C.H - 14, want.y)); grab.ox += cx - want.x; grab.oy += cy - want.y; want.x = cx; want.y = cy;
  });
  ['pointerup', 'pointercancel'].forEach(function (n) { $('stage').addEventListener(n, function (e) { if (grab && e.pointerId === grab.id) release(); }); });

  // ---------- 譜 ----------
  var cells = [];
  function buildScore() {
    var box = $('score'); box.innerHTML = ''; cells = [];
    for (var r = 0; r < 5; r++) (function (r) {
      var b = document.createElement(r < 4 ? 'button' : 'div'); b.className = 'row'; b.id = 'r' + r; b.style.setProperty('--c', COL[r]);
      if (r < 4) { b.type = 'button'; b.onclick = function () { redo(r); }; }
      b.innerHTML = '<span class="nm"></span><span class="cells">' + new Array(17).join('<i></i>') + '</span>'; box.appendChild(b); cells.push(b.querySelectorAll('i'));
    })(r);
  }
  function redo(r) { if (!running || !G.slots[r]) return; G.redo = G.redo === r ? -1 : r; hint = G.redo < 0 ? '取消重錄' : '下一小節重錄' + NAME[r]; sync(); }
  var uni = {};
  function sync() {
    var w = C.waves(G)[G.wave], k = G.t % C.BAR, now = Math.floor(k / C.TPB);
    $('wave').textContent = '第 ' + (G.wave + 1) + '／' + C.WAVES.length + ' 波' + (G.hard ? '・困難' : ''); $('base').textContent = '基地 ' + G.base; $('base').style.color = G.base < 5 ? '#ff8a8a' : ''; $('hint').textContent = hint;
    for (var r = 0; r < 5; r++) {
      var row = $('r' + r), s = r < 4 ? G.slots[r] : G.rec, lock = r < 4 && r >= w.slots, c = cells[r];
      row.className = 'row' + (lock ? ' lock' : '') + (r < 4 && G.redo === r ? ' redo' : '');
      row.firstChild.textContent = r === 4 ? (w.ammo > 50 ? '你' : '你　剩' + G.live.ammo) : lock ? '未開放' : s && s.coach && G.redo !== r ? '示範' : G.recTo === r ? '● 錄製中' : G.redo === r ? '等重錄' : s ? NAME[r] : '空';
      if (r < 4 && G.recTo === r) s = G.rec;
      for (var i = 0; i < 16; i++) c[i].className = (s && s.shot[i] ? (uni[r + '_' + i] ? 'uni' : 'on') : '') + (i === now ? ' now' : '');
    }
  }

  // ---------- 主迴圈 ----------
  function tick(t) {
    requestAnimationFrame(tick); if (!last) last = t; var dt = Math.min(0.05, (t - last) / 1000); last = t;
    flash = Math.max(0, flash - dt * 2.5); fx = fx.filter(function (f) { return (f.a -= dt / f.l) > 0; });
    if (running && !window.__duet.manual) { if (freeze > 0) freeze -= dt; else { acc += dt; while (acc >= 1 / 60 && running) { acc -= 1 / 60; one(); if (freeze > 0) break; } } }
    draw();
  }
  function one() {
    C.step(G, want); var beat = Math.floor(((G.t - 1) % C.BAR) / C.TPB);
    if ((G.t - 1) % C.TPB === 0) { if (beat % 4 === 0) tone(beat ? 82 : 110, .09, 'sine', .16); sync2 = true; }
    var toShow = null;
    G.ev.forEach(function (e) {
      if (e.k === 'shot') { fx.push({ k: 'beam', a: 1, l: .22, e: e }); note(e.v, e.y, e.n > 1); }
      if (e.k === 'unison') { flash = e.shield ? .55 : .3; if (!calm) freeze = e.shield ? .09 : .04; fx.push({ k: 'ring', a: 1, l: .5, e: e }); fx.push({ k: 'txt', a: 1, l: .9, e: e, s: e.n > 2 ? '齊奏 ×' + e.n : '齊奏' }); chord(e.n);
        G.ev.forEach(function (q) { if (q.k === 'shot' && q.n > 1) uni[(q.v === 4 && G.recTo >= 0 ? G.recTo : q.v) + '_' + beat] = uni[q.v + '_' + beat] = 1; }); }
      if (e.k === 'clang') { fx.push({ k: 'txt', a: 1, l: .5, e: e, s: '裂了' }); tone(1400, .04, 'square', .03); if (G.wave === 1) hint = '盾裂了！馬上從另一個方向補一下'; }
      if (e.k === 'kill') fx.push({ k: 'pop', a: 1, l: .4, e: e });
      if (e.k === 'leak') { flash = 0; fx.push({ k: 'txt', a: 1, l: .9, e: { x: e.x, y: e.y - 20 }, s: '漏掉' }); tone(70, .3, 'sawtooth', .1); }
      if (e.k === 'hurt') { hint = '碰到敵人：這小節不能再開火'; tone(130, .2, 'sawtooth', .08); }
      if (e.k === 'bar') { uni = keep(uni, e.rec); if (e.rec >= 0 && G.wave < 3) hint = '這 8 秒會變成' + NAME[e.rec]; else if (e.rec < 0 && G.stat.redo === 0) hint = '分身滿了。點下面任一列，可以重錄那個分身'; }
      if (e.k === 'wave') toShow = e.wave;
      if (e.k === 'win' || e.k === 'lose') finish();
    });
    if (toShow === 1) card('盾兵來了', '一道光束只能把盾打裂。盾裂開時，馬上從另一個方向再打一下就會破，這叫「齊奏」。', '中間送你一個示範分身，盾兵經過上面那段路時牠會打。你站到旁邊，朝同一隻一直按著打就行。每小節有 8 發。', '知道了', null);
    if (sync2 || G.ev.length) { sync2 = false; sync(); }
  }
  var sync2 = false;
  function keep(u, rec) { var n = {}; for (var k in u) if (k.charAt(0) !== '4' && +k.charAt(0) !== rec) n[k] = 1; return n; }

  // ---------- 結束與試玩紀錄 ----------
  function finish() {
    running = false; release(); var s = G.stat;
    if (G.win) { save.beat = save.beat || [0, 0]; save.beat[G.hard ? 1 : 0] = 1; }
    save.runs.push({ hd: G.hard ? 1 : 0, w: G.win ? 1 : 0, wave: G.wave + 1, sec: Math.round(G.t / 60), base: G.base, u: s.unison, lu: s.liveUnison, first: Math.round(s.firstLive / 60), redo: s.redo, clang: s.clang, hurt: s.hurt, ask: '' });
    if (save.runs.length > 60) save.runs.shift(); persist();
    $('eT').textContent = G.win ? (G.hard ? '困難也守住了' : '守住了，困難模式開放了') : '第 ' + (G.wave + 1) + ' 波失守';
    $('eB').textContent = '擊倒 ' + s.kills + '，漏掉 ' + s.leaks + '，齊奏 ' + s.unison + ' 次，主動重錄 ' + s.redo + ' 次。' + (!G.win && s.clang > 3 ? '有 ' + s.clang + ' 次把盾打裂了，卻沒有馬上從別的方向補一下。' : '');
    $('ask').querySelectorAll('button').forEach(function (b) { b.setAttribute('aria-pressed', 'false'); }); $('logBox').hidden = true; $('log').textContent = '複製試玩紀錄';
    setTimeout(function () { $('end').classList.add('on'); }, 700);
  }
  $('ask').onclick = function (e) { var b = e.target.closest('button'); if (!b) return; save.runs[save.runs.length - 1].ask = b.dataset.a; persist(); $('ask').querySelectorAll('button').forEach(function (x) { x.setAttribute('aria-pressed', String(x === b)); }); };
  function logText() { return '對位防線 原型試玩紀錄\n' + save.runs.map(function (r, i) { return '第' + (i + 1) + '局 ' + (r.hd ? '困難 ' : '') + (r.w ? '通關' : '第' + r.wave + '波失守') + '，' + r.sec + '秒，基地' + r.base + '，齊奏' + r.u + '（自己參與' + r.lu + '，第一次在第' + (r.first || '—') + '秒），重錄' + r.redo + '，盾打裂未破' + r.clang + '，碰敵' + r.hurt + '，自評：' + (r.ask || '沒填'); }).join('\n'); }
  $('log').onclick = function () { var t = logText(); function no() { $('logBox').hidden = false; $('logBox').value = t; $('log').textContent = '請長按文字複製'; } try { navigator.clipboard.writeText(t).then(function () { $('log').textContent = '已複製'; }, no); } catch (e) { no(); } };
  $('again').onclick = newGame;

  // ---------- 聲音：每個聲部一種音色，位置越高音越高 ----------
  var AC = null, bus, SCALE = [220, 261.6, 293.7, 329.6, 392, 440, 523.3, 587.3, 659.3, 784], TYPE = ['triangle', 'sine', 'square', 'triangle', 'sine'], VOL = [.09, .12, .03, .08, .13];
  function audio() { if (!save.sound) return; try { if (!AC) { var K = window.AudioContext || window.webkitAudioContext; AC = new K(); bus = AC.createDynamicsCompressor(); bus.connect(AC.destination); } if (AC.state !== 'running') AC.resume(); } catch (e) { AC = null; } }
  function tone(f, d, ty, v) { if (!save.sound || !AC) return; try { var o = AC.createOscillator(), a = AC.createGain(), t = AC.currentTime; o.type = ty; o.frequency.value = f; a.gain.setValueAtTime(v, t); a.gain.exponentialRampToValueAtTime(.0001, t + d); o.connect(a); a.connect(bus); o.start(t); o.stop(t + d); } catch (e) { /* 沒聲音也能玩 */ } }
  function note(v, y, u) { tone(SCALE[Math.max(0, Math.min(9, Math.floor((1 - y / C.H) * 10)))] * (v === 1 ? 2 : 1), u ? .5 : .22, TYPE[v], VOL[v]); }
  function chord(n) { [220, 329.6, 440, 554.4, 659.3].slice(0, n + 1).forEach(function (f) { tone(f, .6, 'triangle', .09); }); tone(55, .25, 'sine', .22); }
  function ss() { $('snd').textContent = '聲音：' + (save.sound ? '開' : '關'); }
  $('snd').onclick = function () { save.sound = !save.sound; persist(); ss(); audio(); };

  // ---------- 繪圖 ----------
  function resize() { var st = $('stage'), s = Math.max(.4, Math.min((st.clientWidth - 16) / C.W, st.clientHeight / C.H)); view.s = s; view.d = Math.min(3, window.devicePixelRatio || 1); cv.style.width = C.W * s + 'px'; cv.style.height = C.H * s + 'px'; cv.width = Math.round(C.W * s * view.d); cv.height = Math.round(C.H * s * view.d); }
  window.addEventListener('resize', resize); if (window.ResizeObserver) new ResizeObserver(resize).observe($('stage'));
  function ship(v, i, a) {
    g.save(); g.globalAlpha = a; g.translate(v.x, v.y); g.rotate(Math.atan2(v.fy, v.fx)); g.fillStyle = COL[i];
    g.beginPath(); g.moveTo(14, 0); g.lineTo(-9, 9); g.lineTo(-5, 0); g.lineTo(-9, -9); g.closePath(); g.fill(); g.restore();
  }
  function bracket(e, r, col, w) { g.strokeStyle = col; g.lineWidth = w; for (var q = 0; q < 4; q++) { g.beginPath(); g.arc(e.x, e.y, r, q * 1.571 + .35, q * 1.571 + 1.22); g.stroke(); } }
  function draw() {
    if (!G) return; var i, k = G.t % C.BAR, beat = Math.floor(k / C.TPB), f = (k % C.TPB) / C.TPB, nb = (beat + 1) % 16;
    g.setTransform(view.d * view.s, 0, 0, view.d * view.s, 0, 0); g.fillStyle = '#23253c'; g.fillRect(0, 0, C.W, C.H);
    g.lineJoin = g.lineCap = 'round'; g.beginPath(); C.PATH.forEach(function (p, n) { n ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]); });
    g.strokeStyle = '#30334f'; g.lineWidth = 30; g.stroke(); g.setLineDash([3, 12]); g.strokeStyle = '#4b4f78'; g.lineWidth = 2; g.stroke(); g.setLineDash([]);
    g.fillStyle = G.base < 5 ? '#ff8a8a' : '#a9abc9'; g.fillRect(150, 425, 60, 9);
    // 分身。下一拍要出手的分身會亮起一圈收縮的環，並標出牠瞄的敵人
    var marks = {};
    for (i = 0; i < 4; i++) if (G.slots[i]) {
      var v = C.voiceAt(G.slots[i], k), sh = G.slots[i].shot[nb]; ship(v, i, sh ? 1 : .55);
      if (sh) { g.strokeStyle = COL[i]; g.lineWidth = 2; g.beginPath(); g.arc(v.x, v.y, 13 + 16 * (1 - f), 0, 6.29); g.stroke(); var t = C.aim(G, C.voiceAt(G.slots[i], nb ? nb * C.TPB : 0)); if (t) (marks[t.id] = marks[t.id] || { e: t, c: [] }).c.push(COL[i]); }
    }
    var L = G.live, mine = !L.out && L.ammo > 0 ? C.aim(G, L) : null;
    // 本尊的瞄準扇形
    if (!G.over) { g.save(); g.translate(L.x, L.y); g.rotate(Math.atan2(L.fy, L.fx)); g.fillStyle = L.out ? '#ffffff08' : '#ffffff14'; g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, C.RANGE, -.515, .515); g.closePath(); g.fill(); g.restore(); }
    G.enemies.forEach(function (e) {
      if (e.sh) { g.fillStyle = '#8d3f8f'; g.beginPath(); g.arc(e.x, e.y, 12, 0, 6.29); g.fill(); g.strokeStyle = '#e9d8ff'; g.lineWidth = 3.5; g.beginPath(); for (var q = 0; q <= 6; q++) { var a = q * 1.0472; g[q ? 'lineTo' : 'moveTo'](e.x + 16 * Math.cos(a), e.y + 16 * Math.sin(a)); } g.stroke(); }
      if (e.sh && e.crack > G.t - C.TPB - 2) { g.strokeStyle = '#ffe27a'; g.lineWidth = 3; g.beginPath(); g.moveTo(e.x - 13, e.y - 11); g.lineTo(e.x - 2, e.y - 3); g.lineTo(e.x + 3, e.y + 4); g.lineTo(e.x + 13, e.y + 11); g.stroke(); g.lineWidth = 2; g.beginPath(); g.arc(e.x, e.y, 20 + 14 * (1 - (G.t - e.crack) / C.TPB), 0, 6.29); g.stroke(); }
      if (!e.sh) { g.fillStyle = '#d65b9b'; g.beginPath(); g.arc(e.x, e.y, 9, 0, 6.29); g.fill(); }
      g.fillStyle = '#191a2b'; g.fillRect(e.x - 5, e.y - 2, 3, 4); g.fillRect(e.x + 2, e.y - 2, 3, 4);
    });
    for (var id in marks) marks[id].c.forEach(function (c, n) { bracket(marks[id].e, 21 + n * 5, c, 2.5); });
    if (mine) bracket(mine, 17, marks[mine.id] ? '#ffe27a' : '#ffffffaa', marks[mine.id] ? 4 : 1.5);
    ship(L, 4, L.out ? .35 : 1); if (G.recTo >= 0 && !L.out && running) { g.fillStyle = '#ff5a5a'; g.beginPath(); g.arc(L.x, L.y - 20, 3.5, 0, 6.29); g.fill(); }
    fx.forEach(function (q) {
      var e = q.e; g.globalAlpha = Math.min(1, q.a * 1.4);
      if (q.k === 'beam') { g.strokeStyle = COL[e.v]; g.lineWidth = (e.n > 1 ? 7 : 3.5) * q.a; g.beginPath(); g.moveTo(e.x, e.y); g.lineTo(e.tx, e.ty); g.stroke(); }
      if (q.k === 'ring') { g.strokeStyle = '#ffe27a'; g.lineWidth = 6 * q.a; g.beginPath(); g.arc(e.x, e.y, 16 + 90 * (1 - q.a), 0, 6.29); g.stroke(); }
      if (q.k === 'pop') { g.fillStyle = e.sh ? '#e9d8ff' : '#d65b9b'; for (var z = 0; z < 7; z++) { var a = z * .9, r = 34 * (1 - q.a); g.fillRect(e.x + Math.cos(a) * r - 2, e.y + Math.sin(a) * r - 2, 5 * q.a, 5 * q.a); } }
      if (q.k === 'txt') { g.fillStyle = q.s.charAt(0) === '齊' ? '#ffe27a' : '#f1f0fa'; g.font = '700 ' + (q.s.charAt(0) === '齊' ? 26 : 14) + 'px sans-serif'; g.textAlign = 'center'; g.fillText(q.s, Math.max(45, Math.min(C.W - 45, e.x)), Math.max(28, e.y - 24 - 22 * (1 - q.a))); }
      g.globalAlpha = 1;
    });
    if (flash) { g.fillStyle = 'rgba(255,236,170,' + flash * (calm ? .15 : .6) + ')'; g.fillRect(0, 0, C.W, C.H); }
  }
  window.__duet = { G: function () { return G; }, set: function (w) { want.held = w.held; want.x = w.x; want.y = w.y; }, run: function (n) { while (n-- && running) one(); }, isRunning: function () { return running; }, save: function () { return save; } };
  var hot = window.claude && window.claude.hot; if (hot && hot.snapshot) hot.snapshot(function () { return save; });
  function boot(d) { if (d && d.v === 1) save = d; ss(); newGame(); resize(); requestAnimationFrame(tick); }
  if (hot && hot.ready) hot.ready(boot); else boot(null);
})();
