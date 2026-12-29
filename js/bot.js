/* 电脑对手：本地启发式，不含随机，同种子同选择必得同结果。只看公开盘面与当前骰子。 */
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

  var api = { white: white, color: color };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Bot = api;
})(this);
