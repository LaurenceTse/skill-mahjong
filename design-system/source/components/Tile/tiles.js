/* 雀华 · 牌面渲染器（设计稿用）。window.QHTiles.tile(code, opts) / back(concept, opts) 返回 SVG 字符串。
   code：w1–w9 万 · t1–t9 条 · d1–d9 筒 · E S W N 风 · Z 中 · F 發 · B 白 · h1–h4 花（梅兰竹菊）
   opts：{ size: 像素宽, level: 1|2|3（缺省按尺寸自动）, back: 牌侧颜色 }
   极繁原则：每个花色一种材质（朱漆 / 翡翠绸 / 青花瓷 / 明黄绸 / 黑漆描金），满铺底纹，描金斜角框，主体图案压在最上层。 */
(function () {
  var C = {
    ivory: '#f3ead3', light: '#fffaf0', shade: '#d4c39c',
    red: '#a8231c', coral: '#e8513f', green: '#12634a', emerald: '#0f5a45', blue: '#1d3a8a', black: '#1d1a17',
    gilt: '#7a5714', giltHi: '#e6c878', giltLt: '#f7e2a0',
    peony: '#e9a3ae', peonyDeep: '#b8506a', back: '#6e120d', lacquer: '#0b0a09', peacock: '#1f6f6a', silver: '#dfe7ea'
  };
  var CN = ['', '一', '二', '三', '四', '五', '六', '七', '八', '九'];
  var WIND = { E: '東', S: '南', W: '西', N: '北' };
  var SERIF = 'Noto Serif SC,Songti SC,STSong,SimSun,serif', DIDOT = 'Bodoni Moda,Didot,Bodoni 72,serif';
  function lg(id, a, b, c) { return '<linearGradient id="' + id + '" x1="0" y1="0" x2=".4" y2="1"><stop offset="0" stop-color="' + a + '"/>' + (c ? '<stop offset=".5" stop-color="' + c + '"/>' : '') + '<stop offset="1" stop-color="' + b + '"/></linearGradient>'; }
  function pat(id, w, h, body) { return '<pattern id="' + id + '" width="' + w + '" height="' + h + '" patternUnits="userSpaceOnUse">' + body + '</pattern>'; }
  var DEFS = '<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs>' +
    lg('qh-g-porc', C.light, '#e4d6b2', C.ivory) + lg('qh-g-lacq', '#c0301f', '#5e0f0b', '#8e1b14') + lg('qh-g-jade', '#1d8466', '#0a3d2f', '#12634a') +
    lg('qh-g-imp', '#fbe7a6', '#dcaa3e', '#f0cd6a') + lg('qh-g-black', '#332b26', '#070605', '#16120f') +
    '<linearGradient id="qh-gilt" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fbe9b0"/><stop offset=".3" stop-color="#d9b35a"/><stop offset=".55" stop-color="#8a6419"/><stop offset=".8" stop-color="#f0d48a"/><stop offset="1" stop-color="#a8812f"/></linearGradient>' +
    '<linearGradient id="qh-gilt-v" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#8a6419"/><stop offset=".35" stop-color="#fbe9b0"/><stop offset=".7" stop-color="#d9b35a"/><stop offset="1" stop-color="#7a5714"/></linearGradient>' +
    '<linearGradient id="qh-gloss" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".6"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>' +
    '<linearGradient id="qh-side" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".5"/></linearGradient>' +
    '<radialGradient id="qh-plate" cx=".38" cy=".32" r=".75"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#e9e3d2"/></radialGradient>' +
    '<radialGradient id="qh-mirror" cx=".3" cy=".25" r=".9"><stop offset="0" stop-color="#ffffff"/><stop offset=".5" stop-color="#cfdade"/><stop offset="1" stop-color="#8c9ea5"/></radialGradient>' +
    pat('qh-d-porc', 10, 5, '<path d="M0 5a5 5 0 0 1 10 0M2.5 5a2.5 2.5 0 0 1 5 0" stroke="#1d3a8a" stroke-width=".45" fill="none" opacity=".28"/>') +
    pat('qh-d-lacq', 8, 8, '<path d="M0 0h8v8M0 4h4v4M4 0v2h2" stroke="#f0d48a" stroke-width=".55" fill="none" opacity=".22"/>') +
    pat('qh-d-jade', 8, 6, '<path d="M0 6a4 4 0 0 1 8 0M-4 3a4 4 0 0 1 8 0M4 3a4 4 0 0 1 8 0" stroke="#f0d48a" stroke-width=".45" fill="none" opacity=".25"/>') +
    pat('qh-d-imp', 7, 7, '<path d="M0 3.5h3.5v3.5M3.5 0v3.5h3.5" stroke="#a8231c" stroke-width=".45" fill="none" opacity=".3"/>') +
    pat('qh-d-black', 12, 12, '<path d="M6 0l6 6-6 6-6-6z" stroke="#e6c878" stroke-width=".35" fill="none" opacity=".25"/><circle cx="6" cy="6" r=".8" fill="#e6c878" opacity=".3"/>') +
    pat('qh-fret', 8, 8, '<rect width="8" height="8" fill="#0f5a45"/><path d="M0 0h8v8M0 4h4v4M4 0v2h2" stroke="#f0d48a" stroke-width=".8" fill="none"/>') +
    '<filter id="qh-eng" x="-10%" y="-10%" width="120%" height="120%"><feOffset in="SourceAlpha" dx=".5" dy=".7" result="o"/><feFlood flood-color="#fffaf0" flood-opacity=".7"/><feComposite in2="o" operator="in" result="hl"/>' +
    '<feOffset in="SourceAlpha" dx="-.35" dy="-.45" result="o2"/><feFlood flood-color="#000" flood-opacity=".35"/><feComposite in2="o2" operator="in" result="sh"/>' +
    '<feMerge><feMergeNode in="sh"/><feMergeNode in="hl"/><feMergeNode in="SourceGraphic"/></feMerge></filter>' +
    '</defs></svg>';
  var defsDone = false;
  function ensureDefs() {
    if (defsDone || typeof document === 'undefined') return;
    var d = document.createElement('div'); d.innerHTML = DEFS; document.body.insertBefore(d.firstChild, document.body.firstChild); defsDone = true;
  }
  function suitOf(code) { var k = code[0]; return k === 'w' ? 'lacq' : k === 't' ? 'jade' : k === 'd' ? 'porc' : k === 'h' ? 'black' : 'imp'; }
  var DARK = { lacq: 1, jade: 1, black: 1 };
  function txt(x, y, size, fill, ch, extra) { return '<text x="' + x + '" y="' + y + '" text-anchor="middle" font-family="' + SERIF + '" font-weight="900" font-size="' + size + '" fill="' + fill + '"' + (extra || '') + '>' + ch + '</text>'; }

  /* ---------- 筒：青花瓷盘（瓷器陈列室） ---------- */
  function plate(cx, cy, r, col, L) {
    var s = '<circle cx="' + cx + '" cy="' + (cy + r * .12) + '" r="' + r + '" fill="#000" opacity=".18"/>' +
      '<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="' + col + '"/>' +
      '<circle cx="' + cx + '" cy="' + cy + '" r="' + (r * .78) + '" fill="url(#qh-plate)"/>';
    if (L === 1) {
      for (var i = 0; i < 12; i++) { var a = i * Math.PI / 6; s += '<circle cx="' + (cx + Math.cos(a) * r * .89).toFixed(2) + '" cy="' + (cy + Math.sin(a) * r * .89).toFixed(2) + '" r="' + (r * .07).toFixed(2) + '" fill="#fff" opacity=".7"/>'; }
      s += '<circle cx="' + cx + '" cy="' + cy + '" r="' + (r * .78) + '" fill="url(#qh-d-porc)"/>';
      for (var j = 0; j < 8; j++) {
        var b = j * Math.PI / 4, px = cx + Math.cos(b) * r * .5, py = cy + Math.sin(b) * r * .5;
        s += '<ellipse cx="' + px.toFixed(2) + '" cy="' + py.toFixed(2) + '" rx="' + (r * .17).toFixed(2) + '" ry="' + (r * .09).toFixed(2) + '" transform="rotate(' + (j * 45) + ' ' + px.toFixed(2) + ' ' + py.toFixed(2) + ')" fill="' + col + '"/>';
      }
      s += '<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="none" stroke="url(#qh-gilt)" stroke-width="' + Math.max(.7, r * .08).toFixed(2) + '"/>';
    }
    return s + '<circle cx="' + cx + '" cy="' + cy + '" r="' + (r * .24) + '" fill="' + (col === C.red ? C.blue : C.red) + '"/>';
  }
  var DOT_LAYOUT = {
    2: [[27, 20, 13], [27, 56, 13]], 3: [[12, 13, 10], [27, 38, 10], [42, 63, 10]],
    4: [[15, 21, 10.5], [39, 21, 10.5], [15, 55, 10.5], [39, 55, 10.5]],
    5: [[13, 15, 9.5], [41, 15, 9.5], [27, 38, 9.5], [13, 61, 9.5], [41, 61, 9.5]],
    6: [[15, 13, 9.5], [39, 13, 9.5], [15, 38, 9.5], [39, 38, 9.5], [15, 63, 9.5], [39, 63, 9.5]],
    7: [[9, 9, 7.5], [27, 17, 7.5], [45, 25, 7.5], [16, 45, 8.5], [38, 45, 8.5], [16, 64, 8.5], [38, 64, 8.5]],
    8: [[15, 10, 8], [39, 10, 8], [15, 29, 8], [39, 29, 8], [15, 48, 8], [39, 48, 8], [15, 67, 8], [39, 67, 8]],
    9: [[10, 13, 8.2], [27, 13, 8.2], [44, 13, 8.2], [10, 38, 8.2], [27, 38, 8.2], [44, 38, 8.2], [10, 63, 8.2], [27, 63, 8.2], [44, 63, 8.2]]
  };
  var DOT_COL = { 2: [0, 2], 3: [0, 1, 2], 4: [0, 2, 2, 0], 5: [0, 2, 1, 2, 0], 6: [2, 2, 1, 1, 1, 1], 7: [2, 2, 2, 1, 1, 1, 1], 8: [0, 0, 0, 0, 0, 0, 0, 0], 9: [0, 0, 0, 1, 1, 1, 2, 2, 2] };
  function dots(n, L) {
    if (n === 1) {
      var s = '';
      if (L === 1) for (var i = 0; i < 16; i++) {
        var a = i * Math.PI / 8; s += '<path d="M27 38 L' + (27 + Math.cos(a - .09) * 26).toFixed(1) + ' ' + (38 + Math.sin(a - .09) * 26).toFixed(1) + ' L' + (27 + Math.cos(a + .09) * 26).toFixed(1) + ' ' + (38 + Math.sin(a + .09) * 26).toFixed(1) + 'Z" fill="' + (i % 2 ? C.red : C.blue) + '" opacity=".55"/>';
      }
      s += plate(27, 38, 21, C.blue, L);
      if (L === 1) {
        var d = '';
        for (var j = 0; j <= 56; j++) { var t = j / 56 * Math.PI * 1.85 - 1.2, rr = 12.5 + Math.sin(j * 1.15) * 1.7; d += (j ? 'L' : 'M') + (27 + Math.cos(t) * rr).toFixed(1) + ' ' + (38 + Math.sin(t) * rr).toFixed(1); }
        s += '<path d="' + d + '" stroke="url(#qh-gilt)" stroke-width="3" fill="none" stroke-linecap="round"/>' +
          '<circle cx="' + (27 + Math.cos(-1.2) * 12.5).toFixed(1) + '" cy="' + (38 + Math.sin(-1.2) * 12.5).toFixed(1) + '" r="3" fill="' + C.green + '" stroke="' + C.giltHi + '" stroke-width=".7"/>' +
          '<circle cx="27" cy="38" r="4" fill="' + C.red + '" stroke="' + C.giltHi + '" stroke-width=".9"/>';
      }
      return s;
    }
    var rows = [C.blue, C.red, C.green];
    return DOT_LAYOUT[n].map(function (p, i) { return plate(p[0], p[1], p[2], rows[DOT_COL[n][i]], L); }).join('');
  }

  /* ---------- 条：翡翠绸上的金竹 ---------- */
  function stalk(cx, cy, h, special, L, rot) {
    var w = 6.6, x = cx - w / 2, y = cy - h / 2, fill = special ? C.coral : 'url(#qh-gilt-v)', node = special ? C.giltLt : C.emerald;
    var g = '<g' + (rot ? ' transform="rotate(' + rot + ' ' + cx + ' ' + cy + ')"' : '') + '>' +
      '<rect x="' + (x + .8) + '" y="' + (y + 1.2) + '" width="' + w + '" height="' + h + '" rx="3.3" fill="#000" opacity=".3"/>' +
      '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" rx="3.3" fill="' + fill + '"/>';
    g += '<rect x="' + (x - .7) + '" y="' + (cy - 1) + '" width="' + (w + 1.4) + '" height="2" rx="1" fill="' + node + '"/>';
    if (L === 1) g += '<rect x="' + (x - .5) + '" y="' + (y + 1.3) + '" width="' + (w + 1) + '" height="1.5" rx=".75" fill="' + node + '"/>' +
      '<rect x="' + (x - .5) + '" y="' + (y + h - 2.8) + '" width="' + (w + 1) + '" height="1.5" rx=".75" fill="' + node + '"/>' +
      '<rect x="' + (x + 1.4) + '" y="' + (y + 3) + '" width="1.1" height="' + (h - 6) + '" rx=".55" fill="#fff" opacity=".45"/>';
    return g + '</g>';
  }
  var BAM_LAYOUT = {
    2: [[27, 20, 28, 0], [27, 56, 28, 0]], 3: [[27, 20, 28, 0], [18, 56, 28, 0], [36, 56, 28, 0]],
    4: [[18, 20, 28, 0], [36, 20, 28, 0], [18, 56, 28, 0], [36, 56, 28, 0]],
    5: [[12, 20, 28, 0], [42, 20, 28, 0], [27, 38, 28, 1], [12, 56, 28, 0], [42, 56, 28, 0]],
    6: [[12, 20, 28, 0], [27, 20, 28, 0], [42, 20, 28, 0], [12, 56, 28, 0], [27, 56, 28, 0], [42, 56, 28, 0]],
    7: [[27, 12, 20, 1], [12, 38, 20, 0], [27, 38, 20, 0], [42, 38, 20, 0], [12, 63, 20, 0], [27, 63, 20, 0], [42, 63, 20, 0]],
    8: [[9, 20, 28, 0, 0], [21, 20, 28, 0, 22], [33, 20, 28, 0, -22], [45, 20, 28, 0, 0], [9, 56, 28, 0, 0], [21, 56, 28, 0, -22], [33, 56, 28, 0, 22], [45, 56, 28, 0, 0]],
    9: [[12, 13, 21, 0], [27, 13, 21, 1], [42, 13, 21, 0], [12, 38, 21, 0], [27, 38, 21, 1], [42, 38, 21, 0], [12, 63, 21, 0], [27, 63, 21, 1], [42, 63, 21, 0]]
  };
  function bamboo(n, L) {
    if (n === 1) return nightjar(L);
    var s = BAM_LAYOUT[n].map(function (p) { return stalk(p[0], p[1], p[2], p[3], L, p[4] || 0); }).join('');
    if (L === 1 && n <= 6) BAM_LAYOUT[n].forEach(function (p) {
      if (p[1] > 30) return;
      var x = p[0] + 3, y = p[1] - p[2] / 2 + 4;
      s += '<path d="M' + x + ' ' + y + ' q6 -5 10 -3 q-5 3 -10 3z M' + (x - 6) + ' ' + (y + 2) + ' q-4 -5 -8 -4 q4 3 8 4z" fill="' + C.giltHi + '"/>';
    });
    return s;
  }
  /* 一条：夜鹃栖于金枝（传统一条是鸟） */
  function nightjar(L) {
    var s = '<path d="M0 66 C14 58 30 56 54 42" stroke="url(#qh-gilt)" stroke-width="3" fill="none" stroke-linecap="round"/>' +
      '<path d="M30 55 C34 60 38 62 46 62" stroke="url(#qh-gilt)" stroke-width="1.8" fill="none" stroke-linecap="round"/>';
    s += '<path d="M20 46 C12 56 8 64 3 75" stroke="' + C.coral + '" stroke-width="3.2" fill="none" stroke-linecap="round"/>' +
      '<path d="M22 47 C17 58 15 66 13 76" stroke="#6f93e6" stroke-width="2.8" fill="none" stroke-linecap="round"/>';
    if (L === 1) s += '<path d="M18 45 C9 52 5 58 0 63" stroke="' + C.giltLt + '" stroke-width="2.2" fill="none" stroke-linecap="round"/>' +
      '<path d="M24 47 C22 58 23 66 24 76" stroke="' + C.peony + '" stroke-width="2" fill="none" stroke-linecap="round"/>';
    s += '<ellipse cx="28" cy="38" rx="13.5" ry="9.5" transform="rotate(-28 28 38)" fill="' + C.ivory + '"/>' +
      '<ellipse cx="25" cy="37" rx="10" ry="6" transform="rotate(-28 25 37)" fill="#6f93e6"/>' +
      '<ellipse cx="32" cy="42" rx="7" ry="5.5" transform="rotate(-28 32 42)" fill="' + C.coral + '"/>' +
      '<circle cx="37" cy="26" r="6.8" fill="' + C.blue + '"/>' +
      '<path d="M43 24.5 L50 25.5 L43 28 Z" fill="' + C.giltLt + '"/>' +
      '<circle cx="39" cy="25" r="1.9" fill="' + C.light + '"/><circle cx="39.4" cy="25" r="1" fill="' + C.black + '"/>';
    if (L === 1) {
      s += '<path d="M33 20 C33 13 38 10 43 11 C39 14 38 17 37 20" fill="' + C.coral + '"/><path d="M35 19 C36 14 40 12 44 14" stroke="' + C.giltLt + '" stroke-width=".7" fill="none"/>' +
        '<path d="M16 34 q4 -3 8 0 M18 38 q4 -3 8 0 M20 42 q4 -3 7 0" stroke="' + C.giltLt + '" stroke-width="1" fill="none"/>' +
        '<g fill="' + C.peony + '"><circle cx="47" cy="57" r="4.4"/><circle cx="51" cy="61" r="3.6"/><circle cx="45" cy="63" r="3.4"/></g><circle cx="48" cy="60" r="1.8" fill="' + C.giltLt + '"/>' +
        '<g fill="' + C.giltHi + '"><path d="M8 58 q3 -6 8 -6 q-3 4 -8 6z"/><path d="M50 40 q2 -6 6 -7 q-2 5 -6 7z"/></g>';
    }
    return s;
  }

  /* ---------- 万：朱漆底 · 象牙金数字 · 黑漆描金徽框 ---------- */
  function wan(n, L) {
    var s = '';
    if (L === 1) s += '<path d="M7 27 c-4 -2 -4 -8 1 -8 c3 0 3 4 0 4 M47 27 c4 -2 4 -8 -1 -8 c-3 0 -3 4 0 4" stroke="' + C.giltHi + '" stroke-width="1.1" fill="none" stroke-linecap="round"/>' +
      '<path d="M13 9 H41" stroke="' + C.giltHi + '" stroke-width=".6"/><circle cx="27" cy="9" r="1.4" fill="' + C.giltHi + '"/>';
    s += txt(27, 33, n === 1 ? 27 : 25, C.light, CN[n], ' stroke="' + C.gilt + '" stroke-width="' + (L === 1 ? .8 : 0) + '" paint-order="stroke"');
    s += '<path d="M6 47 Q6 39 14 39 Q19 34 27 37 Q35 34 40 39 Q48 39 48 47 V63 Q48 72 39 72 H15 Q6 72 6 63 Z" fill="url(#qh-g-black)" stroke="url(#qh-gilt)" stroke-width="' + (L === 1 ? 1.6 : 1.2) + '"/>';
    if (L === 1) s += '<path d="M9 45 Q9 41 14 41 Q19 37 27 39.5 Q35 37 40 41 Q45 41 45 45" stroke="' + C.giltHi + '" stroke-width=".5" fill="none"/>' +
      '<path d="M3 71 v3 M51 71 v3" stroke="' + C.giltHi + '" stroke-width=".6"/><circle cx="3" cy="75.5" r="1.8" fill="url(#qh-gilt)"/><circle cx="51" cy="75.5" r="1.8" fill="url(#qh-gilt)"/>';
    s += txt(27, 65, 21, 'url(#qh-gilt)', '萬');
    return s;
  }
  /* ---------- 风：明黄底 · 孔雀绿回纹月洞窗 ---------- */
  function wind(k, L) {
    var s = '';
    if (L === 1) {
      s += '<circle cx="27" cy="38" r="25" fill="url(#qh-fret)"/><circle cx="27" cy="38" r="25" fill="none" stroke="url(#qh-gilt)" stroke-width="1.6"/>' +
        '<circle cx="27" cy="38" r="19" fill="' + C.light + '" stroke="url(#qh-gilt)" stroke-width="1.2"/>';
      var p = { E: [52, 38], S: [27, 63], W: [2, 38], N: [27, 13] }[k];
      s += '<circle cx="' + p[0] + '" cy="' + p[1] + '" r="4" fill="' + C.red + '" stroke="' + C.giltHi + '" stroke-width="1"/>';
    }
    return s + txt(27, L === 1 ? 48 : 50, L === 1 ? 27 : 34, C.black, WIND[k]);
  }
  /* ---------- 中：明黄底 · 金芒 · 朱字 ---------- */
  function zhong(L) {
    var s = '';
    if (L === 1) {
      for (var i = 0; i < 32; i++) {
        var a = i * Math.PI / 16, r2 = i % 2 ? 28 : 22;
        s += '<path d="M27 38 L' + (27 + Math.cos(a - .05) * r2).toFixed(1) + ' ' + (38 + Math.sin(a - .05) * r2).toFixed(1) + ' L' + (27 + Math.cos(a + .05) * r2).toFixed(1) + ' ' + (38 + Math.sin(a + .05) * r2).toFixed(1) + 'Z" fill="' + (i % 2 ? '#c0301f' : C.gilt) + '" opacity="' + (i % 2 ? .35 : .6) + '"/>';
      }
      s += '<circle cx="27" cy="38" r="15" fill="' + C.light + '" stroke="url(#qh-gilt)" stroke-width="1.4"/>';
    }
    return s + txt(27, L === 1 ? 49 : 52, L === 1 ? 30 : 40, C.red, '中');
  }
  /* ---------- 發：明黄底 · 牡丹太湖石 ---------- */
  function fa(L) {
    var s = '';
    if (L === 1) {
      s += '<path d="M0 76 C-2 64 4 58 2 50 C10 44 18 52 15 60 C22 57 26 66 23 76 Z" fill="#7a95a6"/><path d="M5 58 q3 2 2 6 M11 63 q2 3 0 6 M16 66 q2 2 1 6" stroke="#3e5563" stroke-width=".8" fill="none"/>' +
        '<g><circle cx="42" cy="60" r="10" fill="' + C.peony + '"/><circle cx="36" cy="64" r="7" fill="' + C.peony + '"/><circle cx="47" cy="67" r="6" fill="' + C.peonyDeep + '"/>' +
        '<circle cx="41" cy="61" r="4.6" fill="' + C.peonyDeep + '"/><circle cx="41" cy="61" r="1.8" fill="' + C.giltLt + '"/></g>' +
        '<path d="M30 66 q-6 -2 -9 2 q5 0 9 -2z M52 54 q4 -6 2 -10 q-3 4 -2 10z" fill="' + C.green + '"/>' +
        '<path d="M6 18 q6 -10 16 -6 q-8 2 -10 10 z M48 14 q-4 -8 -12 -6 q6 2 8 8z" fill="' + C.green + '" opacity=".8"/>';
    }
    return s + txt(27, 48, L === 1 ? 34 : 38, C.green, '發', L === 1 ? ' stroke="' + C.light + '" stroke-width="2" paint-order="stroke"' : '');
  }
  /* ---------- 白：明黄底 · 空的巴洛克镜框 + 宝塔冠 ---------- */
  function bai(L) {
    var s = '<rect x="7" y="10" width="40" height="58" rx="2" fill="url(#qh-mirror)"/>' +
      '<rect x="7" y="10" width="40" height="58" rx="2" fill="none" stroke="' + C.blue + '" stroke-width="' + (L === 1 ? 1.4 : 3) + '"/>' +
      '<rect x="4.5" y="7.5" width="45" height="63" rx="3" fill="none" stroke="url(#qh-gilt)" stroke-width="' + (L === 1 ? 3 : 2) + '"/>';
    if (L === 1) {
      [[4.5, 7.5], [49.5, 7.5], [4.5, 70.5], [49.5, 70.5]].forEach(function (p) {
        s += '<circle cx="' + p[0] + '" cy="' + p[1] + '" r="4" fill="url(#qh-gilt)"/><circle cx="' + p[0] + '" cy="' + p[1] + '" r="1.5" fill="' + C.red + '"/>';
      });
      s += '<path d="M11 6 Q19 5 22 0 H32 Q35 5 43 6 Q35 8.5 27 8 Q19 8.5 11 6Z" fill="url(#qh-gilt)"/><path d="M12 6 v4 M42 6 v4" stroke="' + C.gilt + '" stroke-width=".6"/>' +
        '<circle cx="12" cy="11" r="1.3" fill="url(#qh-gilt)"/><circle cx="42" cy="11" r="1.3" fill="url(#qh-gilt)"/>' +
        '<path d="M27 76 q-5 -4 0 -6 q5 2 0 6" fill="url(#qh-gilt)"/>' +
        '<path d="M14 52 L32 18 M20 58 L37 26" stroke="#fff" stroke-width="1.6" opacity=".85"/>';
    }
    return s;
  }
  /* ---------- 花：黑漆描金（Vieux-Laque） ---------- */
  function flower(n, L) {
    var name = ['', '梅', '兰', '竹', '菊'][n], s = '', G = C.giltHi;
    s += '<path d="M0 76 C8 70 20 72 30 68 C40 64 48 70 54 66 V76Z" fill="url(#qh-gilt)" opacity=".55"/>';
    if (n === 1) {
      s += '<path d="M4 72 C12 52 20 44 42 22 M22 46 C28 44 34 46 46 52 M30 36 C34 30 40 28 48 30" stroke="url(#qh-gilt)" stroke-width="2.4" fill="none" stroke-linecap="round"/>';
      [[42, 22], [30, 34], [46, 52], [18, 52], [36, 47], [48, 30], [24, 40]].forEach(function (p, j) {
        for (var i = 0; i < 5; i++) { var a = i * Math.PI * 2 / 5; s += '<circle cx="' + (p[0] + Math.cos(a) * 2.7).toFixed(1) + '" cy="' + (p[1] + Math.sin(a) * 2.7).toFixed(1) + '" r="2.3" fill="' + (j % 2 ? C.peony : C.light) + '"/>'; }
        s += '<circle cx="' + p[0] + '" cy="' + p[1] + '" r="1.1" fill="' + C.coral + '"/>';
      });
    } else if (n === 2) {
      s += '<path d="M24 72 C20 50 8 36 4 20 M26 72 C28 50 40 36 52 30 M25 72 C26 56 30 44 28 24 M24 72 C18 60 12 56 6 54" stroke="url(#qh-gilt)" stroke-width="1.9" fill="none" stroke-linecap="round"/>';
      [[29, 22], [8, 30], [44, 32]].forEach(function (p) { s += '<g fill="' + C.peony + '"><ellipse cx="' + (p[0] + 2) + '" cy="' + p[1] + '" rx="5" ry="2.4" transform="rotate(-30 ' + (p[0] + 2) + ' ' + p[1] + ')"/><ellipse cx="' + (p[0] - 2) + '" cy="' + (p[1] - 2) + '" rx="5" ry="2.4" transform="rotate(40 ' + (p[0] - 2) + ' ' + (p[1] - 2) + ')"/></g><circle cx="' + p[0] + '" cy="' + p[1] + '" r="1.4" fill="' + C.coral + '"/>'; });
    } else if (n === 3) {
      [[14, 0], [27, 0], [40, 0]].forEach(function (p, i) { s += stalk(p[0], 42 - i * 4, 54, 0, 2, 0); });
      s += '<g fill="' + G + '"><path d="M27 20 q12 -6 24 -4 q-12 4 -24 4z"/><path d="M14 28 q-10 -6 -14 -2 q8 2 14 2z"/><path d="M40 34 q10 0 14 6 q-10 -2 -14 -6z"/><path d="M27 40 q-10 -2 -14 4 q8 -1 14 -4z"/></g>' +
        '<path d="M44 14 q4 -3 8 -1 l-2 2 q-3 -1 -6 -1z" fill="' + C.coral + '"/>';
    } else {
      for (var i = 0; i < 24; i++) {
        var a = i * Math.PI / 12, x = 27 + Math.cos(a) * 10, y = 34 + Math.sin(a) * 10;
        s += '<ellipse cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" rx="7.5" ry="2.1" transform="rotate(' + (i * 15) + ' ' + x.toFixed(1) + ' ' + y.toFixed(1) + ')" fill="' + (i % 2 ? C.giltLt : '#e98a3a') + '"/>';
      }
      s += '<circle cx="27" cy="34" r="5.5" fill="' + C.coral + '" stroke="' + G + '" stroke-width=".8"/><path d="M27 46 C26 56 22 64 16 72 M24 58 q-6 -2 -10 2 q6 0 10 -2z" stroke="url(#qh-gilt)" stroke-width="2" fill="none"/>';
    }
    if (L === 1) s += '<rect x="42" y="3" width="10" height="10" rx="1" fill="' + C.red + '"/>' + txt(47, 11.5, 8, C.light, name);
    return s;
  }

  function art(code, L) {
    var k = code[0], n = +code.slice(1);
    if (k === 'w') return wan(n, L);
    if (k === 't') return bamboo(n, L);
    if (k === 'd') return dots(n, L);
    if (k === 'h') return flower(n, L);
    if (WIND[k]) return wind(k, L);
    if (k === 'Z') return zhong(L);
    if (k === 'F') return fa(L);
    if (k === 'B') return bai(L);
    return '';
  }
  function index(code) {
    var k = code[0], n = code.slice(1);
    if ('wtd'.indexOf(k) >= 0) return { t: n, c: k === 'w' ? C.red : k === 't' ? C.green : C.blue };
    if (WIND[k]) return { t: k, c: C.black };
    return null;
  }
  /* L3（≤ 28px）：材质底色 + 大号角标数字，或单字 */
  function mini(code) {
    var k = code[0], ix = index(code), suit = suitOf(code);
    if (ix && 'wtd'.indexOf(k) >= 0) return '<text x="27" y="52" text-anchor="middle" font-family="' + DIDOT + '" font-weight="700" font-size="46" fill="' + (DARK[suit] ? C.light : C.blue) + '">' + ix.t + '</text>';
    if (k === 'B') return '<rect x="9" y="12" width="36" height="52" fill="url(#qh-mirror)" stroke="' + C.blue + '" stroke-width="5"/>';
    var g = { Z: ['中', C.red], F: ['發', C.green] }[k] || (WIND[k] ? [WIND[k], C.black] : [['', '梅', '兰', '竹', '菊'][+code.slice(1)], C.giltLt]);
    return txt(27, 54, 40, g[1], g[0]);
  }

  /* 极繁框：材质满底 + 底纹 + 描金斜角框 + 四角卷草 + 内朱线 */
  function ornate(suit, L) {
    var s = '<rect x="2" y="2" width="60" height="82" rx="8" fill="url(#qh-g-' + suit + ')"/>' +
      '<rect x="5" y="5" width="54" height="76" rx="5" fill="url(#qh-d-' + suit + ')"/>';
    if (L === 3) return s;
    s += '<rect x="4.2" y="4.2" width="55.6" height="77.6" rx="5.5" fill="none" stroke="url(#qh-gilt)" stroke-width="' + (L === 1 ? 1.8 : 2.2) + '"/>';
    if (L === 1) {
      s += '<rect x="6.8" y="6.8" width="50.4" height="72.4" rx="3.5" fill="none" stroke="' + (DARK[suit] ? C.giltHi : C.red) + '" stroke-width=".45"/>';
      var corner = 'M0 8 C0 2 2 0 8 0 C6 2 4.5 3.5 4.5 5.5 C2.5 5.5 2 6.5 2 8 Z';
      [[4, 4, 0], [60, 4, 90], [60, 82, 180], [4, 82, 270]].forEach(function (c) {
        s += '<g transform="translate(' + c[0] + ' ' + c[1] + ') rotate(' + c[2] + ')"><path d="' + corner + '" fill="url(#qh-gilt)"/><circle cx="3.4" cy="3.4" r="1.1" fill="' + (suit === 'lacq' ? C.emerald : C.red) + '"/></g>';
      });
      s += '<circle cx="32" cy="4.2" r="1.6" fill="url(#qh-gilt)"/><circle cx="32" cy="81.8" r="1.6" fill="url(#qh-gilt)"/>';
    }
    return s;
  }

  function tile(code, o) {
    ensureDefs();
    o = o || {}; var size = o.size || 52;
    var L = o.level || (size >= 46 ? 1 : size >= 30 ? 2 : 3), suit = suitOf(code), back = o.back || C.back;
    var h = Math.round(size * 96 / 64), ix = L < 3 ? index(code) : null;
    return '<svg class="qh-tile" width="' + size + '" height="' + h + '" viewBox="0 0 64 96" role="img" aria-label="' + (o.label || name(code)) + '">' +
      '<ellipse cx="32" cy="92" rx="30" ry="3.6" fill="#000" opacity=".5"/>' +
      '<rect x="2" y="10" width="60" height="82" rx="8" fill="' + back + '"/>' +
      '<rect x="2" y="10" width="60" height="82" rx="8" fill="url(#qh-side)"/>' +
      '<rect x="2" y="7.5" width="60" height="80" rx="8" fill="' + C.shade + '"/>' +
      ornate(suit, L) +
      '<path d="M6 80 V10 Q6 6 10 6 H54" stroke="#fff" stroke-opacity="' + (DARK[suit] ? .3 : .9) + '" stroke-width="1.3" fill="none"/>' +
      '<path d="M58 8 V76 Q58 80 54 80 H10" stroke="#000" stroke-opacity=".25" stroke-width="1.1" fill="none"/>' +
      '<g transform="translate(5 5)" filter="url(#qh-eng)">' + (L === 3 ? mini(code) : art(code, L)) + '</g>' +
      (ix ? '<circle cx="12.5" cy="13" r="5.4" fill="' + C.light + '" stroke="url(#qh-gilt)" stroke-width="1.1"/><text x="12.5" y="16.2" text-anchor="middle" font-family="' + DIDOT + '" font-weight="700" font-size="8.5" fill="' + ix.c + '">' + ix.t + '</text>' : '') +
      (L < 3 ? '<path d="M8 6 H56 Q60 6 60 12 V24 Q32 30 4 22 V12 Q4 6 8 6Z" fill="url(#qh-gloss)" opacity=".45"/>' : '') +
      '</svg>';
  }

  /* ---------- 牌背（全部牌背必须一致、图案左右对称，避免泄露信息） ---------- */
  function back(concept, o) {
    ensureDefs();
    o = o || {}; var size = o.size || 52, h = Math.round(size * 96 / 64);
    var col = { lacquer: 'url(#qh-g-black)', glass: '#0f3d3a', oxblood: 'url(#qh-g-lacq)' }[concept] || 'url(#qh-g-lacq)';
    var face = '';
    if (size < 30) {
      face = '<rect x="7" y="7" width="50" height="72" rx="5" fill="none" stroke="url(#qh-gilt)" stroke-width="2.4"/><rect x="26" y="37" width="12" height="12" transform="rotate(45 32 43)" fill="url(#qh-gilt)"/>';
    } else if (concept === 'lacquer') {
      face = '<rect x="5" y="5" width="54" height="76" rx="5" fill="url(#qh-d-black)"/><rect x="7" y="7" width="50" height="72" rx="4" fill="none" stroke="url(#qh-gilt)" stroke-width="1.6"/>' +
        '<path d="M32 16 C22 26 22 34 32 43 C42 34 42 26 32 16Z M32 70 C22 60 22 52 32 43 C42 52 42 60 32 70Z" fill="none" stroke="url(#qh-gilt)" stroke-width="1.4"/>' +
        '<path d="M14 43 C22 34 26 34 32 43 C26 52 22 52 14 43Z M50 43 C42 34 38 34 32 43 C38 52 42 52 50 43Z" fill="url(#qh-gilt)" opacity=".8"/>' +
        '<circle cx="32" cy="43" r="5" fill="#c0301f" stroke="url(#qh-gilt)" stroke-width="1.2"/>' +
        '<path d="M10 10 q8 0 8 8 M54 10 q-8 0 -8 8 M10 76 q8 0 8 -8 M54 76 q-8 0 -8 -8" stroke="url(#qh-gilt)" stroke-width="1.4" fill="none"/>';
    } else if (concept === 'glass') {
      face = '<path d="M9 81 V30 Q9 6 32 6 Q55 6 55 30 V81 Z" fill="#0b2e2c" stroke="url(#qh-gilt)" stroke-width="2"/>' +
        '<path d="M12 46 H30 V78 H12Z M34 46 H52 V78 H34Z" fill="' + C.peony + '" opacity=".75"/>' +
        '<path d="M13 30 Q20 12 30 9 V38 H13Z M51 30 Q44 12 34 9 V38 H51Z" fill="#3a5fc0"/>' +
        '<path d="M32 6 V81 M9 42 H55 M9 30 Q32 44 55 30 M12 62 H30 M34 62 H52" stroke="url(#qh-gilt)" stroke-width="1.2" fill="none"/>' +
        '<circle cx="32" cy="42" r="7" fill="#e0b04a" stroke="url(#qh-gilt)" stroke-width="1.2"/><circle cx="32" cy="42" r="2.4" fill="#c0301f"/>';
    } else {
      face = '<rect x="5" y="5" width="54" height="76" rx="5" fill="url(#qh-d-lacq)"/>' +
        '<rect x="7" y="7" width="50" height="72" rx="5" fill="none" stroke="url(#qh-gilt)" stroke-width="1.8"/>' +
        '<rect x="10" y="10" width="44" height="66" rx="3" fill="none" stroke="#f0d48a" stroke-width=".5"/>' +
        '<g fill="none" stroke="url(#qh-gilt)" stroke-width="1.6"><circle cx="32" cy="33" r="9"/><circle cx="32" cy="53" r="9"/><circle cx="22" cy="43" r="9"/><circle cx="42" cy="43" r="9"/></g>' +
        '<rect x="27" y="38" width="10" height="10" transform="rotate(45 32 43)" fill="url(#qh-gilt)"/><circle cx="32" cy="43" r="2.2" fill="' + C.emerald + '"/>' +
        '<path d="M10 10 q9 0 9 9 M54 10 q-9 0 -9 9 M10 76 q9 0 9 -9 M54 76 q-9 0 -9 -9" stroke="url(#qh-gilt)" stroke-width="1.4" fill="none"/>' +
        '<circle cx="32" cy="15" r="2" fill="url(#qh-gilt)"/><circle cx="32" cy="71" r="2" fill="url(#qh-gilt)"/>';
    }
    return '<svg class="qh-tile" width="' + size + '" height="' + h + '" viewBox="0 0 64 96" role="img" aria-label="牌背">' +
      '<ellipse cx="32" cy="92" rx="30" ry="3.6" fill="#000" opacity=".5"/>' +
      '<rect x="2" y="10" width="60" height="82" rx="8" fill="' + C.ivory + '"/><rect x="2" y="10" width="60" height="82" rx="8" fill="url(#qh-side)"/>' +
      '<rect x="2" y="2" width="60" height="82" rx="8" fill="' + col + '"/>' +
      '<path d="M6 80 V10 Q6 6 10 6 H54" stroke="#fff" stroke-opacity=".25" stroke-width="1.3" fill="none"/>' + face +
      '<path d="M8 6 H56 Q60 6 60 12 V24 Q32 30 4 22 V12 Q4 6 8 6Z" fill="url(#qh-gloss)" opacity=".3"/></svg>';
  }

  var ALL = [];
  ['w', 't', 'd'].forEach(function (k) { for (var i = 1; i <= 9; i++) ALL.push(k + i); });
  ALL = ALL.concat(['E', 'S', 'W', 'N', 'Z', 'F', 'B', 'h1', 'h2', 'h3', 'h4']);
  function name(code) {
    var k = code[0], n = +code.slice(1);
    if ({ w: 1, t: 1, d: 1 }[k]) return CN[n] + { w: '万', t: '条', d: '筒' }[k];
    return { E: '东风', S: '南风', W: '西风', N: '北风', Z: '红中', F: '發财', B: '白板' }[k] || ['', '梅', '兰', '竹', '菊'][n];
  }
  window.QHTiles = { tile: tile, back: back, all: ALL, name: name, colors: C };
})();
