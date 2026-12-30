// 여러 봉(주·일·4시간·2시간·1시간) 과매도·과매수 일치를 장 마감 뒤 미리 계산해 mtf.json(화면용)과 mh/<종목>.json(charts/m 뒤에 이어 붙일 시간봉)을 만든다.
// node stock/live/build_mtf.js <bars.json> <이전 mh 폴더> <새 mtf.json> <새 mh 폴더>
// 계산식은 index.html의 MTF-CORE를 그대로 꺼내 쓴다(화면과 값이 갈리지 않게). 국내는 네이버(최근 6거래일만 와서 계속 이어 붙임), 미국은 야후 시간봉.
const fs = require('fs'), path = require('path'), [, , BARS, PMH, OUT, OMH] = process.argv, R = path.join(__dirname, '..'), now = Date.now(), H = { headers: { 'User-Agent': 'Mozilla/5.0' } };
const J = f => { try { return JSON.parse(fs.readFileSync(f)); } catch (e) { return null; } }, fnm = c => c.replace(/[^A-Za-z0-9]/g, '_'), day = t => Math.floor(t / 1e4);
const m = fs.readFileSync(path.join(R, 'index.html'), 'utf8').match(/const MTF=(\(\(\)=>\{[\s\S]*?\}\)\(\));\s*\/\* ===== \/MTF-CORE/); if (!m) throw Error('MTF-CORE를 못 찾음');
const MTF = new Function('return ' + m[1])();
const at = (t, tz) => +new Date(t).toLocaleString('sv-SE', { timeZone: tz }).replace(/\D/g, '').slice(0, 12), kr = at(now, 'Asia/Seoul'), us = at(now, 'America/New_York');
const get = async u => { for (let k = 0; ; k++) { try { const r = await fetch(u, { ...H, signal: AbortSignal.timeout(12000) }); if (!r.ok) throw Error(r.status); return await r.json(); } catch (e) { if (k === 2) throw e; await new Promise(q => setTimeout(q, 1000 * (k + 1))); } } };
// 저장된 시간봉과 같은 규칙: 정규장 봉만(국내 9~14시 시작, 미국 9:30~15:30 시작), 끝난 날만
const reg = (a, mk) => a.filter(z => { const t = z[0] % 1e4; return z[4] > 0 && (mk === 'KR' ? t >= 900 && t < 1500 : t >= 930 && t < 1600); });
const KR = async c => (await get(`https://api.stock.naver.com/chart/domestic/item/${c}/minute60?startDateTime=${day(at(now - 14 * 864e5, 'Asia/Seoul'))}0800&endDateTime=${day(kr)}2359`)).map(d => [+String(d.localDateTime).slice(0, 12), +d.openPrice, +d.highPrice, +d.lowPrice, +d.currentPrice, +d.accumulatedTradingVolume || 0]).filter(z => day(z[0]) < day(kr) || kr % 1e4 >= 1600);
const US = async c => { const j = (await get(`https://query1.finance.yahoo.com/v8/finance/chart/${c.replace('.', '-')}?range=3mo&interval=60m&includePrePost=false`)).chart.result[0], q = j.indicators.quote[0], r = v => +(+v).toFixed(4); return j.timestamp.map((t, i) => [at(t * 1000, 'America/New_York'), r(q.open[i]), r(q.high[i]), r(q.low[i]), r(q.close[i]), q.volume[i] || 0]).filter(z => day(z[0]) < day(us) || us % 1e4 >= 1700); };
const kC = {}, daily = c => { const f = fnm(c); let h = 0; for (const x of f) h = (h * 31 + x.charCodeAt(0)) % 100003; const k = h % 40, o = kC[k] || (kC[k] = J(path.join(R, 'charts/k', k + '.json')) || {}); return (o[f] || J(path.join(R, 'charts', f + '.json')) || {}).d; };
(async () => {
  const B = J(BARS).d, L = J(path.join(R, 'data.json')).items.filter(x => x.s !== '대기자금'), d = {}, bad = []; let i = 0; fs.mkdirSync(OMH, { recursive: true });
  const one = async ({ c, mk }) => {
    const D = (daily(c) || []).map(z => z.slice()), a = B[c] || [], f = fnm(c) + '.json', S = (J(path.join(R, 'charts/m', f)) || {}).h || []; if (!D.length || !a.length || !S.length) throw Error('자료 없음');
    D.forEach(z => { if (!(z[1] > 0 && z[2] > 0 && z[3] > 0) && z[4] > 0) z[1] = z[2] = z[3] = z[4]; });
    const l = D[D.length - 1], o = a.find(z => z[0] === l[0]); if (!o || Math.abs(o[4] / l[4] - 1) > .006) throw Error('일봉이 안 이어짐'); a.forEach(z => { if (z[0] > l[0]) D.push(z); });
    const end = day(S[S.length - 1][0]), add = new Map((J(path.join(PMH, f)) || []).filter(z => day(z[0]) > end).map(z => [z[0], z]));
    let err = null; try { reg(await (mk === 'KR' ? KR : US)(c), mk).forEach(z => { if (day(z[0]) > end) add.set(z[0], z); }); } catch (e) { err = e; }
    const N = [...add.values()].sort((x, y) => x[0] - y[0]); if (N.length) fs.writeFileSync(path.join(OMH, f), JSON.stringify(N)); if (err) throw err;
    // 빠진 날이나 액면분할처럼 가격이 어긋난 날이 있으면 틀린 신호를 내지 않게 뺀다
    const cl = new Map(N.map(z => [day(z[0]), z[4]])); for (const z of D) if (z[0] > end && z[5] > 0) { const p = cl.get(z[0]); if (!p) throw Error('시간봉 빠짐 ' + z[0]); if (Math.abs(p / z[4] - 1) > .12) throw Error('가격 어긋남 ' + z[0]); }
    const r = MTF.run(reg(S, mk).concat(N), D, { off: 0, fill: mk === 'KR' }); d[c] = [r.R.map(q => q.na ? 9 : q.s), r.asof];
  };
  await Promise.all(Array.from({ length: 8 }, async () => { while (i < L.length) { const x = L[i++]; try { await one(x); } catch (e) { bad.push(x.c + ' ' + e.message); } } }));
  const n = Object.keys(d).length; console.log('여러 봉', n, '/', L.length, '일치', Object.values(d).filter(z => z[0].filter(s => s === -1).length > 2 || z[0].filter(s => s === 1).length > 2).length, '실패', bad.length, bad.slice(0, 8).join(', '));
  if (n < L.length * .5) throw Error('절반 넘게 못 만듦'); fs.writeFileSync(OUT, JSON.stringify({ v: 1, made: now, d }));
})().catch(e => { console.error('여러 봉 실패:', e.message); process.exit(1); });
