// Mock-up helper for the S8 direction studies. Illustrative sample data only — not records.
// Draws a funnel plot (stalled rate against athletes with a status) with 95% and 99.8% limits.
window.SAMPLE = {
  place: 'Sample District',
  period: 'November 2026',
  asOf: '07-12-2026',
  kpis: [
    { label: 'Athletes active', value: '1,186', prev: '1,162', delta: '+24', tone: 'neutral', dir: 'up' },
    { label: 'Stalled', value: '9', unit: '%', prev: '14%', delta: '−5 pts', tone: 'good', dir: 'down' },
    { label: 'Open cases', value: '31', prev: '27', delta: '+4', tone: 'bad', dir: 'up', note: '6 past deadline' },
    { label: 'Test coverage', value: '82', unit: '%', prev: '79%', delta: '+3 pts', tone: 'good', dir: 'up' },
    { label: 'Attendance', value: '76', unit: '%', prev: '77%', delta: '−1 pt', tone: 'neutral', dir: 'down' },
    { label: 'Data quality', value: '91', unit: '/100', prev: '88', delta: '+3', tone: 'good', dir: 'up' },
  ],
  units: [
    ['Sample Sports Hostel A', 182, 11], ['Sample Stadium B', 140, 31], ['Sample School C', 64, 4],
    ['Sample Academy D', 96, 7], ['Sample Hostel E', 41, 6], ['Sample Centre F', 118, 9],
    ['Sample School G', 28, 1], ['Sample Stadium H', 73, 5], ['Sample Hostel I', 152, 12],
    ['Sample Academy J', 50, 3], ['Sample Centre K', 110, 8], ['Sample School L', 132, 10],
  ].map(([name, n, ev]) => ({ name, n, ev, rate: ev / n })),
  trend: [14.1, 13.6, 13.9, 12.8, 12.2, 11.4, 10.9, 10.1, 9.4, 9.0],
  months: ['Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov'],
};

function cssVar(el, name) {
  return getComputedStyle(el).getPropertyValue(name).trim();
}

window.drawFunnel = function (svg, { width, height, highlight }) {
  const u = window.SAMPLE.units;
  const p = u.reduce((a, x) => a + x.ev, 0) / u.reduce((a, x) => a + x.n, 0);
  const pad = { l: 44, r: 12, t: 12, b: 34 };
  const maxN = 200, maxR = 0.3;
  const X = (n) => pad.l + (n / maxN) * (width - pad.l - pad.r);
  const Y = (r) => height - pad.b - (r / maxR) * (height - pad.t - pad.b);
  const ink = cssVar(svg, '--ink-muted'), grid = cssVar(svg, '--line'), act = cssVar(svg, '--chart-1');
  const crit = cssVar(svg, '--status-serious');
  let s = `<rect width="${width}" height="${height}" fill="none"/>`;
  for (const r of [0, 0.1, 0.2, 0.3]) {
    s += `<line x1="${pad.l}" x2="${width - pad.r}" y1="${Y(r)}" y2="${Y(r)}" stroke="${grid}"/>`;
    s += `<text x="${pad.l - 6}" y="${Y(r) + 4}" text-anchor="end" font-size="12" fill="${ink}">${r * 100}%</text>`;
  }
  for (const n of [0, 50, 100, 150, 200])
    s += `<text x="${X(n)}" y="${height - pad.b + 16}" text-anchor="middle" font-size="12" fill="${ink}">${n}</text>`;
  s += `<text x="${(width + pad.l) / 2}" y="${height - 4}" text-anchor="middle" font-size="12" fill="${ink}">Athletes with a status</text>`;
  const limit = (z, sign) => {
    let d = '';
    for (let n = 10; n <= maxN; n += 4) {
      const r = Math.max(0, Math.min(maxR, p + sign * z * Math.sqrt((p * (1 - p)) / n)));
      d += `${d ? 'L' : 'M'}${X(n).toFixed(1)},${Y(r).toFixed(1)}`;
    }
    return d;
  };
  s += `<path d="${limit(3.09, 1)}" fill="none" stroke="${ink}" stroke-dasharray="2 3"/>`;
  s += `<path d="${limit(1.96, 1)}" fill="none" stroke="${ink}" stroke-dasharray="6 4"/>`;
  s += `<path d="${limit(1.96, -1)}" fill="none" stroke="${ink}" stroke-dasharray="6 4"/>`;
  s += `<line x1="${X(10)}" x2="${X(maxN)}" y1="${Y(p)}" y2="${Y(p)}" stroke="${ink}"/>`;
  s += `<text x="${X(maxN) - 2}" y="${Y(p) - 5}" text-anchor="end" font-size="12" fill="${ink}">State average ${(p * 100).toFixed(0)}%</text>`;
  for (const x of u) {
    const hi = x.name === highlight;
    s += `<circle cx="${X(x.n)}" cy="${Y(x.rate)}" r="${hi ? 6 : 4.5}" fill="${hi ? crit : act}" stroke="${cssVar(svg, '--surface')}" stroke-width="1.5"><title>${x.name}: ${(x.rate * 100).toFixed(0)}% of ${x.n}</title></circle>`;
    if (hi) s += `<text x="${X(x.n) > width * 0.6 ? X(x.n) - 9 : X(x.n) + 9}" text-anchor="${X(x.n) > width * 0.6 ? 'end' : 'start'}" y="${Y(x.rate) + 4}" font-size="12" font-weight="600" fill="${cssVar(svg, '--ink')}">${x.name}</text>`;
  }
  svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
  svg.innerHTML = s;
};

window.drawTrend = function (svg, { width, height }) {
  const v = window.SAMPLE.trend, m = window.SAMPLE.months;
  const pad = { l: 36, r: 40, t: 12, b: 24 };
  const X = (i) => pad.l + (i / (v.length - 1)) * (width - pad.l - pad.r);
  const Y = (r) => height - pad.b - (r / 16) * (height - pad.t - pad.b);
  const ink = cssVar(svg, '--ink-muted'), grid = cssVar(svg, '--line'), c = cssVar(svg, '--chart-1');
  let s = '';
  for (const r of [0, 8, 16]) {
    s += `<line x1="${pad.l}" x2="${width - pad.r}" y1="${Y(r)}" y2="${Y(r)}" stroke="${grid}"/>`;
    s += `<text x="${pad.l - 6}" y="${Y(r) + 4}" text-anchor="end" font-size="12" fill="${ink}">${r}%</text>`;
  }
  m.forEach((t, i) => i % 3 === 0 && (s += `<text x="${X(i)}" y="${height - 6}" text-anchor="middle" font-size="12" fill="${ink}">${t}</text>`));
  s += `<path d="${v.map((r, i) => `${i ? 'L' : 'M'}${X(i)},${Y(r)}`).join('')}" fill="none" stroke="${c}" stroke-width="2"/>`;
  const last = v.length - 1;
  s += `<circle cx="${X(last)}" cy="${Y(v[last])}" r="4" fill="${c}"/>`;
  s += `<text x="${X(last) + 6}" y="${Y(v[last]) + 4}" font-size="12" font-weight="600" fill="${cssVar(svg, '--ink')}">${v[last]}%</text>`;
  svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
  svg.innerHTML = s;
};

// Position against the 99.8% limits, so table labels agree with the funnel plot.
window.funnelPosition = function (x) {
  const u = window.SAMPLE.units;
  const p = u.reduce((a, y) => a + y.ev, 0) / u.reduce((a, y) => a + y.n, 0);
  const se = Math.sqrt((p * (1 - p)) / x.n);
  return x.rate > p + 3.09 * se ? 'above' : x.rate < p - 3.09 * se ? 'below' : 'within';
};
