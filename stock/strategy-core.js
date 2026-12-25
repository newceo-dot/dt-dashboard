/* 전략 조건 계산: 화면(장중)과 깃허브 작업(장 마감 뒤)이 같은 코드를 쓴다. 아래 중 하나만 맞아도 나온다(OR).
   os   과매도 겹침 = 주봉·일봉·8시간·4시간·2시간봉 중 3개 이상에서 스토캐스틱 (5,3,3)(10,5,5)(20,10,10)이 모두 20 이하
                      국내 정규장은 하루 6시간 반이라 8시간봉 = 일봉이다
   near 대기 = 위에서 2개만 겹침
   fib  피보나치 되돌림 자리 = 첫 상승 뒤 35~65%, 그 뒤 상승은 50~80%를 되돌린 곳
   up   큰 상승 추세선에 닿음 = 종가가 선 바로 위 2% 안
   dn   큰 하락 추세선에 닿음 = 종가가 선 바로 아래 2% 안 */
(function (root) {
const ST = [[5, 3], [10, 5], [20, 10]];
const RULE = { s: { minT: .03, maxT: .15, stop: .08 }, m: { minT: .10, maxT: .40, stop: .15 } };
const FAV = { 금융: ['금융', '건설', '인터넷·게임', '2차전지'], 실적: ['철강·화학', '반도체', '조선', '전력기기·원전', '자동차'], 역금융: ['헬스케어', '필수소비재', '유틸·통신', '금융'], 역실적: ['필수소비재', '유틸·통신', '헬스케어'] };
const avg = a => a.reduce((x, y) => x + y, 0) / a.length;
class S {
  constructor() { this.H = []; this.L = []; this.r = [[], [], []]; }
  raw(j, h, l, c) { const n = ST[j][0], e = this.H.length; if (e < n - 1) return null; for (let i = e - n + 1; i < e; i++) { if (this.H[i] > h) h = this.H[i]; if (this.L[i] < l) l = this.L[i]; } return h > l ? (c - l) / (h - l) * 100 : 50; }
  ev(h, l, c) { return ST.map(([, s], j) => { const r = this.raw(j, h, l, c), a = this.r[j], e = a.length; if (r == null || e < s - 1 || a[e - s + 1] == null) return null; let t = r; for (let i = e - s + 1; i < e; i++) t += a[i]; return t / s; }); }
  push(h, l, c) { for (let j = 0; j < 3; j++) this.r[j].push(this.raw(j, h, l, c)); this.H.push(h); this.L.push(l); }
}
const cnt = v => v.filter(x => x != null && x <= 20).length;
const wk = d => Math.floor((Date.UTC(Math.floor(d / 1e4), Math.floor(d / 100) % 100 - 1, d % 100) / 864e5 + 3) / 7);
/* 시간봉 [YYYYMMDDHHmm,시,고,저,종] → 정규장만 4시간·2시간으로 묶기 [날짜,고,저,종] */
function group(rows) {
  const out = { 4: [], 2: [] };
  for (const [k, tf] of [[4, 240], [2, 120]]) { let key = null;
    for (const x of rows) { const hm = x[0] % 1e4; if (hm < 900 || hm > 1500) continue; const day = Math.floor(x[0] / 1e4), q = day * 10 + Math.floor((Math.floor(hm / 100) * 60 + hm % 100 - 540) / tf), a = out[k];
      if (q !== key) { a.push([day, x[2], x[3], x[4]]); key = q; } else { const b = a[a.length - 1]; b[1] = Math.max(b[1], x[2]); b[2] = Math.min(b[2], x[3]); b[3] = x[4]; } } }
  return out;
}
function fib(x) { // x: [날짜,고,저,종] 최근 250봉
  x = x.slice(-250); const n = x.length; if (n < 120) return null; let s = 0; for (let k = n - 100; k < n; k++) s += (x[k][1] - x[k][2]) / x[k][3];
  const th = Math.min(.3, Math.max(.015, s / 100 * 5)); let hi = 0, lo = 0, j = 1;
  for (; j < n; j++) { if (x[j][1] > x[hi][1]) hi = j; if (x[j][2] < x[lo][2]) lo = j; if (x[hi][1] / x[lo][2] - 1 >= th) break; } if (j >= n) return null;
  const P = []; let dir, ext; if (hi > lo) { P.push([lo, x[lo][2]]); dir = 1; ext = hi; } else { P.push([hi, x[hi][1]]); dir = -1; ext = lo; }
  for (j = j + 1; j < n; j++) { if (dir === 1) { if (x[j][1] >= x[ext][1]) ext = j; else if (x[j][2] <= x[ext][1] * (1 - th)) { P.push([ext, x[ext][1]]); dir = -1; ext = j; } } else { if (x[j][2] <= x[ext][2]) ext = j; else if (x[j][1] >= x[ext][2] * (1 + th)) { P.push([ext, x[ext][2]]); dir = 1; ext = j; } } }
  P.push([ext, dir === 1 ? x[ext][1] : x[ext][2]]); if (dir !== -1 || P.length < 3) return null;
  const H = P[P.length - 2], L0 = P[P.length - 3], rng = H[1] - L0[1]; if (rng <= 0) return null; const r = (H[1] - x[n - 1][3]) / rng, mn = Math.min(...x.map(z => z[2]));
  const first = L0[1] <= mn * 1.001; return { r, first, ok: first ? r >= .35 && r <= .65 : r >= .5 && r <= .8 };
}
function zones(x) { // x: [날짜,고,저,종,거래량]
  const t = x.length - 1, p = x[t][3], s = Math.max(0, t - 249), L = []; if (t - s < 120) return [];
  let hi = t; for (let j = t; j >= Math.max(s, t - 120); j--) if (x[j][1] > x[hi][1]) hi = j; let lo = hi; for (let j = hi; j <= t; j++) if (x[j][2] < x[lo][2]) lo = j;
  const H = x[hi][1], Lw = x[lo][2]; if (H / Lw > 1.05) for (const f of [.382, .5, .618, .786, 1]) L.push([Lw + (H - Lw) * f, '피보 ' + (f === 1 ? '전고점' : (f * 100).toFixed(1) + '%'), 'F']);
  let mx = 0, mn = 1e18; for (let j = s; j <= t; j++) { mx = Math.max(mx, x[j][1]); mn = Math.min(mn, x[j][2]); } const B = 40, w = Math.log(mx / mn) / B, b = Array(B).fill(0);
  for (let j = s; j <= t; j++) { const u = Math.max(0, Math.floor(Math.log(x[j][2] / mn) / w)), y = Math.min(B - 1, Math.floor(Math.log(x[j][1] / mn) / w)); for (let q = u; q <= y; q++) b[q] += x[j][4] * x[j][3] / (y - u + 1); }
  const m = avg(b); for (let q = 0; q < B; q++) if (b[q] > 1.4 * m && b[q] >= (b[q - 1] || 0) && b[q] >= (b[q + 1] || 0)) L.push([mn * Math.exp((q + .5) * w), '매물대', 'V']);
  for (const n of [20, 60, 120, 200]) if (t - n >= 0) L.push([avg(x.slice(t - n + 1).map(z => z[3])), `일봉 ${n}일선`, 'D']);
  const wc = []; for (let j = t; j >= 0 && wc.length < 60; j--) if (j === t || wk(x[j + 1][0]) !== wk(x[j][0])) wc.push(x[j][3]); for (const n of [10, 20, 60]) if (wc.length >= n) L.push([avg(wc.slice(0, n)), `주봉 ${n}주선`, 'W']);
  const U = L.filter(z => z[0] > p * 1.005).sort((a, c) => a[0] - c[0]), Z = []; for (const z of U) { const q = Z[Z.length - 1]; if (q && z[0] <= q.lo * 1.02) q.a.push(z); else Z.push({ lo: z[0], a: [z] }); }
  return Z.map(q => ({ p: avg(q.a.map(z => z[0])), st: new Set(q.a.map(z => z[2])).size, w: [...new Set(q.a.map(z => z[1]))] }));
}
/* 지난 봉을 미리 쌓아 두기. st={n,s,h,l,c,v,b4,b2}, dates=공통 날짜(끝 맞춤), today=계산할 날 */
function prep(st, dates, today) {
  const k = dates.length - st.c.length, x = st.c.map((c, i) => [dates[k + i], st.h[i], st.l[i], c, st.v[i]]);
  const D = new S(), W = new S(); x.slice(-45).forEach(z => D.push(z[1], z[2], z[3]));
  let w = null, key = null; for (const z of x) { const q = wk(z[0]); if (q !== key) { if (w) W.push(...w); w = [z[1], z[2], z[3]]; key = q; } else w = [Math.max(w[0], z[1]), Math.min(w[1], z[2]), z[3]]; }
  if (w && key !== wk(today)) { W.push(...w); w = null; }
  return { st, x, D, W, w, today };
}
/* 큰 추세선: 차트의 btCalc와 같은 규칙. x: [날짜,고,저,종]. 결과 {up:[오늘 선 가격, 하루 기울기]|null, dn:…} */
function big(x) {
  const n = x.length; if (n < 40) return { up: null, dn: null };
  const d = x.map(b => b[1] > 0 && b[2] > 0 ? b : [b[0], b[3], b[3], b[3]]), pr = d[n - 1][3], k = Math.max(5, Math.min(20, Math.round(n / 40))), H = [], L = [];
  for (let i = k; i < n - k; i++) { let h = true, l = true; for (let j = i - k; j <= i + k; j++) { if (d[j][1] > d[i][1]) h = false; if (d[j][2] < d[i][2]) l = false; } if (h) H.push(i); if (l) L.push(i); }
  const find = (P, c, up) => { for (let a = P.length - 1; a >= 1; a--) for (let b = a - 1; b >= 0 && b >= a - 5; b--) { const i1 = P[b], i2 = P[a]; if (i2 - i1 < k * 2) continue; const p1 = d[i1][c], p2 = d[i2][c], sl = (p2 - p1) / (i2 - i1); if (up ? p2 <= p1 : p2 >= p1) continue;
    let bad = 0; for (let j = i1 + 1; j < n; j++) { const v = p1 + sl * (j - i1); if (up ? d[j][3] < v * .998 : d[j][3] > v * 1.002) bad++; } if (bad > Math.max(2, (n - i1) * .03)) continue; const now = p1 + sl * (n - 1 - i1); if (now <= 0 || Math.abs(now / pr - 1) > .25) continue; return [now, sl]; } return null; };
  return { up: find(L, 2, true), dn: find(H, 1, false) };
}
const TOUCH = .02;
/* bar={h,l,c,v}: 오늘 봉(장중이면 만들어지는 중), hours: 오늘을 포함한 시간봉(없으면 4·2시간은 null), line={up,dn}: 오늘의 추세선 가격 */
function judge(P, bar, hours, phase, line) {
  const { h, l, c, v } = bar, w = P.w ? [Math.max(P.w[0], h), Math.min(P.w[1], l), c] : [h, l, c], dv = P.D.ev(h, l, c);
  const o = { D: cnt(dv), W: cnt(P.W.ev(...w)), v: dv, 4: null, 2: null };
  if (hours) { const g = group(hours); for (const tf of [4, 2]) { const old = (P.st['b' + tf] || []).filter(z => z[0] < P.today), last = old.length ? old[old.length - 1][0] : 0, a = [...old, ...g[tf].filter(z => z[0] > last && z[0] <= P.today)]; if (!a.length || a[a.length - 1][0] !== P.today) continue;
    const e = new S(), z = a.pop(); a.slice(-45).forEach(q => e.push(q[1], q[2], q[3])); const r = e.ev(Math.max(z[1], c), Math.min(z[2], c), c); if (!r.some(q => q == null)) o[tf] = cnt(r); } }
  const base = (o.W === 3) + 2 * (o.D === 3), n = base + (o[4] === 3) + (o[2] === 3), out = { o, need: base > 0, wait: base > 0 && o[4] == null, hit: null }; if (!(v > 0)) return out;
  const x = [...P.x, [P.today, h, l, c, v]], f = fib(x), ks = [], up = line && line.up, dn = line && line.dn;
  if (n >= 3) ks.push('os'); else if (n === 2) ks.push('near'); if (f && f.ok) ks.push('fib');
  if (up && c >= up * .998 && c <= up * (1 + TOUCH)) ks.push('up'); if (dn && c <= dn * 1.002 && c >= dn * (1 - TOUCH)) ks.push('dn');
  if (!ks.length) return out;
  const hit = { n: P.st.n, s: P.st.s, p: c, a: Math.round(c * v / 1e8), k: ks, m: n, u: (FAV[phase] || []).includes(P.st.s), o: [o.W, o.D, o[4], o[2]], q: Math.round(dv[2] || 0) };
  if (f) { hit.r = +f.r.toFixed(3); hit.f1 = f.first; } if (ks.includes('up')) hit.up = +up.toFixed(1); if (ks.includes('dn')) hit.dn = +dn.toFixed(1);
  const R = ks.includes('os') ? RULE.s : ks.includes('fib') ? RULE.m : null; // 목표·손절은 과매도 겹침이면 단기 값, 피보나치 자리면 중기 값
  if (R) { const Z = zones(x), q = Z.filter(z => z.p >= c * (1 + R.minT) && z.p <= c * (1 + R.maxT)), T = q.find(z => z.st >= 2) || q[0];
    Object.assign(hit, { t: T ? Math.round(T.p * .995) : Math.round(c * (1 + R.minT * 2)), tw: T ? T.w : ['저항 없음, 기본값'], x: Math.round(c * (1 - R.stop)) }); if (ks.includes('os')) hit.z = Z.slice(0, 6).map(z => [Math.round(z.p), z.st, z.w]); }
  out.hit = hit; return out;
}
/* 순서: 과매도 겹침 → 겹친 조건 수 → 국면 섹터 → 거래대금 */
const pw = h => (h.k.includes('os') ? 100 : 0) + h.k.filter(k => k !== 'dn').length * 10 + (h.u ? 1 : 0), order = (a, b) => pw(b) - pw(a) || b.a - a.a;
const api = { fib, big, prep, judge, group, order, FAV, RULE };
if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.DTCORE = api;
})(typeof window !== 'undefined' ? window : globalThis);
