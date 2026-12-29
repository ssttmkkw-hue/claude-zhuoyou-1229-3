/* 电脑对手：新手、老手为启发式，掌柜在此之上做本地推演。同种子同选择必得同结果。只看公开盘面与当前骰子。 */
(function (root) {
  'use strict';
  var E = typeof module !== 'undefined' && module.exports ? require('./engine.js') : root.Engine;

  /* 一划的价值 = 底分 + 本行已有记号 - 跳过格子的代价。参数由数千局自对战选出 */
  function gain(s, pl, c) {
    var i = E.idx(c.r, c.n), lost = 0, easy = s.level === 'easy';
    if (i === E.LAST) return 15; // 锁行：末格与锁标连得两个记号
    for (var j = E.lastIdx(pl, c.r) + 1; j < i; j++) {
      lost += easy ? 1 : (6 - Math.abs(7 - E.num(c.r, j))) / 4; // 老手知道 7 附近更常掷出
    }
    return easy ? 4 - lost : 3 + 0.15 * E.count(pl, c.r) - 2 * lost;
  }
  function best(list, f, base) {
    var pick = null, val = base;
    list.forEach(function (c) { var v = f(c); if (v > val) { val = v; pick = c; } });
    return { pick: pick, val: val };
  }
  var PENALTY = -6;

  function color(s, p) {
    var pl = s.players[p];
    return best(E.colorOptions(s, p), function (c) { return gain(s, pl, c); }, s.marked ? 0 : PENALTY).pick;
  }
  function white(s, p) {
    var pl = s.players[p], opts = E.whiteOptions(s, p);
    if (p !== s.active) return best(opts, function (c) { return gain(s, pl, c); }, 0).pick;
    function follow(who, base) {
      var t = { level: s.level, dice: s.dice, locked: s.locked, players: [who] };
      return best(E.colorOptions(t, 0), function (c) { return gain(s, who, c); }, base).val;
    }
    return best(opts, function (c) { // 行动玩家把两步一起考虑
      var q = { rows: pl.rows.map(function (a) { return a.slice(); }), lock: pl.lock, pen: pl.pen };
      q.rows[c.r].push(E.idx(c.r, c.n));
      return gain(s, pl, c) + follow(q, 0);
    }, follow(pl, PENALTY)).pick;
  }

  /* ---------- 掌柜：对几个像样的选择各推演若干局，取平均结果最好的 ----------
     推演用自己的随机数，不读本局真实骰序；各选择从同一随机起点开始，比较更稳。
     为了手机上够快，盘面压成整数数组：at[p*4+r] 为最远已划格，n[p*4+r] 为记号数。 */
  var SIMS = 200, MARGIN = 0.1, EDGE = 0.05, NEAR = 4, // 局数、分差权重、偏离老手选择所需的优势、候选与常规选择的估值差上限
     COST = [0], SCORE = [];
  for (var z = 0; z <= E.LAST; z++) COST.push(COST[z] + 2 * (6 - Math.abs(5 - z)) / 4);
  for (z = 0; z <= 12; z++) SCORE.push(E.tri(z));

  function pack(s) {
    var b = { c: s.players.length, at: [], n: [], pen: [], shut: s.locked.slice(), active: s.active };
    s.players.forEach(function (pl) {
      for (var r = 0; r < 4; r++) { b.at.push(E.lastIdx(pl, r)); b.n.push(E.count(pl, r)); }
      b.pen.push(pl.pen);
    });
    return b;
  }
  function value(b, x, r, i) { // 与老手的 gain 相同；不可划返回 -99
    var a = b.at[x + r], n = b.n[x + r];
    if (b.shut[r] || i <= a || (i === E.LAST && n < E.NEED)) return -99;
    return i === E.LAST ? 15 : 3 + 0.15 * n - COST[i] + COST[a + 1];
  }
  function put(b, x, m) { var r = m >> 4, i = m & 15; b.at[x + r] = i; b.n[x + r] += i === E.LAST ? 2 : 1; }
  function at(r, sum) { return E.ASC[r] ? sum - 2 : 12 - sum; }
  var got = 0; // 下面几个函数的附带返回值：最优值
  function bestWhite(b, x, d, base) {
    var m = -1; got = base;
    for (var r = 0; r < 4; r++) { var i = at(r, d[0] + d[1]), v = value(b, x, r, i); if (v > got) { got = v; m = r << 4 | i; } }
    return m;
  }
  function bestColor(b, x, d, base) {
    var m = -1; got = base;
    for (var r = 0; r < 4; r++) for (var w = 0; w < 2; w++) {
      var i = at(r, d[w] + d[2 + r]), v = value(b, x, r, i); if (v > got) { got = v; m = r << 4 | i; }
    }
    return m;
  }
  function bestPair(b, x, d) {
    var m = -1, top; bestColor(b, x, d, PENALTY); top = got;
    for (var r = 0; r < 4; r++) {
      var i = at(r, d[0] + d[1]), v = value(b, x, r, i); if (v < -90) continue;
      var a = b.at[x + r], n = b.n[x + r]; b.at[x + r] = i; b.n[x + r]++;
      bestColor(b, x, d, 0); b.at[x + r] = a; b.n[x + r] = n;
      if (v + got > top) { top = v + got; m = r << 4 | i; }
    }
    return m;
  }
  function shutRows(b) {
    var k = 0;
    for (var r = 0; r < 4; r++) { for (var p = 0; p < b.c; p++) if (b.at[p * 4 + r] === E.LAST) b.shut[r] = true; if (b.shut[r]) k++; }
    return k >= 2;
  }
  /* 从当前这一步推到终局。me 的本步选择固定为 mv（-1 为不划），其余按老手下 */
  function playout(b, d, phase, marked, me, mv, rnd) {
    var fixed = true, moves = [], p, m;
    for (;;) {
      if (phase === 'white') {
        for (p = 0; p < b.c; p++) moves[p] = fixed && p === me ? mv : p === b.active ? bestPair(b, p * 4, d) : bestWhite(b, p * 4, d, 0);
        for (p = 0; p < b.c; p++) if (moves[p] >= 0) put(b, p * 4, moves[p]);
        marked = moves[b.active] >= 0; fixed = false;
        if (shutRows(b)) return;
      }
      m = fixed ? mv : bestColor(b, b.active * 4, d, marked ? 0 : PENALTY); fixed = false;
      if (m >= 0) put(b, b.active * 4, m); else if (!marked && ++b.pen[b.active] >= E.MAX_PEN) return;
      if (shutRows(b)) return;
      b.active = (b.active + 1) % b.c; phase = 'white';
      for (m = 0; m < 6; m++) d[m] = 1 + Math.floor(rnd() * 6);
    }
  }
  function result(b, me) { // 名次与领先分差合计
    var my = 0, top = -99, tie = 1;
    for (var p = 0; p < b.c; p++) {
      var v = SCORE[b.n[p * 4]] + SCORE[b.n[p * 4 + 1]] + SCORE[b.n[p * 4 + 2]] + SCORE[b.n[p * 4 + 3]] - 5 * b.pen[p];
      if (p === me) my = v; else if (v > top) { top = v; tie = 2; } else if (v === top) tie++;
    }
    return (my > top ? 1 : my === top ? 1 / tie : 0) + MARGIN * Math.max(-40, Math.min(40, my - top));
  }
  function random(h) {
    return function () { h = (h + 0x6D2B79F5) | 0; var t = Math.imul(h ^ (h >>> 15), 1 | h); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }
  function think(s, p, opts, usual) {
    var pl = s.players[p], base = pack(s), list = opts.slice(), pick = usual, top = -Infinity;
    list.sort(function (a, b) { return gain(s, pl, b) - gain(s, pl, a); });
    list = list.filter(function (c) { return gain(s, pl, c) > (usual ? gain(s, pl, usual) : 0) - NEAR; }).slice(0, 4); // 明显差的不必推演
    if (usual && !list.some(function (c) { return c.r === usual.r && c.n === usual.n; })) list.push(usual);
    if (!list.length) return null;
    list.push(null);
    var salt = s.turn * 7919 + p * 101 + base.at.reduce(function (h, v) { return Math.imul(h, 31) + v | 0; }, 7);
    list.forEach(function (c) {
      var sum = 0;
      for (var k = 0; k < SIMS; k++) {
        var rnd = random(salt + k * 65537 | 0); // 第 k 局对每个选择都用同一串骰子
        var b = { c: base.c, at: base.at.slice(), n: base.n.slice(), pen: base.pen.slice(), shut: base.shut.slice(), active: base.active };
        playout(b, s.dice.slice(), s.phase, s.marked, p, c ? c.r << 4 | E.idx(c.r, c.n) : -1, rnd);
        sum += result(b, p);
      }
      var same = c === usual || !!c && !!usual && c.r === usual.r && c.n === usual.n;
      if (same) sum += EDGE * SIMS;
      if (sum > top) { top = sum; pick = c; }
    });
    return pick;
  }
  function hard(f, list) { // 老手的选择总在候选里
    return function (s, p) { var c = f(s, p); return s.level === 'hard' ? think(s, p, list(s, p), c) : c; };
  }

  var api = { white: hard(white, E.whiteOptions), color: hard(color, E.colorOptions) };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Bot = api;
})(this);
