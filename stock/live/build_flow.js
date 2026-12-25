// 외국인·기관·개인 순매수와 그날 종가·전일 대비(네이버 공개 자료, 키 없음) 최근 60일을 만든다.
// node stock/live/build_flow.js <이전 flow.json> <새 flow.json>   행: [날짜, 외국인, 기관, 개인, 종가, 전일 대비]
const fs = require('fs'), path = require('path');
const [, , PREV, OUT] = process.argv, N = 60;
const items = JSON.parse(fs.readFileSync(path.join(__dirname, '../data.json'))).items.filter(x => x.mk === 'KR' && !x.e && /^[0-9A-Z]{6}$/.test(x.c)).map(x => x.c);
let prev = {}; try { prev = JSON.parse(fs.readFileSync(PREV)).d || {}; } catch (e) {}
const num = v => { const n = +String(v).replace(/[,+]/g, ''); if (v == null || v === '' || !isFinite(n)) throw Error('숫자 아님 ' + v); return n; };
const get = async c => { for (let k = 0; k < 3; k++) { try { const r = await fetch(`https://m.stock.naver.com/api/stock/${c}/trend?pageSize=${N}`, { headers: { 'User-Agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(12000) }); if (!r.ok) throw Error(r.status); return await r.json(); } catch (e) { if (k === 2) throw e; await new Promise(q => setTimeout(q, 1000 * (k + 1))); } } };
(async () => {
  const d = {}, bad = []; let i = 0;
  await Promise.all(Array.from({ length: 6 }, async () => { while (i < items.length) { const c = items[i++]; try { const a = (await get(c)).map(z => [+z.bizdate, num(z.foreignerPureBuyQuant), num(z.organPureBuyQuant), num(z.individualPureBuyQuant), num(z.closePrice), num(z.compareToPreviousClosePrice)]).sort((a, b) => a[0] - b[0]); if (!a.length) throw Error('빈 자료'); d[c] = a; } catch (e) { bad.push(c + ' ' + e.message); if (prev[c]) d[c] = prev[c]; } } }));
  if (Object.keys(d).length < items.length * .5 || bad.length > items.length * .5) throw Error('절반 넘게 못 받음: ' + bad.slice(0, 5).join(', '));
  const S = o => JSON.stringify(Object.keys(o).sort().map(k => [k, o[k]]));
  if (S(d) === S(prev)) { console.log('매매 자료 변화 없음'); return; }
  const asof = Math.max(...Object.values(d).map(a => a[a.length - 1][0]));
  fs.writeFileSync(OUT, JSON.stringify({ asof, made: Date.now(), d }));
  console.log('종목', Object.keys(d).length, '/', items.length, '기준', asof, '실패', bad.length, bad.slice(0, 8).join(', '));
})().catch(e => { console.error('매매 자료 실패:', e.message); process.exit(1); });
