// 현장조사 지도 - 핵심 계산 (좌표변환, DXF·LandXML 읽기, 측점·이격거리)
// 브라우저와 Node(시험용) 양쪽에서 동작
(function (root) {
  'use strict';

  // ---------------- GRS80 TM <-> 경위도 ----------------
  const A = 6378137.0, F = 1 / 298.257222101, E2 = 2 * F - F * F, EP2 = E2 / (1 - E2);
  const CRS = {
    5185: { name: '서부원점', lon0: 125 },
    5186: { name: '중부원점', lon0: 127 },
    5187: { name: '동부원점', lon0: 129 },
    5188: { name: '동해원점', lon0: 131 },
  };
  const D2R = Math.PI / 180;

  function arc(phi) {
    const e4 = E2 * E2, e6 = e4 * E2;
    return A * ((1 - E2 / 4 - 3 * e4 / 64 - 5 * e6 / 256) * phi
      - (3 * E2 / 8 + 3 * e4 / 32 + 45 * e6 / 1024) * Math.sin(2 * phi)
      + (15 * e4 / 256 + 45 * e6 / 1024) * Math.sin(4 * phi)
      - (35 * e6 / 3072) * Math.sin(6 * phi));
  }
  const M0 = arc(38 * D2R);

  function tmToLonLat(epsg, x, y) {
    const lon0 = CRS[epsg].lon0 * D2R;
    const e4 = E2 * E2, e6 = e4 * E2;
    const m1 = M0 + (y - 600000);
    const mu = m1 / (A * (1 - E2 / 4 - 3 * e4 / 64 - 5 * e6 / 256));
    const sq = Math.sqrt(1 - E2), e1 = (1 - sq) / (1 + sq);
    const p1 = mu + (3 * e1 / 2 - 27 * e1 ** 3 / 32) * Math.sin(2 * mu)
      + (21 * e1 * e1 / 16 - 55 * e1 ** 4 / 32) * Math.sin(4 * mu)
      + (151 * e1 ** 3 / 96) * Math.sin(6 * mu) + (1097 * e1 ** 4 / 512) * Math.sin(8 * mu);
    const s = Math.sin(p1), c = Math.cos(p1), t = Math.tan(p1);
    const n1 = A / Math.sqrt(1 - E2 * s * s), t1 = t * t, c1 = EP2 * c * c;
    const r1 = A * (1 - E2) / Math.pow(1 - E2 * s * s, 1.5);
    const d = (x - 200000) / n1;
    const lat = p1 - (n1 * t / r1) * (d * d / 2 - (5 + 3 * t1 + 10 * c1 - 4 * c1 * c1 - 9 * EP2) * d ** 4 / 24
      + (61 + 90 * t1 + 298 * c1 + 45 * t1 * t1 - 252 * EP2 - 3 * c1 * c1) * d ** 6 / 720);
    const lon = lon0 + (d - (1 + 2 * t1 + c1) * d ** 3 / 6
      + (5 - 2 * c1 + 28 * t1 - 3 * c1 * c1 + 8 * EP2 + 24 * t1 * t1) * d ** 5 / 120) / c;
    return [lon / D2R, lat / D2R];
  }

  function lonLatToTm(epsg, lonDeg, latDeg) {
    const lon0 = CRS[epsg].lon0 * D2R, phi = latDeg * D2R, lam = lonDeg * D2R;
    const s = Math.sin(phi), c = Math.cos(phi), t = Math.tan(phi);
    const n = A / Math.sqrt(1 - E2 * s * s), T = t * t, C = EP2 * c * c, a = (lam - lon0) * c;
    const x = 200000 + n * (a + (1 - T + C) * a ** 3 / 6 + (5 - 18 * T + T * T + 72 * C - 58 * EP2) * a ** 5 / 120);
    const y = 600000 + (arc(phi) - M0 + n * t * (a * a / 2 + (5 - T + 9 * C + 4 * C * C) * a ** 4 / 24
      + (61 - 58 * T + T * T + 600 * C - 330 * EP2) * a ** 6 / 720));
    return [x, y];
  }

  // ---------------- DXF (ASCII) ----------------
  // 결과: { layers: {이름: {color}}, entities: [{layer, kind:'line', closed, pts:[[x,y],...]}] }
  function parseDxf(text) {
    const lines = text.split(/\r?\n/);
    const pairs = [];
    for (let i = 0; i + 1 < lines.length; i += 2) pairs.push([parseInt(lines[i].trim(), 10), lines[i + 1].trim()]);
    if (pairs.length === 0 || pairs.every(p => isNaN(p[0]))) throw new Error('DXF 형식이 아닙니다 (ASCII DXF로 저장해 주세요).');

    const layers = {}, entities = [];
    let section = null, i = 0;
    const blocks = {}; let curBlock = null;

    function readEntity(start) {
      // start: '0' 그룹 위치. 다음 '0'까지 그룹을 모음
      const type = pairs[start][1];
      const g = [];
      let j = start + 1;
      while (j < pairs.length && pairs[j][0] !== 0) { g.push(pairs[j]); j++; }
      return { type, g, next: j };
    }
    const val = (g, code, def) => { for (const p of g) if (p[0] === code) return p[1]; return def; };
    const num = (g, code, def) => { const v = val(g, code, null); return v === null ? def : parseFloat(v); };

    function bulgeArc(p1, p2, bulge, out) {
      if (Math.abs(bulge) < 1e-9) { out.push(p2); return; }
      const ang = 4 * Math.atan(bulge);
      const dx = p2[0] - p1[0], dy = p2[1] - p1[1], chord = Math.hypot(dx, dy);
      if (chord < 1e-9) { out.push(p2); return; }
      const r = chord / (2 * Math.sin(ang / 2));
      const mx = (p1[0] + p2[0]) / 2, my = (p1[1] + p2[1]) / 2;
      const h = r * Math.cos(ang / 2);
      const cx = mx - h * dy / chord, cy = my + h * dx / chord;
      const a0 = Math.atan2(p1[1] - cy, p1[0] - cx);
      const n = Math.max(4, Math.ceil(Math.abs(ang) / (Math.PI / 36)));
      for (let k = 1; k <= n; k++) {
        const a = a0 + ang * k / n;
        out.push([cx + Math.abs(r) * Math.cos(a), cy + Math.abs(r) * Math.sin(a)]);
      }
    }

    function arcPts(cx, cy, r, a0, a1) {
      while (a1 <= a0) a1 += 360;
      const n = Math.max(8, Math.ceil((a1 - a0) / 5));
      const pts = [];
      for (let k = 0; k <= n; k++) { const a = (a0 + (a1 - a0) * k / n) * D2R; pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]); }
      return pts;
    }

    function push(list, layer, pts, closed, color) {
      if (pts.length >= 2) list.push({ layer: layer || '0', kind: 'line', closed: !!closed, pts, color });
    }

    function handle(e, list, k) {
      const layer = val(e.g, 8, '0');
      const color = val(e.g, 62, null);
      const col = color === null ? null : parseInt(color, 10);
      switch (e.type) {
        case 'LINE':
          push(list, layer, [[num(e.g, 10, 0), num(e.g, 20, 0)], [num(e.g, 11, 0), num(e.g, 21, 0)]], false, col); break;
        case 'LWPOLYLINE': {
          const closed = (parseInt(val(e.g, 70, '0'), 10) & 1) === 1;
          const verts = []; let cur = null;
          for (const p of e.g) {
            if (p[0] === 10) { cur = { x: parseFloat(p[1]), y: 0, b: 0 }; verts.push(cur); }
            else if (p[0] === 20 && cur) cur.y = parseFloat(p[1]);
            else if (p[0] === 42 && cur) cur.b = parseFloat(p[1]);
          }
          const pts = [];
          verts.forEach((v, idx) => {
            if (idx === 0) pts.push([v.x, v.y]);
            const nx = verts[idx + 1] || (closed ? verts[0] : null);
            if (nx) bulgeArc([v.x, v.y], [nx.x, nx.y], v.b, pts);
          });
          if (closed && pts.length > 1) pts.pop();
          push(list, layer, pts, closed, col); break;
        }
        case 'POLYLINE': {
          const flags = parseInt(val(e.g, 70, '0'), 10);
          const closed = (flags & 1) === 1;
          const verts = [];
          let j = e.next;
          while (j < pairs.length) {
            const v = readEntity(j);
            if (v.type === 'VERTEX') {
              const vf = parseInt(val(v.g, 70, '0'), 10);
              if (!(vf & 16)) verts.push({ x: num(v.g, 10, 0), y: num(v.g, 20, 0), b: num(v.g, 42, 0) });
              j = v.next;
            } else { if (v.type === 'SEQEND') j = v.next; break; }
          }
          const pts = [];
          verts.forEach((v, idx) => {
            if (idx === 0) pts.push([v.x, v.y]);
            const nx = verts[idx + 1] || (closed ? verts[0] : null);
            if (nx) bulgeArc([v.x, v.y], [nx.x, nx.y], v.b, pts);
          });
          if (closed && pts.length > 1) pts.pop();
          push(list, layer, pts, closed, col);
          return j;
        }
        case 'ARC':
          push(list, layer, arcPts(num(e.g, 10, 0), num(e.g, 20, 0), num(e.g, 40, 0), num(e.g, 50, 0), num(e.g, 51, 360)), false, col); break;
        case 'CIRCLE': {
          const pts = arcPts(num(e.g, 10, 0), num(e.g, 20, 0), num(e.g, 40, 0), 0, 360); pts.pop();
          push(list, layer, pts, true, col); break;
        }
        case 'SPLINE': {
          // 맞춤점(11/21)이 있으면 그것, 없으면 조정점(10/20)을 이음 (현장 확인용 근사)
          const fit = [], ctrl = []; let cf = null, cc = null;
          for (const p of e.g) {
            if (p[0] === 11) { cf = [parseFloat(p[1]), 0]; fit.push(cf); }
            else if (p[0] === 21 && cf) cf[1] = parseFloat(p[1]);
            else if (p[0] === 10) { cc = [parseFloat(p[1]), 0]; ctrl.push(cc); }
            else if (p[0] === 20 && cc) cc[1] = parseFloat(p[1]);
          }
          push(list, layer, fit.length >= 2 ? fit : ctrl, false, col); break;
        }
        case 'POINT':
          list.push({ layer, kind: 'point', pts: [[num(e.g, 10, 0), num(e.g, 20, 0)]], color: col }); break;
        case 'TEXT': case 'MTEXT': {
          let t = val(e.g, 1, '');
          t = t.replace(/\\P/g, ' ').replace(/\{\\[^;]*;|\}|\\[A-Za-z][^;]*;/g, '').trim();
          if (t) list.push({ layer, kind: 'text', text: t, pts: [[num(e.g, 10, 0), num(e.g, 20, 0)]], height: num(e.g, 40, 1), color: col });
          break;
        }
        case 'INSERT':
          list.push({ layer, kind: 'insert', block: val(e.g, 2, ''), at: [num(e.g, 10, 0), num(e.g, 20, 0)],
            sx: num(e.g, 41, 1), sy: num(e.g, 42, 1), rot: num(e.g, 50, 0) }); break;
      }
      return null;
    }

    while (i < pairs.length) {
      const [code, v] = pairs[i];
      if (code === 0 && v === 'SECTION') { section = pairs[i + 1] ? pairs[i + 1][1] : null; i += 2; continue; }
      if (code === 0 && v === 'ENDSEC') { section = null; i++; continue; }
      if (code !== 0) { i++; continue; }
      const e = readEntity(i);
      if (section === 'TABLES' && v === 'LAYER') {
        const name = val(e.g, 2, null);
        if (name) layers[name] = { color: Math.abs(parseInt(val(e.g, 62, '7'), 10)) || 7, off: parseInt(val(e.g, 62, '7'), 10) < 0 };
      } else if (section === 'BLOCKS') {
        if (v === 'BLOCK') { curBlock = { name: val(e.g, 2, ''), base: [num(e.g, 10, 0), num(e.g, 20, 0)], ents: [] }; blocks[curBlock.name] = curBlock; }
        else if (v === 'ENDBLK') curBlock = null;
        else if (curBlock) { const nx = handle(e, curBlock.ents); if (nx) { i = nx; continue; } }
      } else if (section === 'ENTITIES') {
        const nx = handle(e, entities);
        if (nx) { i = nx; continue; }
      }
      i = e.next;
    }

    // 블록 삽입 풀기 (한 단계, 선·문자만)
    const out = [];
    for (const e of entities) {
      if (e.kind !== 'insert') { out.push(e); continue; }
      const b = blocks[e.block];
      if (!b || e.block.startsWith('*')) continue;
      const r = e.rot * D2R, cs = Math.cos(r), sn = Math.sin(r);
      const tf = p => { const x = (p[0] - b.base[0]) * e.sx, y = (p[1] - b.base[1]) * e.sy; return [e.at[0] + x * cs - y * sn, e.at[1] + x * sn + y * cs]; };
      for (const be of b.ents) {
        if (be.kind === 'insert') continue;
        out.push(Object.assign({}, be, { layer: be.layer === '0' ? e.layer : be.layer, pts: be.pts.map(tf) }));
      }
    }
    for (const e of out) if (!layers[e.layer]) layers[e.layer] = { color: 7 };
    return { layers, entities: out };
  }

  // ---------------- LandXML 선형 ----------------
  // 결과: [{name, staStart, length, pts:[[x,y,sta],...]}]  (x=동, y=북)
  function parseLandXml(text, DOMParserImpl) {
    const Parser = DOMParserImpl || (typeof DOMParser !== 'undefined' ? DOMParser : null);
    const doc = new Parser().parseFromString(text, 'application/xml');
    const byTag = (el, tag) => Array.from(el.getElementsByTagName('*')).filter(e => e.localName === tag);
    const child = (el, tag) => { for (const c of Array.from(el.childNodes)) if (c.nodeType === 1 && c.localName === tag) return c; return null; };
    const ne = el => { if (!el) return null; const v = el.textContent.trim().split(/[\s,]+/).map(Number); return [v[1], v[0]]; }; // "N E" → [E, N]
    const result = [];
    for (const al of byTag(doc, 'Alignment')) {
      const cg = child(al, 'CoordGeom');
      if (!cg) continue;
      let sta = parseFloat(al.getAttribute('staStart') || '0');
      const staStart = sta;
      const pts = [];
      const add = (p, s) => { const last = pts[pts.length - 1]; if (!last || Math.hypot(last[0] - p[0], last[1] - p[1]) > 1e-6) pts.push([p[0], p[1], s]); };
      for (const g of Array.from(cg.childNodes)) {
        if (g.nodeType !== 1) continue;
        const st = ne(child(g, 'Start')), en = ne(child(g, 'End'));
        if (!st || !en) continue;
        if (g.localName === 'Line') {
          const L = parseFloat(g.getAttribute('length')) || Math.hypot(en[0] - st[0], en[1] - st[1]);
          add(st, sta); add(en, sta + L); sta += L;
        } else if (g.localName === 'Curve') {
          const c = ne(child(g, 'Center'));
          const cw = (g.getAttribute('rot') || 'cw').toLowerCase() === 'cw';
          const r = Math.hypot(st[0] - c[0], st[1] - c[1]);
          let a0 = Math.atan2(st[1] - c[1], st[0] - c[0]), a1 = Math.atan2(en[1] - c[1], en[0] - c[0]);
          let sweep = a1 - a0;
          if (cw) { while (sweep > 0) sweep -= 2 * Math.PI; } else { while (sweep < 0) sweep += 2 * Math.PI; }
          const L = parseFloat(g.getAttribute('length')) || Math.abs(sweep) * r;
          const n = Math.max(4, Math.ceil(Math.abs(sweep) / (Math.PI / 90)));
          for (let k = 0; k <= n; k++) { const a = a0 + sweep * k / n; add([c[0] + r * Math.cos(a), c[1] + r * Math.sin(a)], sta + L * k / n); }
          sta += L;
        } else if (g.localName === 'Spiral') {
          const L = parseFloat(g.getAttribute('length'));
          const pi = ne(child(g, 'PI'));
          const cw = (g.getAttribute('rot') || 'cw').toLowerCase() === 'cw';
          const rs = g.getAttribute('radiusStart'), re = g.getAttribute('radiusEnd');
          const k0 = (!rs || rs === 'INF' || parseFloat(rs) === 0) ? 0 : 1 / parseFloat(rs);
          const k1 = (!re || re === 'INF' || parseFloat(re) === 0) ? 0 : 1 / parseFloat(re);
          const sgn = cw ? -1 : 1;
          const th0 = pi ? Math.atan2(pi[1] - st[1], pi[0] - st[0]) : Math.atan2(en[1] - st[1], en[0] - st[0]);
          // 곡률이 길이에 따라 직선으로 변하는 클로소이드를 수치적분
          const n = Math.max(20, Math.ceil(L / 2));
          const raw = [[st[0], st[1]]];
          let x = st[0], y = st[1];
          for (let k = 0; k < n; k++) {
            const sm = (k + 0.5) * L / n;
            const th = th0 + sgn * (k0 * sm + (k1 - k0) * sm * sm / (2 * L));
            x += Math.cos(th) * L / n; y += Math.sin(th) * L / n;
            raw.push([x, y]);
          }
          // 끝점 오차를 고르게 나눠 LandXML의 End에 맞춤
          const ex = en[0] - raw[n][0], ey = en[1] - raw[n][1];
          for (let k = 0; k <= n; k++) add([raw[k][0] + ex * k / n, raw[k][1] + ey * k / n], sta + L * k / n);
          sta += L;
        }
      }
      if (pts.length >= 2) result.push({ name: al.getAttribute('name') || '선형', staStart, length: sta - staStart, pts });
    }
    if (result.length === 0) throw new Error('LandXML에서 선형(Alignment)을 찾지 못했습니다.');
    return result;
  }

  // ---------------- 측점·이격거리 ----------------
  // align.pts: [[x,y,sta],...] (TM). p: [x,y]. 반환 {sta, offset(+좌/-우), dist, inRange}
  function stationOffset(align, p) {
    const pts = align.pts;
    let best = null;
    for (let i = 0; i + 1 < pts.length; i++) {
      const a = pts[i], b = pts[i + 1];
      const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy;
      if (l2 < 1e-12) continue;
      let t = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2;
      const tc = Math.max(0, Math.min(1, t));
      const qx = a[0] + dx * tc, qy = a[1] + dy * tc;
      const d = Math.hypot(p[0] - qx, p[1] - qy);
      if (!best || d < best.dist) {
        const cross = dx * (p[1] - a[1]) - dy * (p[0] - a[0]);
        const segLen = Math.sqrt(l2);
        best = { dist: d, sta: a[2] + (b[2] - a[2]) * tc, offset: (cross >= 0 ? 1 : -1) * Math.abs(cross) / segLen,
          inRange: !((i === 0 && t < 0) || (i === pts.length - 2 && t > 1)) };
        if (tc > 0 && tc < 1) best.offset = (cross >= 0 ? 1 : -1) * d;
      }
    }
    return best;
  }

  function formatSta(s) {
    const neg = s < 0; s = Math.abs(s);
    const km = Math.floor(s / 1000), m = s - km * 1000;
    return (neg ? '-' : '') + km + '+' + m.toFixed(1).padStart(5, '0');
  }

  // 선형 위 일정 간격 점 (측점 표시용): [{x,y,sta,ang}]
  function stationTicks(align, step) {
    const out = [], pts = align.pts;
    let next = Math.ceil(pts[0][2] / step) * step;
    for (let i = 0; i + 1 < pts.length; i++) {
      const a = pts[i], b = pts[i + 1];
      while (next <= b[2] + 1e-9) {
        if (next >= a[2] - 1e-9 && b[2] > a[2]) {
          const t = (next - a[2]) / (b[2] - a[2]);
          out.push({ x: a[0] + (b[0] - a[0]) * t, y: a[1] + (b[1] - a[1]) * t, sta: next, ang: Math.atan2(b[1] - a[1], b[0] - a[0]) });
        }
        next += step;
      }
    }
    return out;
  }

  // ACI 색 번호 → CSS 색 (근사, 7은 진한 회색)
  function aciColor(i) {
    const base = { 1: '#e62828', 2: '#e6c300', 3: '#1eaa3c', 4: '#00b4d2', 5: '#2850e6', 6: '#d228c8', 7: '#374151', 8: '#808080', 9: '#c0c0c0' };
    if (base[i]) return base[i];
    if (i >= 250) { const v = 51 + (i - 250) * 40; return `rgb(${v},${v},${v})`; }
    if (!i || i < 10) return '#374151';
    const h = Math.floor((i - 10) / 10) * 15, sub = i % 10;
    const l = [50, 50, 40, 40, 30, 30, 25, 25, 15, 15][sub], s = sub % 2 === 0 ? 100 : 50;
    return `hsl(${h},${s}%,${l}%)`;
  }

  root.FieldCore = { CRS, tmToLonLat, lonLatToTm, parseDxf, parseLandXml, stationOffset, formatSta, stationTicks, aciColor };
})(typeof window !== 'undefined' ? window : globalThis);
