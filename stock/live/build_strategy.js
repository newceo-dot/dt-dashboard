// 장 마감 뒤: 국내 상장 종목 전체(ETF·스팩 제외)를 전략 조건으로 훑어 scan.json(화면용)과 hours.json(4·2시간봉 기록)을 만든다. 네이버 공개 시세만 쓰고 키가 필요 없다.
// node stock/live/build_strategy.js <이전 scan.json> <이전 hours.json> <새 scan.json> <새 hours.json> [이전 hits.json 새 hits.json]
// hits.json: 최근 6개월(125거래일) 동안 상한가였거나 거래대금 30위 안에서 5% 이상 오른 날. 종목마다 [날짜, 상한가 1·0, 등락률, 거래대금 억, 거래대금 순위]
// 네이버 시간봉은 최근 6거래일만 오므로 hours.json에 계속 이어 붙인다. 이전 기록이 없으면 멈춘다(처음 한 번은 직접 채워 넣음).
const fs = require('fs'), path = require('path'), K = require('../strategy-core.js');
const [, , PREV, PHR, OUT, OHR, PHIT, HIT] = process.argv, H = { headers: { 'User-Agent': 'Mozilla/5.0' } }, PHASE = '역금융', LIVE_MAX = 140; // PHASE는 홈 화면의 우라가미 국면과 같게 둔다
const J = f => JSON.parse(fs.readFileSync(f)), here = f => path.join(__dirname, f);
const main = J(here('../data.json')).items.filter(x => x.mk === 'KR' && !x.e && x.s !== '대기자금' && /^[0-9A-Z]{6}$/.test(x.c)).map(x => ({ c: x.c, n: x.n, s: x.s, in: 1 })), has = new Set(main.map(x => x.c));
const items = main.concat(J(here('../charts/u/index.json')).filter(x => x[2] === 'KR' && x[3] !== 'KOSPI ETF' && !/스팩/.test(x[1]) && !has.has(x[0])).map(x => ({ c: x[0], n: x[1], s: x[3] === 'KOSDAQ' ? '코스닥' : '코스피' })));
let prev = null; try { prev = J(PREV); } catch (e) {}
const kst = t => new Date(t + 9 * 36e5), ymd = t => +kst(t).toISOString().slice(0, 10).replace(/-/g, ''), now = Date.now(), today = ymd(now), done = kst(now).getUTCHours() >= 16;
const get = async (u, f) => { for (let k = 0; k < 3; k++) { try { const r = await fetch(u, { ...H, signal: AbortSignal.timeout(15000) }); if (!r.ok) throw Error(r.status); return f(await r.text()); } catch (e) { if (k === 2) throw e; await new Promise(q => setTimeout(q, 1500 * (k + 1))); } } };
// 큰 추세선이 차트와 같게 나오도록 차트 파일의 첫 날부터 받는다
const daily = (c, from) => get(`https://api.finance.naver.com/siseJson.naver?symbol=${c}&requestType=1&startTime=${from}&endTime=${today}&timeframe=day`, t => { const a = JSON.parse(t.replace(/'/g, '"').replace(/,\s*\]/g, ']')).slice(1).map(z => [+z[0], ...z.slice(1)]).filter(z => done || z[0] < today).map(z => z[1] ? z : [z[0], z[4], z[4], z[4], z[4], 0]); if (!a.length) throw Error('빈 일봉'); return a; });
const hourly = c => get(`https://api.stock.naver.com/chart/domestic/item/${c}/minute60?startDateTime=${ymd(now - 14 * 864e5)}0800&endDateTime=${today}2359`, t => JSON.parse(t).map(d => [+String(d.localDateTime).slice(0, 12), +d.openPrice, +d.highPrice, +d.lowPrice, +d.currentPrice]).filter(z => z[4] > 0 && (done || Math.floor(z[0] / 1e4) < today)));
(async () => {
  const ks = await daily('KOSPI', ymd(now - 520 * 864e5)), dates = ks.slice(-331).map(z => z[0]), asof = dates[dates.length - 1];
  if (prev && prev.v === 2 && prev.asof === asof && prev.lq && !prev.force && (!HIT || fs.existsSync(PHIT))) { console.log('이미 최신', asof); return; }
  const hr = J(PHR); if (Object.keys(hr).length < 1000) throw Error('이전 시간봉 기록이 비었다');
  // 시장별 시가총액 300위까지 = 중대형주(한국거래소 규모 구분과 같은 순위), 그 밖은 소형주
  const big = new Set(); for (const m of ['KOSPI', 'KOSDAQ']) { const a = []; for (let p = 1; p <= 12 && a.length < 300; p++) a.push(...await get(`https://m.stock.naver.com/api/stocks/marketValue/${m}?page=${p}&pageSize=100`, t => JSON.parse(t).stocks.filter(z => z.stockEndType === 'stock' && /0$/.test(z.itemCode) && !/스팩/.test(z.stockName)).map(z => z.itemCode))); if (a.length < 300) throw Error('시가총액 순위를 못 받았다 ' + m); a.slice(0, 300).forEach(c => big.add(c)); }
  const kc = ks.map(z => z[4]), kv = ks.map(z => z[5]), m = (a, n) => a.slice(-n).reduce((x, y) => x + y, 0) / n, up = kc[kc.length - 1] > m(kc, 120), hv = m(kv, 20) > m(kv, 120);
  const out = { v: 2, asof, made: now, phase: PHASE, ko: up ? (hv ? 'A3 과열' : 'A1·A2 상승초중반') : (hv ? 'B3 투매' : 'B1·B2 하락초중반'), total: 0, dates, sig: [], lq: {}, st: {} }, all = {}, nh = {}, bad = [], dv = {}; let i = 0;
  const hitFrom = dates[Math.max(0, dates.length - 125)];
  await Promise.all(Array.from({ length: 10 }, async () => { while (i < items.length) { const it = items[i++], c = it.c; if (hr[c]) nh[c] = hr[c]; try {
    const [d, h] = await Promise.all([daily(c, it.in ? 20230905 : 20241101), hourly(c)]), M = new Map(d.map(z => [z[0], z])), first = Math.max(0, dates.findIndex(q => M.has(q)));
    if (d[d.length - 1][0] < dates[dates.length - 20]) continue; // 오래 거래가 없는 종목(상장폐지 등)
    if (HIT) d.forEach((z, j) => { if (j && z[0] >= hitFrom && z[5] > 0 && d[j - 1][4] > 0) (dv[z[0]] = dv[z[0]] || []).push([z[4] * z[5] / 1e8, c, (z[4] / d[j - 1][4] - 1) * 100, z[4] >= z[2]]); });
    let p = 0; const x = dates.slice(first).map(q => { const z = M.get(q); if (z) { p = z[4]; return z; } return [q, p, p, p, p, 0]; });
    const mk = a => ({ n: it.n, s: it.s, h: a.map(z => z[2]), l: a.map(z => z[3]), c: a.map(z => z[4]), v: a.map(z => +z[5].toPrecision(3)) });
    const g = K.group(h), days = [...new Set(h.map(z => Math.floor(z[0] / 1e4)))].sort(), from = days[1] || 0; // 첫날은 일부만 올 수 있어 쓰지 않는다
    const cut = from || asof, join = (o, tf) => [...(o || []).filter(z => z[0] < cut), ...g[tf].filter(z => z[0] >= cut)] /* 겹치는 날은 새로 받은 것으로 */, o = hr[c] || [];
    const b4 = join(o[0], 4).slice(-42), b2 = join(o[1], 2).slice(-44); nh[c] = [b4, b2]; out.total++;
    const q5 = x.slice(-5), av = q5.reduce((s, z) => s + z[4] * z[5], 0) / 5 / 1e8, lg = big.has(c) ? 1 : 0; // 거래대금 = 종가 × 거래량
    if (q5.length === 5 && q5.every(z => z[5] > 0) && av >= (lg ? 300 : 150)) out.lq[c] = [Math.round(av), lg];
    const b = K.big(d.map(z => [z[0], z[2], z[3], z[4]])), z = x[x.length - 1];
    all[c] = () => ({ ...mk(x), b4, b2, tl: [b.up, b.dn].map(q => q && q.map(v => +v.toPrecision(7))) }); if (it.in) out.st[c] = all[c]();
    if (out.lq[c] && x.length > 1) { const y = { ...mk(x.slice(0, -1)), b4, b2 }, r = K.judge(K.prep(y, dates.slice(0, -1), asof), { h: z[2], l: z[3], c: z[4], v: z[5] }, h.filter(q => Math.floor(q[0] / 1e4) === asof), PHASE, { up: b.up && b.up[0], dn: b.dn && b.dn[0] }); if (r.hit) out.sig.push({ c, ...r.hit }); }
  } catch (e) { bad.push(it.n + ' ' + e.message); } } }));
  if (bad.length > items.length * .03 || main.filter(x => !out.st[x.c]).length > 8) throw Error('못 받은 종목 ' + bad.length + '개: ' + bad.slice(0, 5).join(', '));
  out.sig.sort(K.order);
  // 장중 실시간 계산에 쓸 지난 봉: 기본 종목 + 과매도가 2개 이상 겹친 종목
  out.sig.filter(q => !has.has(q.c) && (q.k.includes('os') || q.k.includes('near'))).slice(0, LIVE_MAX).forEach(q => { out.st[q.c] = all[q.c](); });
  if (HIT) { // 시간외 가격이 섞인 전일 종가 때문에 상한가 등락률이 30%에서 조금 벗어날 수 있어 28.5~31.5%로 본다
    const h = {}; let n = 0; for (const q of Object.keys(dv).sort().reverse()) dv[q].sort((a, b) => b[0] - a[0]).forEach(([a, c, r, top], k) => { const lim = top && r >= 28.5 && r <= 31.5 ? 1 : 0; if (lim || (k < 30 && r >= 5)) { (h[c] = h[c] || []).push([+q, lim, +r.toFixed(1), Math.round(a), k + 1]); n++; } });
    fs.writeFileSync(HIT, JSON.stringify({ asof, from: hitFrom, d: h })); console.log('상한가·거래상위', n, '건', Object.keys(h).length, '종목');
  }
  fs.writeFileSync(OUT, JSON.stringify(out)); fs.writeFileSync(OHR, JSON.stringify(nh));
  console.log(asof, out.ko, '종목', out.total, '실패', bad.length, bad.slice(0, 5).join(','), '거래대금 통과', Object.keys(out.lq).length, '걸린', out.sig.length, ['os', 'near', 'fib', 'up', 'dn'].map(k => k + ' ' + out.sig.filter(q => q.k.includes(k)).length).join(', '), '실시간', Object.keys(out.st).length);
})().catch(e => { console.error('실패:', e.message); process.exit(1); });
