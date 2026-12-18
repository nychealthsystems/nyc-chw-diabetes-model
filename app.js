(function () {
  'use strict';
  var M = window.ScalingModel;
  var DATA = window.SCALING_DATA;
  var GEO = 'uhf34';
  var N = DATA.geographies[GEO].rows;
  var p = M.defaults('low');
  var state = { mapMetric: 'gapPer1000', sortKey: 'gap', sortDir: -1, last: null };
  var SVGNS = 'http://www.w3.org/2000/svg';

  function el(tag, attrs, parent) {
    var e = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (k) {
      if (k === 'text') e.textContent = attrs[k]; else if (k === 'html') e.innerHTML = attrs[k]; else e.setAttribute(k, attrs[k]);
    });
    if (parent) parent.appendChild(e);
    return e;
  }
  function svg(tag, attrs, parent) {
    var e = document.createElementNS(SVGNS, tag);
    if (attrs) Object.keys(attrs).forEach(function (k) {
      if (attrs[k] === null || attrs[k] === undefined) return;
      if (k === 'text') e.textContent = attrs[k]; else e.setAttribute(k, attrs[k]);
    });
    if (parent) parent.appendChild(e);
    return e;
  }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

  function fmtParam(d, v) {
    if (d.unit === '$') return M.fmtMoney(v);
    if (d.unit === '%') return Math.round(v * 100) + '%';
    if (d.unit === 'x') return (Math.round(v * 100) / 100) + '\u00d7';
    if (d.unit === 'rate') return String(Math.round(v * 1000) / 1000);
    if (d.unit === 'years') return (Math.round(v * 100) / 100) + ' yr';
    if (d.unit === 'toggle') return v ? 'Yes' : 'No';
    if (d.key === 'chws') return Math.round(v).toLocaleString('en-US');
    return M.fmtNum(v);
  }

  // ---------- controls ----------
  function buildControls() {
    var host = document.getElementById('controls');
    host.innerHTML = '';
    var groups = {};
    M.PARAMS.forEach(function (d) {
      if (!groups[d.group]) {
        var det = el('details', { class: 'group' }, host);
        if (d.group === 'Workforce and cost' || d.group === 'Reach to enrollment') det.open = true;
        el('summary', { text: d.group }, det);
        groups[d.group] = det;
      }
      var box = el('div', { class: 'ctl' }, groups[d.group]);
      var lab = el('label', { for: 'in-' + d.key }, box);
      var name = el('span', { text: d.label }, lab);
      var info = el('span', { class: 'info', title: d.source, text: '\u24d8', tabindex: '0', role: 'button', 'aria-label': 'Source' }, name);
      info.addEventListener('click', function () { box.classList.toggle('show-src'); });
      info.addEventListener('keydown', function (e) { if (e.key === 'Enter') box.classList.toggle('show-src'); });
      var val = el('span', { class: 'val', id: 'val-' + d.key }, lab);
      var input;
      if (d.unit === 'choice') {
        input = el('select', { id: 'in-' + d.key }, box);
        d.options.forEach(function (o) { el('option', { value: o.value, text: o.label }, input); });
        input.value = p[d.key];
        input.addEventListener('change', function () { p[d.key] = input.value; clearPreset(); update(); });
        val.textContent = '';
      } else if (d.unit === 'toggle') {
        input = el('input', { id: 'in-' + d.key, type: 'checkbox' }, lab);
        input.checked = !!p[d.key];
        input.addEventListener('change', function () { p[d.key] = input.checked ? 1 : 0; clearPreset(); update(); });
        val.remove();
      } else {
        input = el('input', { id: 'in-' + d.key, type: 'range', min: d.min, max: d.max, step: d.step, value: p[d.key] }, box);
        input.addEventListener('input', function () { p[d.key] = parseFloat(input.value); clearPreset(); update(); });
      }
      el('div', { class: 'src', text: d.source }, box);
    });
  }
  function syncControls() {
    M.PARAMS.forEach(function (d) {
      var input = document.getElementById('in-' + d.key);
      if (!input) return;
      if (d.unit === 'toggle') input.checked = !!p[d.key];
      else input.value = p[d.key];
      var v = document.getElementById('val-' + d.key);
      if (v && d.unit !== 'choice') v.textContent = fmtParam(d, p[d.key]);
    });
  }
  function clearPreset() {
    document.querySelectorAll('.presets button').forEach(function (b) { b.classList.remove('active'); });
  }
  document.querySelectorAll('.presets button').forEach(function (b) {
    b.addEventListener('click', function () {
      var keepChws = p.chws, keepAlloc = p.allocation, keepShock = p.shock;
      p = M.defaults(b.getAttribute('data-preset'));
      p.chws = keepChws; p.allocation = keepAlloc; p.shock = keepShock;
      document.querySelectorAll('.presets button').forEach(function (x) { x.classList.toggle('active', x === b); });
      update();
    });
  });

  // ---------- summary flow: investment -> impact -> savings ----------
  function renderKpis(t) {
    var back = t.cityBackPerDollar;
    var steps = [
      ['CHW investment', M.fmtMoney(t.grossCost), 'a year for coverage work', [
        M.fmtNum(p.chws) + ' CHWs',
        M.fmtMoney(t.federalMatch) + ' back from the federal match'
      ]],
      ['Public health impact', M.fmtNum(t.additional), 'enrolled or kept on Medicaid', [
        M.fmtNum(t.usualPlace) + ' gain a usual place of care',
        M.fmtNum(t.visits) + ' more office visits'
      ]],
      ['Savings', M.fmtMoney(t.cityBenefit + t.patient), 'a year to the City, H+H and patients', [
        M.fmtMoney(t.cityBenefit) + ' less uncompensated care',
        back === null ? '' : '$' + M.fmtRatio(back) + ' back to the City and H+H per $1'
      ]]
    ];
    var host = document.getElementById('kpis');
    host.innerHTML = steps.map(function (st, i) {
      return (i ? '<div class="flow-arrow" aria-hidden="true">\u2192</div>' : '') +
        '<div class="flow-step"><div class="f-label">' + esc(st[0]) + '</div><div class="f-value">' + esc(st[1]) +
        '</div><div class="f-unit">' + esc(st[2]) + '</div><ul>' +
        st[3].filter(Boolean).map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul></div>';
    }).join('');
  }

  // ---------- funnel ----------
  function renderFunnel(t) {
    var steps = [
      ['Coverage gap', t.gap, 'Uninsured and eligible, or at risk of losing Medicaid'],
      ['Reached', t.reached, 'Contacted by a CHW'],
      ['Engaged', t.engaged, 'Worked with the CHW'],
      ['Enrolled or renewed', t.enrolled, 'Application or renewal completed'],
      ['Because of the CHW', t.additional, 'Would not have happened otherwise'],
      ['Usual place of care', t.usualPlace, 'Primary care access gained']
    ];
    var host = document.getElementById('funnel');
    host.innerHTML = '';
    var W = host.clientWidth || 700, rowH = 30, labW = 150, valW = 60;
    var s = svg('svg', { width: W, height: steps.length * rowH + 4, role: 'img', 'aria-label': 'Funnel from coverage gap to primary care access' }, host);
    var max = Math.max(t.gap, 1);
    steps.forEach(function (st, i) {
      var y = i * rowH + 2;
      var w = Math.max((W - labW - valW - 10) * st[1] / max, st[1] > 0 ? 1 : 0);
      svg('text', { x: 0, y: y + 18, class: 'bar-label', text: st[0] }, s);
      var r = svg('rect', { x: labW, y: y + 5, width: w, height: 18, rx: 3, fill: i === steps.length - 1 ? 'var(--accent-2)' : 'var(--accent)', opacity: 1 - i * 0.1 }, s);
      svg('title', { text: st[2] }, r);
      var pct = i > 0 && steps[i - 1][1] > 0 ? ' (' + M.fmtPct(st[1] / steps[i - 1][1]) + ')' : '';
      svg('text', { x: labW + w + 6, y: y + 18, class: 'bar-value', text: M.fmtNum(st[1]) + pct }, s);
    });
  }

  // ---------- saturation charts ----------
  function lineChart(hostId, pts, series, opts) {
    var host = document.getElementById(hostId);
    host.innerHTML = '';
    var W = Math.max(280, host.clientWidth || 380), H = 220, m = { l: 56, r: 14, t: opts.legend ? 28 : 12, b: 34 };
    var s = svg('svg', { width: '100%', height: H, viewBox: '0 0 ' + W + ' ' + H, preserveAspectRatio: 'xMinYMin meet', role: 'img', 'aria-label': opts.label }, host);
    var xmax = pts[pts.length - 1].chws;
    var ys = []; series.forEach(function (se) { pts.forEach(function (pt) { ys.push(se.get(pt)); }); });
    var ymin = Math.min(0, Math.min.apply(null, ys)), ymax = Math.max.apply(null, ys);
    if (opts.ymax !== undefined) ymax = Math.max(ymax, opts.ymax);
    if (!(ymax > ymin)) ymax = ymin + 1;
    // Round axis ticks: 1, 2, 2.5 or 5 times a power of ten.
    function niceStep(range, n) {
      var raw = range / n, pow = Math.pow(10, Math.floor(Math.log10(raw))), f = raw / pow;
      return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * pow;
    }
    var ystep = niceStep(ymax - ymin, 4);
    ymax = Math.ceil(ymax / ystep - 1e-9) * ystep;
    ymin = Math.floor(ymin / ystep + 1e-9) * ystep;
    var xstep = niceStep(xmax, 4);
    function X(v) { return m.l + (W - m.l - m.r) * v / xmax; }
    function Y(v) { return H - m.b - (H - m.t - m.b) * (v - ymin) / (ymax - ymin); }
    for (var yv = ymin; yv <= ymax + ystep * 1e-6; yv += ystep) {
      svg('line', { x1: m.l, x2: W - m.r, y1: Y(yv), y2: Y(yv), stroke: 'var(--line)' }, s);
      svg('text', { x: m.l - 6, y: Y(yv) + 4, 'text-anchor': 'end', class: 'axis', text: opts.fmt(yv, ystep) }, s);
    }
    for (var xv = 0; xv <= xmax + 1e-6; xv += xstep) {
      svg('text', { x: X(xv), y: H - m.b + 14, 'text-anchor': xv === 0 ? 'start' : (xv + xstep > xmax + 1e-6 ? 'end' : 'middle'), class: 'axis', text: Math.round(xv).toLocaleString('en-US') }, s);
    }
    svg('text', { x: (m.l + W - m.r) / 2, y: H - 4, 'text-anchor': 'middle', class: 'axis', text: 'CHWs (all roles)' }, s);
    series.forEach(function (se) {
      var d = pts.map(function (pt, i) { return (i ? 'L' : 'M') + X(pt.chws).toFixed(1) + ',' + Y(se.get(pt)).toFixed(1); }).join('');
      svg('path', { d: d, fill: 'none', stroke: se.color, 'stroke-width': 2 }, s);
      var cur = opts.current;
      if (cur !== undefined && cur <= xmax) {
        var q = Object.assign({}, p, { chws: cur });
        var tt = M.run(N, q).total;
        svg('circle', { cx: X(cur), cy: Y(se.getTotal(tt)), r: 4.5, fill: se.color, stroke: '#fff', 'stroke-width': 1.5 }, s);
      }
    });
    if (opts.legend) {
      var lx = m.l;
      series.forEach(function (se) {
        svg('rect', { x: lx, y: 8, width: 12, height: 3, fill: se.color }, s);
        svg('text', { x: lx + 16, y: 13, class: 'axis', text: se.name }, s);
        lx += 14 + se.name.length * 6 + 12;
      });
    }
  }

  function renderSaturation() {
    // Where adding CHWs stops paying off: marginal gain per 100 CHWs falls below 10% of the first 100's.
    var first = M.run(N, Object.assign({}, p, { chws: 100 })).total.coverageYears;
    var sat = null;
    for (var c = 100; c <= 10000; c += 100) {
      var a = M.run(N, Object.assign({}, p, { chws: c })).total.coverageYears;
      var b = M.run(N, Object.assign({}, p, { chws: c + 100 })).total.coverageYears;
      if (first > 0 && (b - a) < 0.1 * first) { sat = c; break; }
    }
    // Show far enough to see the curve flatten, and the current setting.
    var xmax = Math.max(2000, p.chws * 1.5, sat ? sat * 1.5 : 10000);
    xmax = Math.min(10000, Math.ceil(xmax / 1000) * 1000);
    var step = xmax / 80;
    var pts = M.curve(N, p, xmax, step);
    lineChart('sat-gap', pts, [{
      name: 'Gap closed', color: 'var(--accent)',
      get: function (pt) { return pt.gapClosedShare; },
      getTotal: function (t) { return t.gapClosedShare; }
    }], { label: 'Share of coverage gaps closed by workforce size', fmt: function (v, st) { return (st < 0.01 ? (Math.round(v * 1000) / 10) : Math.round(v * 100)) + '%'; }, current: p.chws });
    lineChart('sat-city', pts, [
      { name: 'City savings', color: 'var(--good)', get: function (pt) { return pt.cityBenefit; }, getTotal: function (t) { return t.cityUncomp - t.cityMedicaid; } },
      { name: 'City cost', color: 'var(--accent-2)', get: function (pt) { return pt.netCityCost; }, getTotal: function (t) { return t.netCityCost; } }
    ], { label: 'City savings and City cost by workforce size', fmt: M.fmtMoney, current: p.chws, legend: true });

    var maxShare = p.engagement * p.completion * p.additional;
    var note = 'With these assumptions, at most ' + Math.round(maxShare * 100) + '% of coverage gaps can close, because engagement, enrollment and the CHW\u2019s added effect each stop short of 100%. ';
    note += sat ? 'Past about ' + M.fmtNum(sat) + ' CHWs, each added 100 CHWs gains less than a tenth of what the first 100 did.' : 'The workforce does not reach saturation within 10,000 CHWs.';
    var be = null;
    for (var c2 = 25; c2 <= 10000; c2 += 25) {
      var tt = M.run(N, Object.assign({}, p, { chws: c2 })).total;
      if (tt.cityNet < 0) { be = c2; break; }
    }
    if (be !== null && be <= 100) note += ' The City spends more than it saves at every size shown, and the gap widens as the workforce grows.';
    else if (be) note += ' The City saves more than it spends only up to about ' + M.fmtNum(be - 25) + ' CHWs; past that, its cost grows faster than its savings.';
    else note += ' The City saves more than it spends at every size shown.';
    document.getElementById('sat-note').textContent = note;
  }

  // ---------- City and H+H dollars ----------
  function renderDollars(t) {
    var host = document.getElementById('dollars');
    host.innerHTML = '';
    var rows = [
      ['City cost of CHW coverage work', t.grossCost, 'var(--accent-2)', 'Before the federal match'],
      ['Federal match revenue', t.federalMatch, 'var(--good)', 'Medicaid administrative match on coverage time'],
      ['Medicaid payments to H+H', t.hhMedicaid, 'var(--accent)', 'For newly covered patients\u2019 care at H+H; most of it pays for care H+H gave free before'],
      ['City and H+H uncompensated care avoided', t.cityBenefit, 'var(--good)', 'Care no longer given free, City share'],
      ['of which complications prevented', t.compCity, 'var(--good)', 'Avoidable hospital stays and emergency visits that no longer happen'],
      ['Whitepaper benchmark at $' + M.fmtRatio(p.benchmarkRoi) + ' per $1', t.benchmarkReturn, 'var(--ink-3)', 'What the same CHW spending would return at the 10,000 CHWs whitepaper\u2019s rate']
    ];
    var W = host.clientWidth || 700, labW = Math.min(300, W * 0.42), rowH = 30, H = rows.length * rowH + 8;
    var s = svg('svg', { width: W, height: H, role: 'img', 'aria-label': 'City and H+H dollars per year at the current workforce' }, host);
    var max = Math.max.apply(null, rows.map(function (r) { return r[1]; })) || 1;
    var barW = W - labW - 70;
    rows.forEach(function (r, i) {
      var y = i * rowH + 4, w = Math.max(1, barW * r[1] / max), sub = r[0].indexOf('of which') >= 0;
      var g = svg('g', {}, s);
      svg('title', { text: r[3] }, g);
      svg('text', { x: sub ? 14 : 0, y: y + 17, class: sub ? 'bar-sub' : 'bar-label', text: r[0] }, g);
      svg('rect', { x: labW, y: y + 5, width: w, height: 18, rx: 3, fill: r[2], opacity: sub ? 0.55 : 1,
        'stroke-dasharray': i === rows.length - 1 ? '4 3' : null, stroke: i === rows.length - 1 ? 'var(--ink-2)' : 'none',
        'fill-opacity': i === rows.length - 1 ? 0.25 : 1 }, g);
      svg('text', { x: labW + w + 6, y: y + 18, class: 'bar-value', text: M.fmtMoney(r[1]) }, g);
    });
    var back = t.cityBackPerDollar;
    var note = 'Each $1 of CHW cost brings back ' + (back === null ? '\u2013' : '$' + M.fmtRatio(back)) +
      ' to the City and H+H (federal match plus uncompensated care avoided), against $' + M.fmtRatio(p.benchmarkRoi) +
      ' in the whitepaper. Medicaid payments to H+H are revenue, and most of them pay for care H+H gave free before, so they are not added on top. ' +
      'The whitepaper\u2019s figure counts Medicaid savings from intensive CHW support for people already covered; this model counts only what Medicaid enrollment brings.';
    document.getElementById('dollars-note').textContent = note;
  }

  // ---------- map ----------
  var METRICS = {
    gapPer1000: { label: 'Coverage gaps per 1,000 adults with diabetes (18\u201364)', get: function (r) { return r.pool.adults ? 1000 * r.pool.gap / r.pool.adults : 0; }, fmt: M.fmtNum },
    gap: { label: 'Adults with diabetes with a coverage gap', get: function (r) { return r.pool.gap; }, fmt: M.fmtNum },
    chws: { label: 'CHWs assigned', get: function (r) { return r.out.chws; }, fmt: M.fmtNum },
    closed: { label: 'Share of coverage gaps closed', get: function (r) { return r.out.gapClosedShare; }, fmt: M.fmtPct },
    coverageYears: { label: 'Added coverage-years', get: function (r) { return r.out.coverageYears; }, fmt: M.fmtNum },
    usualPlace: { label: 'Gained a usual place of care', get: function (r) { return r.out.usualPlace; }, fmt: M.fmtNum },
    city: { label: 'City uncompensated care avoided', get: function (r) { return r.out.cityUncomp - r.out.cityMedicaid; }, fmt: M.fmtMoney },
    prevalence: { label: 'Diabetes prevalence (adults)', get: function (r) { return r.n.prevalence / 100; }, fmt: M.fmtPct },
    uninsured: { label: 'Uninsured, adults 19\u201364', get: function (r) { return r.n.uninsuredPct / 100; }, fmt: M.fmtPct },
    medicaid: { label: 'Medicaid only, adults 19\u201364', get: function (r) { return r.n.medicaidPct / 100; }, fmt: M.fmtPct }
  };
  function buildMetricSelect() {
    var sel = document.getElementById('map-metric');
    Object.keys(METRICS).forEach(function (k) { el('option', { value: k, text: METRICS[k].label }, sel); });
    sel.value = state.mapMetric;
    sel.addEventListener('change', function () { state.mapMetric = sel.value; renderMap(state.last); });
  }

  var proj = null;
  function makeProjection(W, H) {
    var minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    var k = Math.cos(40.7 * Math.PI / 180);
    function each(c, f) { if (typeof c[0] === 'number') f(c); else c.forEach(function (x) { each(x, f); }); }
    DATA.geographies[GEO].geo.features.forEach(function (f) { each(f.geometry.coordinates, function (pt) {
      var x = pt[0] * k, y = pt[1]; minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y);
    }); });
    var s = Math.min(W / (maxX - minX), H / (maxY - minY));
    var ox = (W - s * (maxX - minX)) / 2, oy = (H - s * (maxY - minY)) / 2;
    return function (pt) { return [ox + (pt[0] * k - minX) * s, oy + (maxY - pt[1]) * s]; };
  }
  function pathFor(geom) {
    var polys = geom.type === 'Polygon' ? [geom.coordinates] : geom.coordinates;
    return polys.map(function (poly) {
      return poly.map(function (ring) {
        return ring.map(function (pt, i) { var q = proj(pt); return (i ? 'L' : 'M') + q[0].toFixed(1) + ',' + q[1].toFixed(1); }).join('') + 'Z';
      }).join('');
    }).join('');
  }
  var SEQ = ['var(--seq-0)', 'var(--seq-1)', 'var(--seq-2)', 'var(--seq-3)', 'var(--seq-4)', 'var(--seq-5)'];
  function renderMap(res) {
    var host = document.getElementById('map');
    host.innerHTML = '';
    var W = host.clientWidth || 700, H = Math.round(W * 0.85);
    H = Math.min(H, 620);
    proj = makeProjection(W, H);
    var metric = METRICS[state.mapMetric];
    var byCode = {}; res.rows.forEach(function (r) { byCode[r.n.code] = r; });
    var vals = res.rows.map(function (r) { return metric.get(r); }).sort(function (a, b) { return a - b; });
    // Six quantile classes
    var breaks = [];
    for (var i = 1; i < 6; i++) breaks.push(vals[Math.floor(i * vals.length / 6)]);
    function cls(v) { var c = 0; while (c < breaks.length && v >= breaks[c]) c++; return c; }
    var s = svg('svg', { width: W, height: H, role: 'img', 'aria-label': 'Map of ' + metric.label + (GEO === 'cd' ? ' by community district' : ' by UHF34 neighborhood') }, host);
    var tip = document.getElementById('tooltip');
    DATA.geographies[GEO].geo.features.forEach(function (f) {
      var r = byCode[f.properties.code];
      if (!r) return;
      var v = metric.get(r);
      var path = svg('path', { d: pathFor(f.geometry), fill: SEQ[cls(v)] }, s);
      path.addEventListener('mousemove', function (e) {
        var box = host.getBoundingClientRect();
        tip.hidden = false;
        tip.innerHTML = '<b>' + esc(r.n.name) + '</b>' + esc(metric.label) + ': ' + esc(metric.fmt(v)) +
          '<br>Adults with diabetes: ' + esc(M.fmtNum(r.n.diabetes)) + ' (' + esc(Math.round(r.n.prevalence)) + '%' + (r.n.flag ? ', estimate unreliable' : '') + ')' +
          '<br>Coverage gap: ' + esc(M.fmtNum(r.pool.gap)) + '; CHWs: ' + esc(M.fmtNum(r.out.chws)) +
          '<br>Gap closed: ' + esc(M.fmtPct(r.out.gapClosedShare));
        var x = e.clientX - box.left + 12, y = e.clientY - box.top + 12;
        if (x > W - 270) x = x - 290;
        tip.style.left = x + 'px'; tip.style.top = y + 'px';
      });
      path.addEventListener('mouseleave', function () { tip.hidden = true; });
    });
    var lg = document.getElementById('legend');
    var edges = [vals[0]].concat(breaks).concat([vals[vals.length - 1]]);
    lg.innerHTML = '<span>' + esc(metric.label) + ':</span>' + SEQ.map(function (c, i) {
      return '<span class="sw" style="background:' + c + '" title="' + esc(metric.fmt(edges[i]) + ' to ' + metric.fmt(edges[i + 1])) + '"></span>';
    }).join('') + '<span>' + esc(metric.fmt(edges[0])) + ' to ' + esc(metric.fmt(edges[edges.length - 1])) + '</span>';
  }

  // ---------- table ----------
  var COLS = [
    ['name', 'Area', function (r) { return r.n.name; }, function (v, r) { return esc(v) + (r.n.flag ? ' <span class="flag" title="Prevalence estimate should be interpreted with caution">*</span>' : ''); }],
    ['borough', 'Borough', function (r) { return r.n.borough; }, esc],
    ['diabetes', 'Adults with diabetes', function (r) { return r.n.diabetes; }, M.fmtNum],
    ['prevalence', 'Prevalence', function (r) { return r.n.prevalence / 100; }, M.fmtPct],
    ['uninsured', 'Uninsured 19\u201364', function (r) { return r.n.uninsuredPct / 100; }, M.fmtPct],
    ['gap', 'Coverage gap', function (r) { return r.pool.gap; }, M.fmtNum],
    ['chws', 'CHWs', function (r) { return r.out.chws; }, M.fmtNum],
    ['reached', 'Reached', function (r) { return r.out.reached; }, M.fmtNum],
    ['additional', 'Enrolled because of CHW', function (r) { return r.out.additional; }, M.fmtNum],
    ['closed', 'Gap closed', function (r) { return r.out.gapClosedShare; }, M.fmtPct],
    ['usual', 'Usual place of care', function (r) { return r.out.usualPlace; }, M.fmtNum],
    ['patient', 'Patient savings', function (r) { return r.out.patient; }, M.fmtMoney],
    ['city', 'City savings', function (r) { return r.out.cityUncomp - r.out.cityMedicaid; }, M.fmtMoney]
  ];
  function renderTable(res) {
    var tbl = document.getElementById('table');
    var col = COLS.filter(function (c) { return c[0] === state.sortKey; })[0] || COLS[5];
    var rows = res.rows.slice().sort(function (a, b) {
      var x = col[2](a), y = col[2](b);
      if (typeof x === 'string') return state.sortDir * x.localeCompare(y);
      return state.sortDir * (x - y);
    });
    var h = '<thead><tr>' + COLS.map(function (c) {
      var arrow = c[0] === state.sortKey ? (state.sortDir > 0 ? ' \u25b2' : ' \u25bc') : '';
      return '<th data-k="' + c[0] + '">' + esc(c[1]) + arrow + '</th>';
    }).join('') + '</tr></thead><tbody>';
    rows.forEach(function (r) {
      h += '<tr>' + COLS.map(function (c) { return '<td>' + c[3](c[2](r), r) + '</td>'; }).join('') + '</tr>';
    });
    var t = res.total;
    h += '</tbody><tfoot><tr><td><b>New York City</b></td><td></td><td>' + M.fmtNum(N.reduce(function (a, n) { return a + n.diabetes; }, 0)) +
      '</td><td></td><td></td><td>' + M.fmtNum(t.gap) + '</td><td>' + M.fmtNum(t.chws) + '</td><td>' + M.fmtNum(t.reached) + '</td><td>' + M.fmtNum(t.additional) +
      '</td><td>' + M.fmtPct(t.gapClosedShare) + '</td><td>' + M.fmtNum(t.usualPlace) + '</td><td>' + M.fmtMoney(t.patient) + '</td><td>' + M.fmtMoney(t.cityUncomp - t.cityMedicaid) + '</td></tr></tfoot>';
    tbl.innerHTML = h;
    tbl.querySelectorAll('th').forEach(function (th) {
      th.addEventListener('click', function () {
        var k = th.getAttribute('data-k');
        if (state.sortKey === k) state.sortDir *= -1; else { state.sortKey = k; state.sortDir = (k === 'name' || k === 'borough') ? 1 : -1; }
        renderTable(state.last);
      });
    });
  }

  function downloadCsv() {
    var res = state.last;
    var head = [(GEO === 'cd' ? 'cd_code' : 'uhf34_code'), (GEO === 'cd' ? 'community_district' : 'neighborhood'), 'borough', 'adults_with_diabetes', 'diabetes_prevalence_pct', 'uninsured_19_64_pct', 'medicaid_only_19_64_pct',
      'adults_with_diabetes_18_64', 'coverage_gap', 'chws', 'reached', 'engaged', 'enrolled_or_renewed', 'enrolled_because_of_chw', 'gap_closed_pct',
      'coverage_years', 'gained_usual_place_of_care', 'added_office_visits', 'patient_oop_savings', 'city_uncompensated_care_avoided', 'city_complication_costs_avoided', 'new_medicaid_dollars', 'federal_medicaid_dollars', 'medicaid_payments_to_hh'];
    var lines = [head.join(',')];
    function r0(x) { return Math.round(x); }
    res.rows.forEach(function (r) {
      lines.push([r.n.code, '"' + r.n.name + '"', r.n.borough, r.n.diabetes, r.n.prevalence, r.n.uninsuredPct, r.n.medicaidPct,
        r0(r.pool.adults), r0(r.pool.gap), Math.round(r.out.chws * 10) / 10, r0(r.out.reached), r0(r.out.engaged), r0(r.out.enrolled), r0(r.out.additional),
        Math.round(r.out.gapClosedShare * 100), r0(r.out.coverageYears), r0(r.out.usualPlace), r0(r.out.visits), r0(r.out.patient),
        r0(r.out.cityUncomp - r.out.cityMedicaid), r0(r.out.compCity), r0(r.out.medicaidDollars), r0(r.out.federalDollars), r0(r.out.hhMedicaid)].join(','));
    });
    lines.push('');
    lines.push('# Assumptions used');
    M.PARAMS.forEach(function (d) { lines.push('# ' + d.key + ',' + p[d.key]); });
    var blob = new Blob([lines.join('\n')], { type: 'text/csv' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'scaling-chw-impact-diabetes-' + GEO + '.csv';
    document.body.appendChild(a); a.click(); a.remove();
  }

  // ---------- about ----------
  function renderAbout() {
    var html = '';
    html += '<h2>What this tool asks</h2>';
    html += '<p>If the City puts community health workers (CHWs) to work helping adults with diabetes get and keep Medicaid, how many people gain coverage, what happens to their access to primary care, and what does it mean for their out-of-pocket costs and for the City\u2019s budget? And at what point does adding more CHWs stop adding much, because most of the people they can help have been reached?</p>';
    html += '<p>Diabetes is the test case because people with diabetes need steady primary care and medicines, so a gap in coverage costs them, and the public hospitals that treat them, more than it costs most people.</p>';

    html += '<h2>Methods: the pathway</h2>';
    html += '<p>The model follows each year of CHW coverage work through four steps. Each step is a share of the one before it, and each share is a slider.</p>';
    html += '<div class="pathway">' +
      '<div class="step"><b>1. Reach</b>CHWs contact adults with diabetes in the area where they work. Contacts are spread over everyone aged 18 to 64 with diabetes; targeting raises the share of contacts who have a coverage gap. Reach saturates: the share of people with gaps reached is 1 \u2212 e<sup>\u2212(targeting \u00d7 contacts \u00f7 adults with diabetes)</sup>.</div><div class="arrow">\u2192</div>' +
      '<div class="step"><b>2. Engagement</b>A share of the people reached work with the CHW on their coverage.</div><div class="arrow">\u2192</div>' +
      '<div class="step"><b>3. Medicaid enrollment</b>A share of engaged people complete enrollment or renewal. Only the share that would not have happened without the CHW is counted, and each one adds a set number of coverage-years.</div><div class="arrow">\u2192</div>' +
      '<div class="step"><b>4. Primary care access</b>Each coverage-year raises the chance of having a usual place of care and adds office visits, at the rates the Oregon Health Insurance Experiment found.</div>' +
      '</div>';
    html += '<h3>Who has a coverage gap</h3>';
    html += '<p>In each area, adults with diabetes aged 18 to 64 come from the 2025 diabetes report\u2019s counts times the under-65 share. Two groups have a gap a CHW can close:</p><ul>' +
      '<li><b>Uninsured and eligible:</b> the area\u2019s uninsured rate for adults 19 to 64 (Census ACS), adjusted for people with diabetes, times the share eligible for Medicaid or the Essential Plan.</li>' +
      '<li><b>At risk of losing Medicaid:</b> the area\u2019s Medicaid-only rate, times the yearly rate of complete coverage loss, times the share of losses that come from paperwork rather than a change in eligibility.</li></ul>';
    html += '<p>The process rates (contacts per CHW, engagement, enrollment, added effect, coverage-years) are placeholders. They are built to be replaced by process measures from DOHMH coverage programs: people contacted, people engaged, applications and renewals completed, and coverage kept 12 months later. The 10% yearly rate of coverage loss comes from national Medicaid enrollment records: KFF and MACPAC find that 8 to 12% of adult enrollees leave Medicaid and come back within a year, which is mostly paperwork churn.</p>';

    html += '<h3>What is counted, and what is not</h3>';
    html += '<p>Only impacts that follow from Medicaid enrollment are counted:</p><ul>' +
      '<li><b>Primary care access:</b> people gaining a usual place of care, and added office visits.</li>' +
      '<li><b>Patients:</b> lower out-of-pocket costs.</li>' +
      '<li><b>The City:</b> less uncompensated care at NYC Health + Hospitals and City-funded sites, minus any City share of new Medicaid spending.</li>' +
      '<li><b>Complications prevented:</b> avoidable hospital stays and emergency visits that coverage and primary care prevent. Without the CHW the person would have stayed uninsured, so these costs are part of the uncompensated care avoided; the City and H+H share is shown as a slice of it, not added on top. Once someone is covered, the rest of the saving goes to Medicaid.</li>' +
      '<li><b>Medicaid payments to H+H:</b> the share of new Medicaid spending paid to H+H for newly covered patients\u2019 care. This is revenue, and most of it pays for care H+H was giving free, so it is shown beside the savings, not added to them.</li>' +
      '<li><b>New Medicaid dollars:</b> Medicaid spending on newly covered people that flows to NYC providers, and the federal part of it. This overlaps with the City savings, since some of that spending replaces care H+H was giving free, so the two should not be added.</li></ul>';
    html += '<p>Not counted: other things CHWs do, such as resolving medical bills, care coordination, help with food or housing, or fewer hospital stays from closer diabetes management beyond what coverage brings. Those can be large, but they do not come from enrollment and would need their own evidence. Health outcomes such as A1C or deaths are also not counted. The Oregon experiment found coverage raised diabetes diagnosis and medication use but did not detect a change in A1C within two years.</p>';

    html += '<h3>Costs</h3>';
    html += '<p>The City\u2019s cost is the number of CHWs times their fully loaded cost times the share of their time spent on coverage work. When the match is on, half of that is claimed back as federal Medicaid administrative funding. City savings per dollar compares City uncompensated care avoided with the City\u2019s cost after the match.</p>';
    html += '<p>The City and H+H dollars chart sets the federal match, Medicaid payments to H+H and uncompensated care avoided (with the part from prevented complications) against the City\u2019s cost, and compares them with the $2.47 return per $1 that the 10,000 CHWs whitepaper cites from the IMPaCT program. The two returns measure different things: IMPaCT counts Medicaid savings from intensive CHW support for people who already have coverage, while this model counts only what Medicaid enrollment brings.</p>';
    html += '<h3>Starting values</h3><p>The page opens on the cautious values. For the gain in having a usual place of care, cautious uses the ActionHealth NYC trial among uninsured immigrant New Yorkers, the primary care source in the Health Department\u2019s 2026 public charge simulation (Nadhamuni et al.), which is lower than Oregon\u2019s estimate. The process rates in the cautious set are placeholders at the low end and compound, so cautious results are small; program data should replace them.</p>';

    html += '<h3>Where CHWs work</h3>';
    html += '<p>CHWs can be spread in proportion to people with coverage gaps, weighted further toward areas where more adults with diabetes have poor A1C control (A1C above 9%, from the A1C Registry by UHF42 neighborhood), in proportion to adults with diabetes, or evenly. Saturation happens area by area, so how CHWs are spread, and whether you look at neighborhoods or districts, changes the citywide result a little.</p>';

    html += '<h2>Assumptions and their sources</h2><table><thead><tr><th>Assumption</th><th>Cautious</th><th>Middle</th><th>Optimistic</th><th>Source</th></tr></thead><tbody>';
    M.PARAMS.forEach(function (d) {
      if (d.unit === 'choice') return;
      html += '<tr><td>' + esc(d.label) + '</td><td>' + esc(fmtParam(d, d.low)) + '</td><td>' + esc(fmtParam(d, d.mid)) + '</td><td>' + esc(fmtParam(d, d.high)) + '</td><td>' + esc(d.source) + '</td></tr>';
    });
    html += '</tbody></table>';

    html += '<h2>Data</h2><ul>' +
      '<li><b>Adults with diabetes and prevalence by UHF34 neighborhood:</b> NYC Health Department, <a href="https://www.nyc.gov/assets/doh/downloads/pdf/diabetes/2025-diabetes-city-council-report.pdf">2025 diabetes report to the City Council</a> (Community Health Survey 2022). Neighborhoods marked * have prevalence estimates the report says to interpret with caution. File: <code>data/uhf34_diabetes_2022.csv</code>.</li>' +
      '<li><b>A1C above 9%:</b> NYC A1C Registry, 2022, by UHF42 neighborhood, from the Health Department\u2019s <a href="https://a816-dohbesp.nyc.gov/IndicatorPublic/data-explorer/chronic-disease/">Environment & Health Data Portal</a> (indicator 2466). Each ZIP area takes its UHF42 value through the portal\u2019s ZIP to UHF42 crosswalk; UHF34 and district values are averages weighted by adults with diabetes. The same portal\u2019s UHF34 diabetes counts match the 2025 report. Files: <code>data/uhf42_a1c_2022.csv</code> and <code>data/uhf34_a1c_2022.csv</code>.</li>' +
      '<li><b>Community districts:</b> the 2025 report does not give diabetes by community district, so district counts are estimates. Each UHF34 neighborhood\u2019s count is shared across its ZIP areas in proportion to adults aged 19 to 64, assuming the same prevalence across the neighborhood; each ZIP area is then split across districts by land area and summed. District prevalence is the adult-weighted average of the neighborhood rates, and is marked * when most of it rests on estimates the report says to interpret with caution. Citywide totals match the neighborhood view. Files: <code>data/cd_estimates_2022.csv</code> and <code>data/modzcta_to_cd.csv</code>; script: <code>scripts/prep_cd.py</code>.</li>' +
      '<li><b>Uninsured and Medicaid-only rates, adults 19 to 64:</b> U.S. Census Bureau, American Community Survey 2020\u20132024 five-year estimates, table B27010, by ZIP Code Tabulation Area, summed to UHF34 neighborhoods. Files: <code>data/uhf34_coverage_acs2024.csv</code> and <code>data/zcta_to_uhf34.csv</code>.</li>' +
      '<li><b>Boundaries:</b> UHF34 and modified ZCTA boundaries from the NYC Health Department\u2019s <a href="https://github.com/nycehs/NYC_geography">NYC_geography</a> repository; community district boundaries from the <a href="https://github.com/nychealth/EHDP-data">EHDP-data</a> repository. ZIP areas are assigned to the neighborhood that holds their center.</li></ul>';

    html += '<h2>References</h2><ul>' +
      '<li>Baicker K, Taubman SL, Allen HL, et al. The Oregon experiment: effects of Medicaid on clinical outcomes. N Engl J Med. 2013;368(18):1713\u201322. <a href="https://doi.org/10.1056/NEJMsa1212321">doi:10.1056/NEJMsa1212321</a></li>' +
      '<li>Abdul Latif Jameel Poverty Action Lab (J-PAL). <a href="https://www.povertyactionlab.org/evaluation/oregon-health-insurance-experiment-united-states">Oregon Health Insurance Experiment</a>.</li>' +
      '<li>Gotanda H, Jha AK, Kominski GF, Tsugawa Y. Out-of-pocket spending and financial burden among low income adults after Medicaid expansions in the United States. BMJ. 2020;368:m40. <a href="https://doi.org/10.1136/bmj.m40">doi:10.1136/bmj.m40</a></li>' +
      '<li>Majerol M, Tolbert J, Damico A. <a href="https://www.kff.org/medicaid/health-care-spending-among-low-income-households-with-and-without-medicaid/">Health care spending among low-income households with and without Medicaid</a>. Kaiser Family Foundation; 2016.</li>' +
      '<li>Sugar S, Peters C, DeLew N, Sommers BD. <a href="https://aspe.hhs.gov/sites/default/files/documents/5f6e4d78d867b6691df12d1512787470/medicaid-churning-ib.pdf">Medicaid churning and continuity of care</a>. ASPE Issue Brief HP-2021-10; 2021.</li>' +
      '<li>KFF. <a href="https://www.kff.org/medicaid/issue-brief/medicaid-enrollment-churn-and-implications-for-continuous-coverage-policies/">Medicaid enrollment churn and implications for continuous coverage policies</a>. Analysis of T-MSIS Analytic Files, 2018.</li>' +
      '<li>MACPAC. <a href="https://www.macpac.gov/wp-content/uploads/2022/04/Churn-and-Coverage-Transitions.pdf">Churn and coverage transitions</a>. 2022. T-MSIS 2018 linked to federal marketplace data.</li>' +
      '<li>Gruber J, Han T, Kremer M, et al. Reducing frictions in healthcare access: the ActionHealth NYC experiment for undocumented immigrants. American Economic Review: Insights. 2023. <a href="https://www.aeaweb.org/doi/10.1257/aeri.20220126">doi:10.1257/aeri.20220126</a></li>' +
      '<li>Kangovi S, Mitra N, Grande D, Long JA, Asch DA. Evidence-based community health worker program addresses unmet social needs and generates positive return on investment. Health Affairs. 2020;39(2):207\u2013213. <a href="https://pmc.ncbi.nlm.nih.gov/articles/PMC8564553/">PMC8564553</a></li>' +
      '<li>Taubman SL, Allen HL, Wright BJ, Baicker K, Finkelstein AN. Medicaid increases emergency-department use: evidence from Oregon\u2019s Health Insurance Experiment. Science. 2014;343(6168):263\u20138. <a href="https://doi.org/10.1126/science.1246183">doi:10.1126/science.1246183</a></li>' +
      '<li>New York State SPARCS inpatient discharges, 2024.</li>' +
      '<li>Nadhamuni K, Curcio, Solomon, Lim, Van Wye, Parakh. The 2026 public charge rule and long-term health impacts among NYC immigrants: a simulation study. <a href="https://www.medrxiv.org/content/10.64898/2026.07.23.26358686v1">medRxiv preprint</a>, 2026 (not peer reviewed).</li>' +
      '<li>NYC Health Department. <a href="https://www.nyc.gov/assets/doh/downloads/pdf/about/community-health-worker-report-2025.pdf">Community health workers at scale in NYC</a>. 2025.</li>' +
      '<li>Parker ED, Lin J, Mahoney T, et al. Economic costs of diabetes in the U.S. in 2022. Diabetes Care. 2024. <a href="https://doi.org/10.2337/dci23-0085">doi:10.2337/dci23-0085</a></li>' +
      '<li>Federal Medicaid administrative match: 42 CFR 433.15(b)(7).</li></ul>';

    html += '<h2>Caveats</h2><ul>' +
      '<li>This is a planning model. Its process rates are placeholders until program data replace them, and its results move a lot with the added-effect and targeting assumptions.</li>' +
      '<li>Diabetes counts are for all adults; the under-65 share and the uninsured adjustment for people with diabetes are assumptions.</li>' +
      '<li>The uninsured rate includes people who are not eligible for Medicaid; the eligibility slider handles this only on average, not by area.</li>' +
      '<li>Oregon\u2019s effects come from low-income adults in Portland in 2009\u201310 and may differ in NYC today.</li>' +
      '<li>Federal policy changes in 2026, including new Medicaid work and renewal rules and the public charge rule, may widen coverage gaps. The policy-change slider is a rough way to explore that; it is not an estimate of those rules.</li></ul>';

    html += '<h2>Using the numbers elsewhere</h2><p>The Download CSV button saves the results for the areas shown (neighborhoods or districts) at the current settings, with the assumptions listed at the bottom, ready for Datawrapper. The model itself is in <code>model.js</code> and runs without the page.</p>';
    document.getElementById('about').innerHTML = html;
  }

  // ---------- tabs ----------
  document.querySelectorAll('.tabs button').forEach(function (b) {
    b.addEventListener('click', function () {
      var tab = b.getAttribute('data-tab');
      document.querySelectorAll('.tabs button').forEach(function (x) { x.setAttribute('aria-selected', x === b ? 'true' : 'false'); });
      document.getElementById('tab-model').hidden = tab !== 'model';
      document.getElementById('tab-about').hidden = tab !== 'about';
      if (tab === 'model') update();
    });
  });

  var pending = false;
  function update() {
    syncControls();
    if (pending) return;
    pending = true;
    requestAnimationFrame(function () {
      pending = false;
      var res = M.run(N, p);
      state.last = res;
      renderKpis(res.total);
      renderFunnel(res.total);
      renderSaturation();
      renderDollars(res.total);
      renderMap(res);
      renderTable(res);
    });
  }

  buildControls();
  buildMetricSelect();
  var GEO_SUB = {
    uhf34: 'UHF34 neighborhoods. Diabetes counts are from the 2025 diabetes report (Community Health Survey 2022); poor A1C control is from the A1C Registry by UHF42 neighborhood; coverage rates are from Census ACS 2020\u20132024.',
    cd: 'Community districts. Diabetes counts are estimates: each UHF34 neighborhood\u2019s count from the 2025 diabetes report is shared across its ZIP areas by adult population, then summed to districts. Coverage rates are from Census ACS 2020\u20132024 by ZIP area. Saturation is figured district by district, so citywide totals differ a little from the neighborhood view.'
  };
  function setGeo(g) {
    GEO = g; N = DATA.geographies[GEO].rows; proj = null;
    document.getElementById('geo-sub').textContent = GEO_SUB[GEO];
    document.getElementById('table-title').textContent = GEO === 'cd' ? 'Community district table' : 'Neighborhood table';
    update();
  }
  var geoSel = document.getElementById('geo-select');
  geoSel.addEventListener('change', function () { setGeo(geoSel.value); });
  document.getElementById('geo-sub').textContent = GEO_SUB[GEO];
  renderAbout();
  document.getElementById('download').addEventListener('click', downloadCsv);
  window.addEventListener('resize', function () { update(); });
  update();
})();
