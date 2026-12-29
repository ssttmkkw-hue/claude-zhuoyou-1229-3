/* 规则引擎：纯函数式数据 + 少量状态推进，无 DOM 依赖，浏览器与 node 共用。 */
(function (root) {
  'use strict';
  var MAX_TURNS = 300; // 每个行动回合必有一划或一罚：5 人最多 5×(44+4)=240 回合
  var NEED = 5, LAST = 10, MAX_PEN = 4;
  var ASC = [true, true, false, false]; // 红、黄升序；绿、蓝降序
  var NAMES = ['你', '阿椒', '老灶', '小满', '阿盐'];

  function num(r, i) { return ASC[r] ? i + 2 : 12 - i; }
  function idx(r, n) { return ASC[r] ? n - 2 : 12 - n; }
  function tri(n) { return n * (n + 1) / 2; }

  function rng(text) {
    var h = 2166136261;
    for (var i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
    h >>>= 0;
    return function () {
      h = (h + 0x6D2B79F5) | 0;
      var t = Math.imul(h ^ (h >>> 15), 1 | h);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function die(r) { return 1 + Math.floor(r() * 6); }

  var cache = { seed: null, rolls: null };
  /* 整局骰子只由种子决定：[白, 白, 红, 黄, 绿, 蓝] */
  function rollsFor(seed) {
    if (cache.seed !== seed) {
      var r = rng('dice:' + seed), out = [];
      for (var t = 0; t < MAX_TURNS; t++) {
        var d = [];
        for (var k = 0; k < 6; k++) d.push(die(r));
        out.push(d);
      }
      cache = { seed: seed, rolls: out };
    }
    return cache.rolls;
  }
  /* 依次掷骰，第一个掷出 6 的人先手 */
  function starter(seed, count) {
    var r = rng('start:' + seed), p = 0;
    while (die(r) !== 6) p = (p + 1) % count;
    return p;
  }

  /* 名字最多 4 字，去掉标记符号；空名或重名改用默认名 */
  function humanNames(n, given) {
    var out = [];
    if (n === 1) return ['你'];
    for (var p = 0; p < n; p++) {
      var t = Array.from(String((given && given[p]) || '').replace(/[<>&"'`\s]/g, '')).slice(0, 4).join('');
      out.push(t && out.indexOf(t) < 0 && NAMES.indexOf(t) < 0 ? t : '玩家' + (p + 1));
    }
    return out.map(function (t, p) { return out.indexOf(t) === p ? t : (p + 1) + '号'; });
  }

  function newGame(o) {
    var humans = Math.max(1, Math.min(5, o.humans || 1));
    var bots = Math.max(humans === 1 ? 1 : 0, Math.min(5 - humans, o.opponents || 0));
    var count = humans + bots, names = humanNames(humans, o.names), players = [];
    for (var p = 0; p < count; p++) {
      players.push({ name: p < humans ? names[p] : NAMES[p - humans + 1], bot: p >= humans, rows: [[], [], [], []], lock: [false, false, false, false], pen: 0 });
    }
    var seed = String(o.seed), first = starter(seed, count);
    return {
      v: 1, seed: seed, level: o.level === 'easy' || o.level === 'hard' ? o.level : 'normal', players: players,
      first: first, active: first, turn: 0, phase: 'ready', dice: null,
      locked: [false, false, false, false], marked: false, events: [], end: null, recorded: false,
      seat: first < humans ? first : 0, handoff: false, queue: [], picks: []
    };
  }

  function lastIdx(pl, r) { var a = pl.rows[r]; return a.length ? a[a.length - 1] : -1; }
  function count(pl, r) { return pl.rows[r].length + (pl.lock[r] ? 1 : 0); }
  function rowScore(pl, r) { return tri(count(pl, r)); }
  function score(pl) {
    return rowScore(pl, 0) + rowScore(pl, 1) + rowScore(pl, 2) + rowScore(pl, 3) - 5 * pl.pen;
  }
  /* 不能划的原因；可划返回空串 */
  function why(s, p, r, n) {
    var pl = s.players[p], i = idx(r, n);
    if (s.locked[r]) return 'locked';
    if (i <= lastIdx(pl, r)) return 'passed';
    if (i === LAST && pl.rows[r].length < NEED) return 'need5';
    return '';
  }
  function whiteOptions(s, p) {
    var n = s.dice[0] + s.dice[1], out = [];
    for (var r = 0; r < 4; r++) if (!why(s, p, r, n)) out.push({ r: r, n: n });
    return out;
  }
  function colorOptions(s, p) {
    var out = [];
    for (var r = 0; r < 4; r++) {
      for (var w = 0; w < 2; w++) {
        if (w && s.dice[0] === s.dice[1]) break;
        var n = s.dice[w] + s.dice[2 + r];
        if (!why(s, p, r, n)) out.push({ r: r, n: n });
      }
    }
    return out;
  }
  function has(list, c) { return list.some(function (o) { return o.r === c.r && o.n === c.n; }); }

  function mark(s, p, c, kind) {
    var pl = s.players[p], i = idx(c.r, c.n);
    pl.rows[c.r].push(i);
    if (i === LAST) pl.lock[c.r] = true;
    s.events.push({ p: p, kind: kind, r: c.r, n: c.n, lock: i === LAST });
  }
  function closeRows(s) {
    s.players.forEach(function (pl) { pl.lock.forEach(function (l, r) { if (l) s.locked[r] = true; }); });
    if (s.locked.filter(Boolean).length >= 2) { s.phase = 'over'; s.end = 'locks'; return true; }
    return false;
  }

  function roll(s) {
    if (s.phase !== 'ready') return false;
    s.dice = rollsFor(s.seed)[s.turn].slice();
    s.phase = 'white'; s.marked = false; s.events = [];
    openWhite(s);
    return true;
  }

  /* ---------- 同机多人：seat 是正拿着手机的真人 ---------- */
  function humanCount(s) { return s.players.filter(function (p) { return !p.bot; }).length; }
  function passTo(s, p) { s.handoff = p !== s.seat; s.seat = p; }
  /* 白骰依次决定、一起公开。拿手机的人先选，行动玩家最后选并接着用彩骰，传递次数最少。
     多人局里无格可划的人不必接手机。 */
  function openWhite(s) {
    var n = s.players.length, many = humanCount(s) > 1, q = [];
    function add(p) { if (!s.players[p].bot && (!many || whiteOptions(s, p).length)) q.push(p); }
    for (var k = 0; k < n; k++) if ((s.seat + k) % n !== s.active) add((s.seat + k) % n);
    add(s.active);
    s.queue = q.length ? q : [s.seat];
    s.picks = s.players.map(function () { return null; });
    passTo(s, s.queue[0]);
  }
  /* 记下当前真人的白骰决定，不改盘面。queue 清空后再 resolveWhite */
  function submitWhite(s, c) {
    if (s.phase !== 'white' || s.handoff || !s.queue.length) return false;
    if (c && !has(whiteOptions(s, s.seat), c)) return false;
    s.picks[s.seat] = c || null;
    s.queue.shift();
    if (s.queue.length) passTo(s, s.queue[0]);
    return true;
  }
  /* 补上旧存档没有的字段 */
  function upgrade(s) {
    if (!s.queue) { s.seat = 0; s.handoff = false; s.queue = s.phase === 'white' ? [0] : []; s.picks = s.players.map(function () { return null; }); }
    return s;
  }
  /* 行动一：所有人同时决定。picks[p] 为 {r,n} 或 null；全部按行动前的盘面校验 */
  function resolveWhite(s, picks) {
    if (s.phase !== 'white') return false;
    var ok = picks.length === s.players.length && picks.every(function (c, p) { return !c || has(whiteOptions(s, p), c); });
    if (!ok) return false;
    picks.forEach(function (c, p) { if (c) mark(s, p, c, 'white'); });
    s.marked = !!picks[s.active];
    if (!closeRows(s)) { s.phase = 'color'; if (!s.players[s.active].bot) passTo(s, s.active); }
    return true;
  }
  /* 行动二：仅行动玩家。两次都没划则记罚 */
  function resolveColor(s, c) {
    if (s.phase !== 'color') return false;
    if (c && !has(colorOptions(s, s.active), c)) return false;
    if (c) mark(s, s.active, c, 'color');
    else if (!s.marked) {
      s.players[s.active].pen++;
      s.events.push({ p: s.active, kind: 'pen' });
      if (s.players[s.active].pen >= MAX_PEN) { s.phase = 'over'; s.end = 'penalty'; return true; }
    }
    if (closeRows(s)) return true;
    s.turn++;
    s.active = (s.active + 1) % s.players.length;
    s.phase = 'ready';
    return true;
  }

  function ranking(s) {
    var t = s.players.map(score);
    return t.map(function (v, p) {
      return { p: p, score: v, rank: 1 + t.filter(function (x) { return x > v; }).length };
    }).sort(function (a, b) { return a.rank - b.rank || a.p - b.p; });
  }

  var api = {
    NEED: NEED, LAST: LAST, MAX_PEN: MAX_PEN, ASC: ASC, MAX_TURNS: MAX_TURNS, num: num, idx: idx, tri: tri,
    rollsFor: rollsFor, starter: starter, newGame: newGame, lastIdx: lastIdx, count: count, rowScore: rowScore,
    score: score, why: why, whiteOptions: whiteOptions, colorOptions: colorOptions, roll: roll,
    humanCount: humanCount, submitWhite: submitWhite, upgrade: upgrade,
    resolveWhite: resolveWhite, resolveColor: resolveColor, ranking: ranking
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Engine = api;
})(this);
