// 차트의 빈 거래일을 채울 최근 일봉(45봉)을 만든다. 국내는 네이버, 미국은 야후 공개 시세를 쓰고 키가 필요 없다.
// node stock/live/build_bars.js <이전 bars.json> <새 bars.json>
const fs = require('fs'), path = require('path');
const [, , PREV, OUT] = process.argv, H = { headers: { 'User-Agent': 'Mozilla/5.0' } }, now = Date.now(), N = 45;
const IX = { 'X:KOSPI': 'KOSPI', 'X:KOSDAQ': 'KOSDAQ' };
const items = JSON.parse(fs.readFileSync(path.join(__dirname, '../data.json'))).items.filter(x => (x.mk === 'KR' && /^[0-9A-Z]{6}$/.test(x.c)) || (x.mk === 'US' && /^[A-Z.\-]+$/.test(x.c))).concat(Object.keys(IX).map(c => ({ c, mk: 'KR' })));
let prev = {}, prevZ = {}; try { const j = JSON.parse(fs.readFileSync(PREV)); prev = j.d || {}; prevZ = j.z || {}; } catch (e) {}
const at = (t, tz) => { const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(t)).map(x => [x.type, x.value])); return { d: +(p.year + p.month + p.day), h: +p.hour }; };
const kr = at(now, 'Asia/Seoul'), us = at(now, 'America/New_York'), from = at(now - 80 * 864e5, 'Asia/Seoul').d;
const get = async u => { for (let k = 0; k < 3; k++) { try { const r = await fetch(u, { ...H, signal: AbortSignal.timeout(12000) }); if (!r.ok) throw Error(r.status); return await r.text(); } catch (e) { if (k === 2) throw e; await new Promise(q => setTimeout(q, 1000 * (k + 1))); } } };
const KR = async c => JSON.parse((await get(`https://api.finance.naver.com/siseJson.naver?symbol=${IX[c] || c}&requestType=1&startTime=${from}&endTime=${kr.d}&timeframe=day`)).replace(/'/g, '"').replace(/,\s*\]/g, ']')).slice(1).map(z => [+z[0], z[1], z[2], z[3], z[4], z[5]]).filter(z => z[1] > 0 && (z[0] < kr.d || kr.h >= 16));
const US = async c => { const j = JSON.parse(await get(`https://query1.finance.yahoo.com/v8/finance/chart/${c.replace('.', '-')}?range=3mo&interval=1d`)).chart.result[0], q = j.indicators.quote[0], r = v => +v.toFixed(4); return j.timestamp.map((t, i) => [at(t * 1000, 'America/New_York').d, q.open[i], q.high[i], q.low[i], q.close[i], q.volume[i]]).filter(z => z[1] > 0 && z[4] > 0 && (z[0] < us.d || us.h >= 17)).map(z => [z[0], r(z[1]), r(z[2]), r(z[3]), r(z[4]), z[5] || 0]); };
// 4시간봉 주요 매물대: 야후 1시간봉 6개월치를 4시간봉으로 묶어 계산한다. 실패해도 일봉 갱신은 막지 않는다
const Z4 = require('./zones-core.js'), ZX = { 'X:KOSPI': ['^KS11', 'KR'], 'X:KOSDAQ': ['^KQ11', 'KR'], 'X:SPX': ['^GSPC', 'US'], 'X:NDX': ['^NDX', 'US'], 'X:DJI': ['^DJI', 'US'], 'X:NQ': ['NQ=F'], 'X:HSI': ['^HSI'], 'X:N225': ['^N225'], 'X:GOLD': ['GC=F'], 'X:WTI': ['CL=F'], 'X:USDKRW': ['KRW=X'] };
const zone = async (c, s, mk) => { const r = await fetch(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(s)}?range=6mo&interval=60m`, { ...H, signal: AbortSignal.timeout(12000) }); if (!r.ok) throw Error(r.status); const j = (await r.json()).chart.result[0], q = j.indicators.quote[0];
  if (now / 1000 - (j.meta.regularMarketTime || 0) > 15 * 86400) throw Error('옛 자료');
  const px = (d => d && d[d.length - 1][4])(ALLD[c]), z = Z4.kz4Pack(Z4.kz4Bars(j.timestamp.map((t, i) => [t, q.open[i], q.high[i], q.low[i], q.close[i], q.volume[i]]), mk)); if (px && Math.abs(j.meta.regularMarketPrice / px - 1) > .3) throw Error('가격 안 맞음'); return z; };
let ALLD = {};
const zonesAll = async () => { const z = {}, t0 = Date.now(), L = items.filter(x => !ZX[x.c]).map(x => [x.c, x.mk === 'KR' ? [x.c + '.KS', x.c + '.KQ'] : [x.c.replace('.', '-')], x.mk]).concat(Object.entries(ZX).map(([c, [s, mk]]) => [c, [s], mk])); let i = 0, n = 0;
  await Promise.all(Array.from({ length: 6 }, async () => { while (i < L.length && Date.now() - t0 < 120000) { const [c, S, mk] = L[i++]; for (const s of S) { try { const r = await zone(c, s, mk); if (r) { z[c] = r; n++; break; } } catch (e) {} } } }));
  Object.keys(prevZ).forEach(c => { if (!z[c]) z[c] = prevZ[c]; }); console.log('매물대', n, '/', L.length); return z; };
(async () => {
  const d = {}, bad = []; let i = 0;
  await Promise.all(Array.from({ length: 8 }, async () => { while (i < items.length) { const { c, mk } = items[i++]; try { const a = await (mk === 'KR' ? KR : US)(c); if (!a.length) throw Error('빈 일봉'); d[c] = a.slice(-N); } catch (e) { bad.push(c + ' ' + e.message); if (prev[c]) d[c] = prev[c]; } } }));
  if (Object.keys(d).length < items.length * .5) throw Error('절반 넘게 못 받음: ' + bad.slice(0, 5).join(', '));
  ALLD = d; let z = prevZ; try { z = await zonesAll(); } catch (e) { console.log('매물대 실패', e.message); }
  if (JSON.stringify(d) === JSON.stringify(prev) && JSON.stringify(z) === JSON.stringify(prevZ)) { console.log('일봉 변화 없음'); return; }
  fs.writeFileSync(OUT, JSON.stringify({ v: 1, made: now, d, z }));
  const last = c => d[c] && d[c][d[c].length - 1][0]; console.log('종목', Object.keys(d).length, '/', items.length, '국내', last('005930'), '미국', last('AAPL'), '실패', bad.slice(0, 8).join(', ') || '없음', bad.length);
})().catch(e => { console.error('일봉 실패:', e.message); process.exit(1); });
