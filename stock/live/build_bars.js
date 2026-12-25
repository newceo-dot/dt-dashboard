// 차트의 빈 거래일을 채울 최근 일봉(45봉)을 만든다. 국내는 네이버, 미국은 야후 공개 시세를 쓰고 키가 필요 없다.
// node stock/live/build_bars.js <이전 bars.json> <새 bars.json>
const fs = require('fs'), path = require('path');
const [, , PREV, OUT] = process.argv, H = { headers: { 'User-Agent': 'Mozilla/5.0' } }, now = Date.now(), N = 45;
const IX = { 'X:KOSPI': 'KOSPI', 'X:KOSDAQ': 'KOSDAQ' };
const items = JSON.parse(fs.readFileSync(path.join(__dirname, '../data.json'))).items.filter(x => (x.mk === 'KR' && /^[0-9A-Z]{6}$/.test(x.c)) || (x.mk === 'US' && /^[A-Z.\-]+$/.test(x.c))).concat(Object.keys(IX).map(c => ({ c, mk: 'KR' })));
let prev = {}; try { prev = JSON.parse(fs.readFileSync(PREV)).d || {}; } catch (e) {}
const at = (t, tz) => { const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(t)).map(x => [x.type, x.value])); return { d: +(p.year + p.month + p.day), h: +p.hour }; };
const kr = at(now, 'Asia/Seoul'), us = at(now, 'America/New_York'), from = at(now - 80 * 864e5, 'Asia/Seoul').d;
const get = async u => { for (let k = 0; k < 3; k++) { try { const r = await fetch(u, { ...H, signal: AbortSignal.timeout(12000) }); if (!r.ok) throw Error(r.status); return await r.text(); } catch (e) { if (k === 2) throw e; await new Promise(q => setTimeout(q, 1000 * (k + 1))); } } };
const KR = async c => JSON.parse((await get(`https://api.finance.naver.com/siseJson.naver?symbol=${IX[c] || c}&requestType=1&startTime=${from}&endTime=${kr.d}&timeframe=day`)).replace(/'/g, '"').replace(/,\s*\]/g, ']')).slice(1).map(z => [+z[0], z[1], z[2], z[3], z[4], z[5]]).filter(z => z[1] > 0 && (z[0] < kr.d || kr.h >= 16));
const US = async c => { const j = JSON.parse(await get(`https://query1.finance.yahoo.com/v8/finance/chart/${c.replace('.', '-')}?range=3mo&interval=1d`)).chart.result[0], q = j.indicators.quote[0], r = v => +v.toFixed(4); return j.timestamp.map((t, i) => [at(t * 1000, 'America/New_York').d, q.open[i], q.high[i], q.low[i], q.close[i], q.volume[i]]).filter(z => z[1] > 0 && z[4] > 0 && (z[0] < us.d || us.h >= 17)).map(z => [z[0], r(z[1]), r(z[2]), r(z[3]), r(z[4]), z[5] || 0]); };
(async () => {
  const d = {}, bad = []; let i = 0;
  await Promise.all(Array.from({ length: 8 }, async () => { while (i < items.length) { const { c, mk } = items[i++]; try { const a = await (mk === 'KR' ? KR : US)(c); if (!a.length) throw Error('빈 일봉'); d[c] = a.slice(-N); } catch (e) { bad.push(c + ' ' + e.message); if (prev[c]) d[c] = prev[c]; } } }));
  if (Object.keys(d).length < items.length * .5) throw Error('절반 넘게 못 받음: ' + bad.slice(0, 5).join(', '));
  if (JSON.stringify(d) === JSON.stringify(prev)) { console.log('일봉 변화 없음'); return; }
  fs.writeFileSync(OUT, JSON.stringify({ v: 1, made: now, d }));
  const last = c => d[c] && d[c][d[c].length - 1][0]; console.log('종목', Object.keys(d).length, '/', items.length, '국내', last('005930'), '미국', last('AAPL'), '실패', bad.slice(0, 8).join(', ') || '없음', bad.length);
})().catch(e => { console.error('일봉 실패:', e.message); process.exit(1); });
