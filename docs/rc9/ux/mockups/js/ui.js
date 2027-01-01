/* Aidar UX mockups - shared markup helpers: icons, status chips, tables, panels and SVG charts.
   Charts are static inline SVG for the mockups. The product uses ECharts and Cytoscape.js (TA 15A, VISD-02). */
(function (A) {
  var U = (A.ui = {});

  U.esc = function (s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  };

  /* ---------- icons: 24 x 24, stroke = currentColor ---------- */
  var P = {
    sun: '<circle cx="12" cy="12" r="4"></circle><path d="M12 2.5v2.5M12 19v2.5M2.5 12H5M19 12h2.5M5.3 5.3l1.8 1.8M16.9 16.9l1.8 1.8M5.3 18.7l1.8-1.8M16.9 7.1l1.8-1.8"></path>',
    cal: '<rect x="3.5" y="5" width="17" height="15.5" rx="2.5"></rect><path d="M3.5 10h17M8 3v4M16 3v4"></path>',
    book: '<path d="M12 6.5c-2-1.6-4.6-2-8-2v13c3.4 0 6 .4 8 2 2-1.6 4.6-2 8-2v-13c-3.4 0-6 .4-8 2zM12 6.5v13"></path>',
    heart: '<path d="M12 20s-7.5-4.4-7.5-10A4.3 4.3 0 0 1 12 7.2 4.3 4.3 0 0 1 19.5 10c0 5.6-7.5 10-7.5 10z"></path><path d="M7 12.5h2.5l1.3-2.5 2 4.5 1.2-2H17"></path>',
    inbox: '<path d="M4 13.5 6.5 5h11L20 13.5V19H4z"></path><path d="M4 13.5h4.5a3.5 3.5 0 0 0 7 0H20"></path>',
    search: '<circle cx="10.5" cy="10.5" r="6.5"></circle><path d="m15.5 15.5 5 5"></path>',
    chev: '<path d="m9 5 7 7-7 7"></path>',
    chevd: '<path d="m5 9 7 7 7-7"></path>',
    back: '<path d="m15 5-7 7 7 7"></path>',
    ext: '<path d="M14 4h6v6M20 4l-9 9M18 13.5V20H4V6h6.5"></path>',
    doc: '<path d="M6 3h8l4 4v14H6z"></path><path d="M14 3v4h4M9 12h6M9 16h6"></path>',
    mail: '<rect x="3" y="5.5" width="18" height="13" rx="2"></rect><path d="m3.5 7 8.5 6.5L20.5 7"></path>',
    cloud: '<path d="M7 18.5a4.5 4.5 0 0 1-.6-8.96A5.5 5.5 0 0 1 17 10a4.25 4.25 0 0 1 .5 8.5z"></path>',
    link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"></path>',
    graph: '<circle cx="6" cy="6" r="2.5"></circle><circle cx="18" cy="8" r="2.5"></circle><circle cx="9" cy="18" r="2.5"></circle><path d="M8.3 6.9 15.6 7.6M6.8 8.4 8.4 15.6M16.5 10l-6 6.3"></path>',
    list: '<path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01"></path>',
    filter: '<path d="M4 5h16l-6 7.5V19l-4-2v-4.5z"></path>',
    upload: '<path d="M12 16V4M7 9l5-5 5 5M4 16v4h16v-4"></path>',
    bell: '<path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 2h-15zM10 20.5a2 2 0 0 0 4 0"></path>',
    people: '<circle cx="9" cy="8.5" r="3.5"></circle><path d="M2.5 20c.6-3.6 3.2-5.5 6.5-5.5s5.9 1.9 6.5 5.5M16 5.2a3.5 3.5 0 0 1 0 6.6M17.5 14.8c2.2.6 3.6 2.3 4 5.2"></path>',
    refresh: '<path d="M20 5v5h-5M4 19v-5h5"></path><path d="M19.4 10A8 8 0 0 0 5.2 8.2L4 10M4.6 14a8 8 0 0 0 14.2 1.8L20 14"></path>',
    pin: '<path d="M9 3h6l-1 6 3.5 3.5h-11L10 9zM12 12.5V21"></path>',
    more: '<circle cx="5" cy="12" r="1.4"></circle><circle cx="12" cy="12" r="1.4"></circle><circle cx="19" cy="12" r="1.4"></circle>',
    plus: '<path d="M12 5v14M5 12h14"></path>',
    print: '<path d="M7 8V3.5h10V8M7 17H4.5V8h15v9H17"></path><rect x="7" y="13.5" width="10" height="7"></rect>',
    lock: '<rect x="5" y="10.5" width="14" height="10" rx="2"></rect><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5"></path>',
    eyeoff: '<path d="M3 3l18 18M10.6 6.2A9.6 9.6 0 0 1 12 6c5 0 8.5 4 9.5 6-.5 1-1.6 2.5-3.2 3.8M14 14.2A3 3 0 0 1 9.8 10M6.3 7.8C4.4 9 3.1 10.800 2.5 12c1 2 4.500 6 9.500 6 1.200 0 2.300-.2 3.300-.6"></path>',
    swap: '<path d="M4 8h14l-3.500-3.500M20 16H6l3.500 3.500"></path>',
    car: '<path d="M4 16.500V12l2-5h12l2 5v4.500M4 12h16M6.500 19.500v-3M17.500 19.500v-3"></path><circle cx="7.500" cy="14.200" r=".8"></circle><circle cx="16.500" cy="14.200" r=".8"></circle>',
    plane: '<path d="M10.500 13.500 3 11l1-2 7 1 4.500-5.500c1-1.200 3-.2 2.300 1.300L15 12l1 7-2 1-2.500-6-3 3v2.500l-1.500.5-1-3-3-1 .5-1.500H6z"></path>',
    card: '<rect x="3" y="5.500" width="18" height="13" rx="2"></rect><path d="M3 10h18M7 15h4"></path>',
    home: '<path d="M4 11 12 4l8 7v9h-5.500v-6h-5v6H4z"></path>',
    bag: '<path d="M5 8h14l-1 12.500H6zM9 8V6.500a3 3 0 0 1 6 0V8"></path>',
    bolt: '<path d="M13 3 5 13.500h6L10 21l8-10.500h-6z"></path>',
    gov: '<path d="M3.500 9.500 12 4l8.500 5.500M5 10v8M9.500 10v8M14.500 10v8M19 10v8M3.500 20.500h17"></path>',
    school: '<path d="m2.500 9.500 9.500-5 9.500 5-9.500 5zM6.500 12v4.500c1.500 1.500 3.500 2 5.500 2s4-.5 5.500-2V12M21.500 9.500v5"></path>',
    coins: '<ellipse cx="9" cy="7" rx="5.500" ry="2.500"></ellipse><path d="M3.500 7v4c0 1.400 2.500 2.500 5.500 2.500M3.500 11v4c0 1.400 2.500 2.500 5.500 2.500"></path><ellipse cx="15" cy="13" rx="5.500" ry="2.500"></ellipse><path d="M9.500 13v4c0 1.400 2.500 2.500 5.500 2.500s5.500-1.100 5.500-2.500v-4"></path>',
    ledger: '<rect x="4.500" y="3.500" width="15" height="17" rx="2"></rect><path d="M8 8h8M8 12h8M8 16h4"></path>',
    sunrise: '<path d="M3 18.500h18M6.500 18.500a5.500 5.500 0 0 1 11 0M12 6v3M4.500 10.500l2 2M19.500 10.500l-2 2"></path>',
    mic: '<rect x="9" y="3" width="6" height="11" rx="3"></rect><path d="M5.500 11.500a6.500 6.500 0 0 0 13 0M12 18v3"></path>',
    /* status glyphs: each state has its own shape */
    tri: '<path d="M12 3.500 22 20.500H2z" fill="currentColor" stroke-linejoin="round"></path><path d="M12 10v4.500M12 17.300v.2" stroke="#fff" stroke-width="2"></path>',
    clock: '<circle cx="12" cy="12" r="8.800"></circle><path d="M12 7v5.200l3.500 2"></path>',
    hourglass: '<path d="M6.500 3.500h11M6.500 20.500h11M7.500 3.500c0 5 9 5.500 9 8.500s-9 3.500-9 8.500M16.500 3.500c0 5-9 5.500-9 8.500s9 3.500 9 8.500"></path>',
    shield: '<path d="M12 3 4.500 6v5.500c0 4.500 3 8 7.500 9.500 4.500-1.500 7.500-5 7.500-9.500V6z"></path><path d="m8.500 12 2.500 2.500 4.500-5"></path>',
    dots: '<circle cx="12" cy="12" r="8.800"></circle><path d="M8 12h.01M12 12h.01M16 12h.01" stroke-width="2.600"></path>',
    check: '<circle cx="12" cy="12" r="8.800"></circle><path d="m8 12.300 2.800 2.800L16.200 9.500"></path>',
    diamond: '<path d="M12 3 21 12 12 21 3 12z"></path>',
    unknown: '<circle cx="12" cy="12" r="8.800" stroke-dasharray="3 2.600"></circle><path d="M9.800 9.600a2.300 2.300 0 1 1 3.400 2c-.8.500-1.200 1-1.200 1.900M12 16.600v.2"></path>',
    stale: '<path d="M4 12a8 8 0 1 0 2.500-5.800L4 8.500M4 4v4.500h4.500"></path><path d="M12 8v4.500l3 1.800"></path>',
    half: '<circle cx="12" cy="12" r="8.800"></circle><path d="M12 3.200a8.800 8.800 0 0 0 0 17.600z" fill="currentColor"></path>',
    slash: '<circle cx="12" cy="12" r="8.800"></circle><path d="m5.800 5.800 12.400 12.400"></path>',
    xoct: '<path d="M8.300 3h7.400L21 8.300v7.400L15.700 21H8.300L3 15.700V8.300z"></path><path d="m9 9 6 6M15 9l-6 6"></path>',
    dot: '<circle cx="12" cy="12" r="4" fill="currentColor"></circle>'
  };
  U.ico = function (name, size, extra) {
    var s = size || 18;
    return '<svg class="ico' + (extra ? ' ' + extra : '') + '" width="' + s + '" height="' + s + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.750" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (P[name] || P.dot) + '</svg>';
  };

  /* Aidar A mark: an A drawn as a pair of compass legs with a leaf at the apex, inside a fine ring. Original artwork. */
  U.mark = function (size) {
    var s = size || 34;
    return '<svg class="amark" width="' + s + '" height="' + s + '" viewBox="0 0 34 34" fill="none" aria-hidden="true">' +
      '<circle cx="17" cy="17" r="15.800" stroke="var(--accent)" stroke-width="1"></circle>' +
      '<circle cx="17" cy="17" r="13.400" stroke="var(--accent)" stroke-width=".5" opacity=".7"></circle>' +
      '<path d="M17 8.500 10.500 26M17 8.500 23.500 26" stroke="var(--accent)" stroke-width="2.100" stroke-linecap="round"></path>' +
      '<path d="M12.700 20c2.800-1.500 5.800-1.500 8.600 0" stroke="var(--accent)" stroke-width="1.600" stroke-linecap="round"></path>' +
      '<path d="M17 4.600c1.500 1.300 1.500 3 0 4.300-1.500-1.300-1.500-3 0-4.300z" fill="var(--accent)"></path></svg>';
  };

  /* Theme artwork drawn in the header band. Decorative only: never carries information (BRD VIS-06). */
  U.art = function (theme) {
    var a = 'stroke="var(--accent)" fill="none"';
    if (theme === 'grace') {
      return '<svg class="art" viewBox="0 0 200 150" preserveAspectRatio="xMaxYMin slice" aria-hidden="true"><g ' + a + ' stroke-width=".8" opacity=".5">' +
        '<path d="M120 150V62c0-22 14-40 30-48 16 8 30 26 30 48v88"></path><path d="M150 14v136M120 78h60M120 112h60"></path>' +
        '<path d="M135 150V70c0-13 7-24 15-30 8 6 15 17 15 30v80"></path><circle cx="150" cy="40" r="10"></circle>' +
        '<path d="M72 150V86c0-16 9-28 20-34 11 6 20 18 20 34v64M92 52v98M72 104h40"></path>' +
        '</g><g opacity=".16"><path d="M135 78h15v34h-15z" fill="#E6C17A"></path><path d="M150 112h15v38h-15z" fill="#B9D2F2"></path><path d="M150 78h15v34h-15z" fill="#D98A8A"></path><path d="M92 104h20v46H92z" fill="#B9D2F2"></path></g></svg>';
    }
    if (theme === 'winter') {
      return '<svg class="art" viewBox="0 0 200 150" preserveAspectRatio="xMaxYMax slice" aria-hidden="true"><g fill="var(--accent)" opacity=".22">' +
        '<path d="M60 150v-38h10v-14h8v52zM82 150V92h14v58zM100 150v-70h9v-12h7v82zM121 150V60h3V22h1.500v38h3v90zM134 150v-58h12v58zM150 150v-84h10v-10h8v94zM172 150v-46h14v46zM188 150v-64h12v64z"></path></g>' +
        '<g fill="var(--on-brand)" opacity=".5"><circle cx="70" cy="30" r="1.200"></circle><circle cx="96" cy="58" r="1"></circle><circle cx="142" cy="34" r="1.300"></circle><circle cx="168" cy="20" r="1"></circle><circle cx="186" cy="52" r="1.200"></circle><circle cx="112" cy="18" r="1"></circle><circle cx="156" cy="50" r=".9"></circle><circle cx="84" cy="78" r=".9"></circle></g></svg>';
    }
    return '<svg class="art" viewBox="0 0 200 150" preserveAspectRatio="xMaxYMin slice" aria-hidden="true"><g ' + a + ' stroke-width=".7" opacity=".42">' +
      '<path d="M92 150V58M112 150V58M132 150V58M152 150V58M172 150V58M192 150V58"></path>' +
      '<path d="M86 58h112M86 52h112M92 52c0-13 9-20 20-20s20 7 20 20M132 52c0-13 9-20 20-20s20 7 20 20M172 52c0-13 9-20 20-20"></path>' +
      '<path d="M80 26h120M84 20h116M142 20V8l30-6"></path></g></svg>';
  };

  /* ---------- status chip: icon + words, never colour alone ---------- */
  U.st = function (kind, text, opts) {
    var s = A.tokens.status[kind] || A.tokens.status.info;
    var label = text == null ? s.label : text;
    var plain = opts && opts.plain;
    return '<span class="st' + (plain ? ' st-plain' : '') + '" style="color: var(--st-' + kind + '-fg);' + (plain ? '' : ' background: var(--st-' + kind + '-bg); border-color: var(--st-' + kind + '-bd);') + '">' +
      U.ico(s.icon, 14) + '<span>' + U.esc(label) + '</span></span>';
  };

  U.btn = function (label, o) {
    o = o || {};
    var cls = 'btn' + (o.kind ? ' btn-' + o.kind : '') + (o.small ? ' btn-s' : '');
    var inner = (o.icon ? U.ico(o.icon, 16) : '') + '<span>' + U.esc(label) + '</span>' + (o.ext ? U.ico('ext', 14) : '');
    if (o.href) return '<a class="' + cls + '" href="' + o.href + '"' + (o.aria ? ' aria-label="' + U.esc(o.aria) + '"' : '') + '>' + inner + '</a>';
    return '<button type="button" class="' + cls + '"' + (o.disabled ? ' disabled' : '') + (o.aria ? ' aria-label="' + U.esc(o.aria) + '"' : '') + '>' + inner + '</button>';
  };

  /* Data table. Plain <table>, one header row, widths in % on the first row, no merged cells.
     cols: [{h, w, a:'l'|'r'|'c'}], rows: array of arrays (cell = html string or {h:html, th:true}). */
  U.tbl = function (o) {
    var cols = o.cols, h = '<table class="tbl' + (o.cls ? ' ' + o.cls : '') + '"' + (o.caption ? ' aria-label="' + U.esc(o.caption) + '"' : '') + '><thead><tr>';
    cols.forEach(function (c) {
      h += '<th scope="col" class="a-' + (c.a || 'l') + '" style="width: ' + c.w + '%">' + (c.h || '<br>') + '</th>';
    });
    h += '</tr></thead><tbody>';
    o.rows.forEach(function (r) {
      h += '<tr>';
      r.forEach(function (cell, i) {
        var c = cols[i] || {};
        var isTh = i === 0 && o.rowHead !== false;
        var html = cell == null || cell === '' ? '<br>' : cell;
        h += isTh ? '<th scope="row" class="a-' + (c.a || 'l') + '">' + html + '</th>' : '<td class="a-' + (c.a || 'l') + '">' + html + '</td>';
      });
      h += '</tr>';
    });
    h += '</tbody>';
    if (o.foot) {
      h += '<tfoot><tr>';
      o.foot.forEach(function (cell, i) { h += '<td class="a-' + ((cols[i] || {}).a || 'l') + '">' + (cell || '<br>') + '</td>'; });
      h += '</tr></tfoot>';
    }
    return h + '</table>';
  };

  /* Panel with a heading row. */
  U.sec = function (title, right, body, o) {
    o = o || {};
    return '<section class="panel' + (o.cls ? ' ' + o.cls : '') + '"' + (o.id ? ' id="' + o.id + '"' : '') + '>' +
      (title ? '<div class="panel-h"><h2>' + title + '</h2>' + (right ? '<div class="panel-r">' + right + '</div>' : '') + '</div>' : '') +
      body + '</section>';
  };

  U.asof = function (text) { return '<p class="asof">' + U.ico('clock', 12) + '<span>' + text + '</span></p>'; };
  U.note = function (kind, html) {
    return '<div class="note" style="color: var(--st-' + kind + '-fg); background: var(--st-' + kind + '-bg); border-color: var(--st-' + kind + '-bd)">' + U.ico(A.tokens.status[kind].icon, 16) + '<div>' + html + '</div></div>';
  };
  U.more = function (label, href) { return '<a class="more" href="' + (href || '#') + '"><span>' + label + '</span>' + U.ico('chev', 14) + '</a>'; };
  U.seg = function (items, active) {
    return '<div class="seg" role="tablist">' + items.map(function (it, i) {
      var on = i === (active || 0);
      return '<button type="button" role="tab" aria-selected="' + (on ? 'true' : 'false') + '" class="seg-b' + (on ? ' on' : '') + '">' + U.esc(it) + '</button>';
    }).join('') + '</div>';
  };
  U.chips = function (items, active) {
    return '<div class="chips">' + items.map(function (it, i) {
      var on = i === (active || 0);
      return '<button type="button" class="chip' + (on ? ' on' : '') + '" aria-pressed="' + (on ? 'true' : 'false') + '">' + it + '</button>';
    }).join('') + '</div>';
  };

  /* ---------- charts (inline SVG) ---------- */
  var svgOpen = function (w, h, label) {
    return '<svg class="chart" viewBox="0 0 ' + w + ' ' + h + '" width="100%" role="img" aria-label="' + U.esc(label) + '">';
  };
  var txt = function (x, y, s, o) {
    o = o || {};
    return '<text x="' + x + '" y="' + y + '" font-size="' + (o.size || 11) + '" fill="' + (o.fill || 'var(--ink2)') + '" text-anchor="' + (o.anchor || 'start') + '"' + (o.weight ? ' font-weight="' + o.weight + '"' : '') + '>' + U.esc(s) + '</text>';
  };
  U.svgText = txt;

  /* Stacked status bar: one bar, segments separated by a 2px surface gap, legend with counts underneath. */
  U.stack = function (segs, label) {
    var total = segs.reduce(function (a, s) { return a + s.n; }, 0), w = 342, x = 0, out = svgOpen(w, 18, label);
    segs.forEach(function (s) {
      if (!s.n) return;
      var sw = Math.max(6, (w * s.n) / total - 2);
      out += '<rect x="' + x.toFixed(1) + '" y="0" width="' + sw.toFixed(1) + '" height="18" rx="3" fill="' + s.c + '"></rect>';
      x += sw + 2;
    });
    out += '</svg><ul class="legend">' + segs.map(function (s) {
      return '<li><span class="sw" style="background: ' + s.c + '"></span>' + (s.icon ? U.ico(s.icon, 12) : '') + '<span>' + U.esc(s.l) + '</span><b>' + (s.t || s.n) + '</b></li>';
    }).join('') + '</ul>';
    return out;
  };

  /* Deadline band: next 30 days, one tick per obligation, today marker, week labels. */
  U.band = function (items, label) {
    var w = 342, h = 58, out = svgOpen(w, h, label), i;
    out += '<line x1="6" y1="30" x2="336" y2="30" stroke="var(--line2)" stroke-width="1"></line>';
    for (i = 0; i <= 30; i += 7) {
      var gx = 6 + (i * 330) / 30;
      out += '<line x1="' + gx + '" y1="26" x2="' + gx + '" y2="34" stroke="var(--line2)" stroke-width="1"></line>' + txt(gx, 50, i === 0 ? 'Today' : '+' + i + ' d', { anchor: i === 0 ? 'start' : 'middle', size: 10 });
    }
    items.forEach(function (it) {
      var x = 6 + (it.d * 330) / 30, c = it.k === 'overdue' ? 'var(--st-overdue-fg)' : it.k === 'due' ? 'var(--st-due-fg)' : 'var(--brand)';
      out += it.k === 'overdue'
        ? '<path d="M' + (x - 5) + ' 22 ' + x + ' 12 ' + (x + 5) + ' 22z" fill="' + c + '" stroke="var(--panel)" stroke-width="1"></path>'
        : '<circle cx="' + x + '" cy="' + (it.row ? 12 : 20) + '" r="4.500" fill="' + c + '" stroke="var(--panel)" stroke-width="2"></circle>';
    });
    return out + '</svg>';
  };

  /* Activity heatmap: weeks x 7 days. Missing day is hatched and labelled; zero is an empty outlined cell. */
  U.heat = function (weeks, label) {
    var cell = 30, gap = 4, left = 34, top = 16, w = left + 7 * (cell + gap), h = top + weeks.length * (cell + gap) + 2;
    var ramp = A.tokens.ramp, days = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
    var out = svgOpen(w, h, label) + '<defs><pattern id="hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="6" stroke="var(--ink2)" stroke-width="1.200"></line></pattern></defs>';
    days.forEach(function (d, i) { out += txt(left + i * (cell + gap) + cell / 2, 10, d, { anchor: 'middle', size: 10 }); });
    weeks.forEach(function (wk, r) {
      out += txt(0, top + r * (cell + gap) + 19, wk.l, { size: 10 });
      wk.d.forEach(function (v, c) {
        var x = left + c * (cell + gap), y = top + r * (cell + gap), fill, stroke = 'none', fg = 'var(--ink)';
        if (v === null) { fill = 'url(#hatch)'; stroke = 'var(--line2)'; }
        else if (v === undefined) { fill = 'none'; stroke = 'none'; }
        else if (v === 0) { fill = 'var(--panel)'; stroke = 'var(--line2)'; }
        else { var k = v >= 12 ? 4 : v >= 8 ? 3 : v >= 5 ? 2 : v >= 3 ? 1 : 0; fill = ramp[k]; fg = k >= 2 ? '#FFFFFF' : '#0E3D7E'; }
        if (v !== undefined) {
          out += '<rect x="' + x + '" y="' + y + '" width="' + cell + '" height="' + cell + '" rx="5" fill="' + fill + '" stroke="' + stroke + '"></rect>';
          out += txt(x + cell / 2, y + 19, v === null ? '' : String(v), { anchor: 'middle', size: 11, fill: fg, weight: wk.today === c ? 700 : 400 });
          if (wk.today === c) out += '<rect x="' + (x - 1.500) + '" y="' + (y - 1.500) + '" width="' + (cell + 3) + '" height="' + (cell + 3) + '" rx="6" fill="none" stroke="var(--ink)" stroke-width="1.500"></rect>';
        }
      });
    });
    return out + '</svg>';
  };

  /* Line chart for one compatible series, with an optional reference band and flagged points. */
  U.line = function (o) {
    var w = 342, h = 170, l = 36, r = 10, t = 12, b = 28, pw = w - l - r, ph = h - t - b;
    var min = o.min, max = o.max, n = o.pts.length;
    var inset = 28;
    var X = function (i) { return l + (n === 1 ? pw / 2 : inset + (i * (pw - 2 * inset)) / (n - 1)); };
    var Y = function (v) { return t + ph - ((v - min) / (max - min)) * ph; };
    var out = svgOpen(w, h, o.label), i;
    o.ticks.forEach(function (v) {
      out += '<line x1="' + l + '" y1="' + Y(v) + '" x2="' + (w - r) + '" y2="' + Y(v) + '" stroke="var(--line)" stroke-width="1"></line>' + txt(l - 6, Y(v) + 4, String(v), { anchor: 'end', size: 10 });
    });
    if (o.ref) {
      out += '<rect x="' + l + '" y="' + Y(o.ref[1]) + '" width="' + pw + '" height="' + (Y(o.ref[0]) - Y(o.ref[1])) + '" fill="var(--ref)" opacity=".16"></rect>' + txt(w - r - 4, Y(o.ref[1]) + 12, o.refLabel, { anchor: 'end', size: 10 });
    }
    var d = '';
    o.pts.forEach(function (p, k) { d += (k ? 'L' : 'M') + X(k).toFixed(1) + ' ' + Y(p.v).toFixed(1) + ' '; });
    out += '<path d="' + d + '" fill="none" stroke="var(--s1)" stroke-width="2" stroke-linejoin="round"></path>';
    o.pts.forEach(function (p, k) {
      var x = X(k), y = Y(p.v);
      out += p.flag
        ? '<path d="M' + (x - 6) + ' ' + (y + 5) + ' ' + x + ' ' + (y - 7) + ' ' + (x + 6) + ' ' + (y + 5) + 'z" fill="var(--st-due-fg)" stroke="var(--panel)" stroke-width="2"></path>'
        : '<circle cx="' + x + '" cy="' + y + '" r="5" fill="var(--s1)" stroke="var(--panel)" stroke-width="2"></circle>';
      if (p.show) out += txt(x, y - 11, p.t || String(p.v), { anchor: 'middle', size: 11, fill: 'var(--ink)', weight: 600 });
      out += txt(x, h - 8, p.d, { anchor: 'middle', size: 10 });
    });
    return out + '</svg>';
  };

  /* Simple vertical bars for one measure in one unit. Hatched bars mark a quote or estimate, never a settled amount. */
  U.bars = function (o) {
    var w = 342, h = 150, l = 8, t = 20, b = 26, n = o.items.length, bw = Math.min(46, (w - l * 2) / n - 14), step = (w - l * 2) / n, ph = h - t - b;
    var out = svgOpen(w, h, o.label) + '<defs><pattern id="qh" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="6" height="6" fill="var(--panel)"></rect><line x1="0" y1="0" x2="0" y2="6" stroke="var(--s1)" stroke-width="2.400"></line></pattern></defs>';
    out += '<line x1="' + l + '" y1="' + (t + ph) + '" x2="' + (w - l) + '" y2="' + (t + ph) + '" stroke="var(--line2)" stroke-width="1"></line>';
    o.items.forEach(function (it, i) {
      var x = l + i * step + (step - bw) / 2;
      if (it.v == null) {
        out += '<rect x="' + x + '" y="' + (t + ph - 26) + '" width="' + bw + '" height="26" rx="4" fill="none" stroke="var(--line2)" stroke-dasharray="3 3"></rect>' + txt(x + bw / 2, t + ph - 32, it.t || 'No data', { anchor: 'middle', size: 10 });
      } else {
        var bh = (it.v / o.max) * ph;
        out += '<path d="M' + x + ' ' + (t + ph) + 'V' + (t + ph - bh + 4) + 'a4 4 0 0 1 4-4h' + (bw - 8) + 'a4 4 0 0 1 4 4V' + (t + ph) + 'z" fill="' + (it.q ? 'url(#qh)' : 'var(--s1)') + '"' + (it.q ? ' stroke="var(--s1)" stroke-width="1.500"' : '') + '></path>' +
          txt(x + bw / 2, t + ph - bh - 5, it.t, { anchor: 'middle', size: 11, fill: 'var(--ink)', weight: 600 });
      }
      out += txt(x + bw / 2, h - 8, it.l, { anchor: 'middle', size: 10 });
    });
    return out + '</svg>';
  };

  /* Two-clock chart: rows = what Aidar knew, x = effective business date. Direct labels inside the segments. */
  U.bitemp = function (o) {
    var w = 342, l = 92, r = 8, t = 22, rowH = 30, pw = w - l - r, h = t + o.rows.length * (rowH + 10) + 20;
    var X = function (day) { return l + ((day - o.from) / (o.to - o.from)) * pw; };
    var out = svgOpen(w, h, o.label), i;
    o.ticks.forEach(function (d) {
      out += '<line x1="' + X(d) + '" y1="' + (t - 4) + '" x2="' + X(d) + '" y2="' + (t + o.rows.length * (rowH + 10)) + '" stroke="var(--line)" stroke-width="1"></line>' + txt(X(d) > w - 18 ? w : X(d), 12, 'Feb ' + d, { anchor: X(d) > w - 18 ? 'end' : 'middle', size: 10 });
    });
    o.rows.forEach(function (row, k) {
      var y = t + k * (rowH + 10);
      out += txt(0, y + 13, row.l1, { size: 10, fill: 'var(--ink)', weight: 600 }) + txt(0, y + 26, row.l2, { size: 10 });
      row.segs.forEach(function (s) {
        var x1 = X(s.a), x2 = X(s.b);
        out += '<rect x="' + (x1 + 1) + '" y="' + y + '" width="' + (x2 - x1 - 2) + '" height="' + rowH + '" rx="4" fill="' + s.c + '"></rect>' + txt(s.la === 'start' ? x1 + 9 : s.la === 'end' ? x2 - 9 : (x1 + x2) / 2, y + 19, s.t, { anchor: s.la || 'middle', size: 11, fill: '#FFFFFF', weight: 600 });
      });
    });
    (o.marks || []).forEach(function (m) {
      var y = t + m.row * (rowH + 10) + rowH / 2, x = X(m.day);
      out += '<circle cx="' + x + '" cy="' + y + '" r="6.500" fill="var(--panel)" stroke="var(--ink)" stroke-width="2"></circle>' + txt(x, y + 3.500, m.n, { anchor: 'middle', size: 9, fill: 'var(--ink)', weight: 700 });
    });
    out += txt(l, h - 6, 'Effective business date', { size: 10 });
    return out + '</svg>';
  };

  /* Day strip: agenda events on one time axis. A proposed (not yet written) change is drawn as an outline. */
  U.dayStrip = function (o) {
    var w = 342, h = 72, l = 4, r = 4, pw = w - l - r, X = function (hr) { return l + ((hr - o.from) / (o.to - o.from)) * pw; };
    var out = svgOpen(w, h, o.label), hr;
    for (hr = o.from; hr <= o.to; hr += 2) {
      out += '<line x1="' + X(hr) + '" y1="16" x2="' + X(hr) + '" y2="54" stroke="var(--line)" stroke-width="1"></line>' + txt(X(hr), 68, (hr < 10 ? '0' : '') + hr + ':00', { anchor: hr === o.from ? 'start' : hr === o.to ? 'end' : 'middle', size: 10 });
    }
    var lanes = o.events.some(function (e) { return e.lane === 1; });
    o.events.forEach(function (e) {
      var x1 = X(e.a), x2 = Math.max(X(e.b), x1 + 6);
      var y = lanes ? 21 + (e.lane || 0) * 15 : (e.past ? 28 : 22), hh = lanes ? 13 : (e.past ? 14 : 26);
      out += e.proposed
        ? '<rect x="' + x1 + '" y="20" width="' + (x2 - x1) + '" height="30" rx="4" fill="none" stroke="var(--st-approval-fg)" stroke-width="1.500" stroke-dasharray="4 3"></rect>'
        : '<rect x="' + x1 + '" y="' + y + '" width="' + (x2 - x1) + '" height="' + hh + '" rx="3" fill="' + (e.past ? 'var(--line2)' : 'var(--brand)') + '"></rect>';
    });
    if (o.clash) {
      out += '<rect x="' + (X(o.clash[0]) - 2) + '" y="17" width="' + (X(o.clash[1]) - X(o.clash[0]) + 4) + '" height="36" rx="4" fill="none" stroke="var(--st-due-fg)" stroke-width="2"></rect>' +
        txt(X(o.clash[1]) + 6, 30, 'Overlap', { size: 10, fill: 'var(--st-due-fg)', weight: 600 });
    }
    out += '<line x1="' + X(o.now) + '" y1="8" x2="' + X(o.now) + '" y2="56" stroke="var(--st-overdue-fg)" stroke-width="1.500"></line>' + txt(X(o.now) + 4, 12, 'Now ' + o.nowLabel, { size: 10, fill: 'var(--st-overdue-fg)', weight: 600 });
    return out + '</svg>';
  };

  /* Small evidence map: placed nodes and labelled edges. The product draws this with Cytoscape.js. */
  U.evmap = function (o) {
    var w = 342, h = o.h || 210, out = svgOpen(w, h, o.label), labels = '';
    o.edges.forEach(function (e) {
      var a = o.nodes[e[0]], b = o.nodes[e[1]], mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
      out += '<line x1="' + a.x + '" y1="' + a.y + '" x2="' + b.x + '" y2="' + b.y + '" stroke="var(--line2)" stroke-width="' + (e[3] ? 1.500 : 2) + '"' + (e[3] ? ' stroke-dasharray="5 4"' : '') + '></line>';
      labels += '<rect x="' + (mx - e[2].length * 2.900 - 6) + '" y="' + (my - 9) + '" width="' + (e[2].length * 5.800 + 12) + '" height="18" rx="9" fill="var(--panel)" stroke="var(--line)"></rect>' + txt(mx, my + 3.500, e[2], { anchor: 'middle', size: 10 });
    });
    o.nodes.forEach(function (n) {
      var bw = n.w || 104, bh = 40;
      out += '<rect x="' + (n.x - bw / 2) + '" y="' + (n.y - bh / 2) + '" width="' + bw + '" height="' + bh + '" rx="8" fill="' + (n.focus ? 'var(--brand)' : 'var(--panel)') + '" stroke="' + (n.focus ? 'var(--brand)' : 'var(--line2)') + '" stroke-width="1.200"></rect>' +
        txt(n.x, n.y - 3, n.t, { anchor: 'middle', size: 11, fill: n.focus ? 'var(--on-brand)' : 'var(--ink)', weight: 600 }) +
        txt(n.x, n.y + 11, n.s, { anchor: 'middle', size: 10, fill: n.focus ? 'var(--on-brand2)' : 'var(--ink2)' });
    });
    return out + labels + '</svg>';
  };
})(typeof window !== 'undefined' ? (window.AidarMock = window.AidarMock || {}) : (globalThis.AidarMock = globalThis.AidarMock || {}));
