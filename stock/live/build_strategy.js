// 장 마감 뒤: 전략 탭이 장중 계산에 쓰는 지난 봉(일봉·4시간·2시간)과 그날 종가 신호를 만든다. 네이버 공개 시세만 쓰고 키가 필요 없다.
// node stock/live/build_strategy.js <이전 state.json> <새 state.json>
const fs = require('fs'), path = require('path'), K = require('../strategy-core.js');
const [, , PREV, OUT] = process.argv, H = { headers: { 'User-Agent': 'Mozilla/5.0' } }, PHASE = '역금융'; // 홈 화면의 우라가미 국면과 같게 둔다
const items = JSON.parse(fs.readFileSync(path.join(__dirname, '../data.json'))).items.filter(x => x.mk === 'KR' && !x.e && x.s !== '대기자금');
let prev = null; try { prev = JSON.parse(fs.readFileSync(PREV)); } catch (e) {}
const kst = t => new Date(t + 9 * 36e5), ymd = t => +kst(t).toISOString().slice(0, 10).replace(/-/g, ''), now = Date.now(), today = ymd(now), done = kst(now).getUTCHours() >= 16;
const get = async (u, f) => { for (let k = 0; k < 3; k++) { try { const r = await fetch(u, { ...H, signal: AbortSignal.timeout(15000) }); if (!r.ok) throw Error(r.status); return f(await r.text()); } catch (e) { if (k === 2) throw e; await new Promise(q => setTimeout(q, 1500 * (k + 1))); } } };
const daily = c => get(`https://api.finance.naver.com/siseJson.naver?symbol=${c}&requestType=1&startTime=${ymd(now - 520 * 864e5)}&endTime=${today}&timeframe=day`, t => { const a = JSON.parse(t.replace(/'/g, '"').replace(/,\s*\]/g, ']')).slice(1).map(z => [+z[0], ...z.slice(1)]).filter(z => done || z[0] < today).map(z => z[1] ? z : [z[0], z[4], z[4], z[4], z[4], 0]); if (!a.length) throw Error('빈 일봉'); return a; });
const hourly = c => get(`https://api.stock.naver.com/chart/domestic/item/${c}/minute60?startDateTime=${ymd(now - 14 * 864e5)}0800&endDateTime=${today}2359`, t => JSON.parse(t).map(d => [+String(d.localDateTime).slice(0, 12), +d.openPrice, +d.highPrice, +d.lowPrice, +d.currentPrice]).filter(z => z[4] > 0 && (done || Math.floor(z[0] / 1e4) < today)));
(async () => {
  const ks = await daily('KOSPI'), dates = ks.slice(-331).map(z => z[0]), asof = dates[dates.length - 1];
  if (prev && prev.v === 1 && prev.asof === asof && !prev.force) { console.log('이미 최신', asof); process.exitCode = 0; return; }
  const kc = ks.map(z => z[4]), kv = ks.map(z => z[5]), m = (a, n) => a.slice(-n).reduce((x, y) => x + y, 0) / n, up = kc[kc.length - 1] > m(kc, 120), hv = m(kv, 20) > m(kv, 120);
  const out = { v: 1, asof, made: now, phase: PHASE, ko: up ? (hv ? 'A3 과열' : 'A1·A2 상승초중반') : (hv ? 'B3 투매' : 'B1·B2 하락초중반'), dates, sig: [], st: {} }, bad = []; let i = 0;
  await Promise.all([1, 2, 3, 4, 5, 6].map(async () => { while (i < items.length) { const it = items[i++], c = it.c; try {
    const [d, h] = await Promise.all([daily(c), hourly(c)]), M = new Map(d.map(z => [z[0], z])), first = Math.max(0, dates.findIndex(q => M.has(q)));
    let p = 0; const x = dates.slice(first).map(q => { const z = M.get(q); if (z) { p = z[4]; return z; } return [q, p, p, p, p, 0]; });
    const mk = (n, a) => ({ n: it.n, s: it.s, h: a.map(z => z[2]), l: a.map(z => z[3]), c: a.map(z => z[4]), v: a.map(z => +z[5].toPrecision(3)), b4: [], b2: [] });
    const o = prev && prev.st[c], g = K.group(h), days = [...new Set(h.map(z => Math.floor(z[0] / 1e4)))].sort(), from = days[1] || 0; // 첫날은 일부만 올 수 있어 쓰지 않는다
    const st = mk(0, x), join = tf => { const old = (o ? o['b' + tf] : []).filter(z => z[0] < asof), last = old.length ? old[old.length - 1][0] : 0; return [...old, ...g[tf].filter(z => z[0] >= from && z[0] > last)]; };
    st.b4 = join(4).slice(-42); st.b2 = join(2).slice(-44);
    if (x[x.length - 1][5] > 0) { const y = mk(0, x.slice(0, -1)); y.b4 = st.b4; y.b2 = st.b2; const z = x[x.length - 1], r = K.judge(K.prep(y, dates.slice(0, -1), asof), { h: z[2], l: z[3], c: z[4], v: z[5] }, h.filter(q => Math.floor(q[0] / 1e4) === asof), PHASE); r.hit.forEach(q => out.sig.push({ c, ...q })); }
    out.st[c] = st; } catch (e) { bad.push(it.n + ' ' + e.message); } } }));
  if (bad.length > 8) throw Error('못 받은 종목 ' + bad.length + '개: ' + bad.slice(0, 5).join(', '));
  out.sig.sort(K.order); fs.writeFileSync(OUT, JSON.stringify(out)); console.log(asof, out.ko, '종목', Object.keys(out.st).length, '실패', bad.join(',') || '없음', '신호', out.sig.map(q => q.k + ' ' + q.n + ' ' + q.t + '/' + q.x).join(', ') || '없음');
})().catch(e => { console.error('실패:', e.message); process.exit(1); });
