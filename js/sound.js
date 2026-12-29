/* 本地合成音效：不加载音频文件；浏览器不支持或禁止时静默。 */
(function (root) {
  'use strict';
  var ctx = null;
  function tone(f, at, len, vol, type, to) {
    var t = ctx.currentTime + at, o = ctx.createOscillator(), v = ctx.createGain();
    o.type = type || 'triangle'; o.frequency.setValueAtTime(f, t);
    if (to) o.frequency.exponentialRampToValueAtTime(to, t + len);
    v.gain.setValueAtTime(vol, t); v.gain.exponentialRampToValueAtTime(0.0001, t + len);
    o.connect(v); v.connect(ctx.destination); o.start(t); o.stop(t + len);
  }
  var kinds = {
    roll: function () { [0, .06, .11, .19, .25].forEach(function (t, i) { tone(420 + i * 137 % 260, t, .05, .1, 'square', 160); }); },
    pick: function () { tone(660, 0, .05, .06); },
    pass: function () { tone(330, 0, .07, .06); },
    mark: function () { tone(240, 0, .09, .22, 'triangle', 110); tone(880, .03, .09, .06); },
    pen: function () { tone(190, 0, .3, .12, 'sawtooth', 80); },
    lock: function () { tone(523, 0, .12, .14); tone(784, .1, .3, .14); },
    end: function () { [392, 523, 659, 784].forEach(function (f, i) { tone(f, i * .12, .35, .13); }); }
  };
  root.Sound = {
    play: function (k) {
      try {
        ctx = ctx || new (root.AudioContext || root.webkitAudioContext)();
        if (ctx.state === 'suspended') { var p = ctx.resume(); if (p && p.catch) p.catch(function () {}); }
        kinds[k]();
        return true;
      } catch (e) { return false; /* 无声继续 */ }
    }
  };
})(window);
