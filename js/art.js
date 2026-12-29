/* 自制 SVG：四摊图标、骰面、锁、首页夜市插画。 */
(function (root) {
  'use strict';
  function svg(vb, body, cls) { return '<svg class="' + (cls || 'ic') + '" viewBox="' + vb + '" aria-hidden="true">' + body + '</svg>'; }
  var icons = [
    '<path d="M12 2c1 5 7 7 7 13a7 7 0 0 1-14 0c0-3 2-5 3-7 1 1 2 2 2 3 2-2 3-5 2-9z"/>',
    '<path fill-rule="evenodd" d="M12 3c5 0 10 4 9 9-1 6-6 9-10 8-5 0-9-4-8-9 1-4 4-8 9-8zm0 5a4 4 0 1 0 0 8 4 4 0 0 0 0-8z"/>',
    '<path d="M20 3c1 10-3 16-11 16l-4 3-1-2 3-3C3 8 11 4 20 3z"/>',
    '<path d="M12 2c4 6 7 9 7 13a7 7 0 0 1-14 0c0-4 3-7 7-13z"/>'
  ];
  var P = { 1: [[1, 1]], 2: [[0, 0], [2, 2]], 3: [[0, 0], [1, 1], [2, 2]], 4: [[0, 0], [2, 0], [0, 2], [2, 2]],
    5: [[0, 0], [2, 0], [1, 1], [0, 2], [2, 2]], 6: [[0, 0], [2, 0], [0, 1], [2, 1], [0, 2], [2, 2]] };
  root.Art = {
    icon: function (r) { return svg('0 0 24 24', icons[r]); },
    lock: function () { return svg('0 0 24 24', '<path fill-rule="evenodd" d="M6 10V8a6 6 0 0 1 12 0v2h2v12H4V10h2zm3 0h6V8a3 3 0 0 0-6 0v2z"/>'); },
    die: function (n, cls) {
      var pips = n ? P[n].map(function (c) { return '<circle cx="' + (11 + c[0] * 9) + '" cy="' + (11 + c[1] * 9) + '" r="3.4"/>'; }).join('')
        : '<text x="20" y="27" text-anchor="middle" font-size="20" font-weight="700">?</text>';
      return '<svg class="die ' + cls + '" viewBox="0 0 40 40" role="img" aria-label="' + (n ? n + ' 点' : '未掷') + '"><rect x="2" y="2" width="36" height="36" rx="9"/>' + pips + '</svg>';
    },
    hero: function () {
      var s = '', c = ['#ff7a62', '#ffc64d', '#5fd08c', '#74b0ff'], i;
      for (i = 0; i < 26; i++) s += '<circle cx="' + (i * 53 % 340 + 5) + '" cy="' + (i * 37 % 78 + 4) + '" r="' + (i % 3 ? 0.8 : 1.4) + '" fill="#cfd6ff" opacity=".6"/>';
      s += '<circle cx="292" cy="30" r="15" fill="#ffe7ad"/><circle cx="285" cy="26" r="14" fill="#141a3a"/>';
      s += '<path d="M0 120V92h24V72h34v26h22V80h30v18h26V66h36v30h28V78h30v22h30V84h34v20h22V88h34v32z" fill="#1f2756"/>';
      s += '<path d="M0 34Q88 74 175 46T350 36" fill="none" stroke="#5a639e" stroke-width="2"/>';
      for (i = 0; i < 5; i++) {
        var x = 38 + i * 68, y = [48, 56, 47, 40, 38][i];
        s += '<g class="lantern"><path d="M' + x + ' ' + y + 'v7" stroke="#5a639e" stroke-width="2"/><ellipse cx="' + x + '" cy="' + (y + 19) + '" rx="15" ry="12" fill="#ffb938"/><ellipse cx="' + x + '" cy="' + (y + 19) + '" rx="6" ry="12" fill="#ffe3a0"/><path d="M' + (x - 6) + ' ' + (y + 6) + 'h12M' + (x - 6) + ' ' + (y + 32) + 'h12" stroke="#a5482f" stroke-width="3"/></g>';
      }
      for (i = 0; i < 4; i++) {
        var a = 12 + i * 84;
        s += '<g transform="translate(' + a + ' 104)"><path d="M0 14L8 0h58l8 14z" fill="' + c[i] + '"/><path d="M0 14h74v5q-6 6-12 0-6 6-12 0-7 6-13 0-6 6-12 0-6 6-12 0-7 6-13 0z" fill="#fff3d6"/><path d="M6 24v44M68 24v44" stroke="#8b93c9" stroke-width="3"/>' +
          ['<path d="M18 42h38l-5 14H23z"/><path d="M14 42h46" stroke-width="4"/>', '<ellipse cx="34" cy="50" rx="19" ry="6"/><path d="M52 49l14-6" stroke-width="4"/>',
            '<path d="M18 40h38v12q0 5-6 5H24q-6 0-6-5z"/><path d="M12 44h6M56 44h6" stroke-width="4"/>', '<path d="M19 38h36q3 19-18 19T19 38z"/><path d="M30 38q7-10 14 0" fill="none" stroke-width="3"/>'][i].replace(/^/, '<g fill="#3a4384" stroke="#aab2ea" stroke-linecap="round">') + '</g>' +
          '<path d="M0 60h74v30H0z" fill="#2b3470"/><path d="M0 60h74" stroke="' + c[i] + '" stroke-width="3"/><g transform="translate(26 64) scale(.92)" fill="' + c[i] + '">' + icons[i] + '</g></g>';
      }
      return svg('0 0 350 194', s, 'hero');
    }
  };
})(this);
