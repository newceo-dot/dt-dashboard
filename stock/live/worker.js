// 주식·ETF 대시보드 실시간 중계 (클라우드플레어 워커, 무료)
// 네이버 증권 실시간 시세를 받아 대시보드가 읽을 수 있게 넘겨 준다. 키·로그인 필요 없음.
// 사용: https://<내 워커 주소>/q?codes=005930,000660&idx=1   (시세)
//       https://<내 워커 주소>/m?code=005930                  (분봉 1·5·15·60분, 최근 약 7거래일)
//       https://<내 워커 주소>/fav                            (공통 관심 종목: 읽기 누구나, 바꾸기는 연결 키 필요)
//       https://<내 워커 주소>/hold  (POST)                   (보유 종목: 사람마다 따로, 읽기·바꾸기 모두 연결 키 필요)
//       https://<내 워커 주소>/sig                            (매매 신호: 대시보드가 계산해 올리고 자동매매 프로그램이 읽음)
//       https://<내 워커 주소>/view                           (차트 설정·그린 선: 읽기 누구나, 바꾸기는 연결 키 필요)
// 공통 관심 종목을 쓰려면 워커 설정 → 바인딩(Bindings)에 KV 이름공간을 변수 이름 DB 로 연결한다.
const FAV_HASH = '5fa26c0d1370ffedcfa6a36a1ad139b8afa23d74d71d0efafbc7a02841f74eac'; // 연결 키의 SHA-256 (키 자체는 코드에 없음)
const FAV_SEED = ['011210','007310','042660','077970','003670','055550','005490','161390','009540','005930','064350','437730','097230','108490','LMT','272210','018290','266420','185750','105840','108320','INTC','097950','004170','011790','034020','066970','293490','329180','302440'];
export default {
  async fetch(req, env) {
    const cors = {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
      'Cache-Control': 'no-store',
      'Content-Type': 'application/json; charset=utf-8',
    };
    if (req.method === 'OPTIONS') return new Response(null, { headers: cors });
    const u = new URL(req.url);
    if (u.pathname === '/m') return minutes(u, cors);
    if (u.pathname === '/fav') return fav(req, env || {}, cors);
    if (u.pathname === '/hold') return hold(req, env || {}, cors);
    if (u.pathname === '/sig') return sig(req, env || {}, cors);
    if (u.pathname === '/view') return view(req, env || {}, cors);
    if (u.pathname !== '/q') return new Response(JSON.stringify({ ok: true, v: 5, m: 1, view: env && env.DB ? 1 : 0, fav: env && env.DB ? 1 : 0, use: '/q?codes=005930,000660&idx=1' }), { headers: cors });
    const codes = [...new Set((u.searchParams.get('codes') || '').split(',').map(s => s.trim()).filter(c => /^[0-9A-Z]{6}$/.test(c)))].slice(0, 300);
    const H = { 'User-Agent': 'Mozilla/5.0' };
    const num = s => { const v = parseFloat(String(s == null ? '' : s).replace(/,/g, '')); return isFinite(v) ? v : null; };
    const row = d => {
      const o = d.overMarketPriceInfo && d.overMarketPriceInfo.overPrice && d.marketStatus !== 'OPEN' ? d.overMarketPriceInfo : null; // 정규장 밖이면 대체거래소(NXT) 가격
      const s = o || d;
      return [num(o ? o.overPrice : d.closePrice), num(s.openPrice), num(s.highPrice), num(s.lowPrice), num(s.accumulatedTradingVolumeRaw || s.accumulatedTradingVolume), num(s.fluctuationsRatio), s.localTradedAt || '', d.marketStatus === 'OPEN' ? 1 : 0];
    };
    const out = { t: Date.now(), src: 'worker', kr: {}, ix: {} };
    const jobs = [];
    for (let i = 0; i < codes.length; i += 100) {
      jobs.push(fetch('https://polling.finance.naver.com/api/realtime/domestic/stock/' + codes.slice(i, i + 100).join(','), { headers: H })
        .then(r => r.json()).then(j => (j.datas || []).forEach(d => { out.kr[d.itemCode] = row(d); })).catch(() => {}));
    }
    if (u.searchParams.get('idx')) {
      jobs.push(fetch('https://polling.finance.naver.com/api/realtime/domestic/index/KOSPI,KOSDAQ', { headers: H })
        .then(r => r.json()).then(j => (j.datas || []).forEach(d => { out.ix[d.itemCode.toLowerCase()] = row(d); })).catch(() => {}));
    }
    await Promise.all(jobs);
    return new Response(JSON.stringify(out), { headers: cors });
  },
};

// 분봉: 네이버 증권 차트(1·5·15·60분)를 받아 [YYYYMMDDHHmm, 시가, 고가, 저가, 종가, 거래량] 줄로 넘긴다
async function minutes(u, cors) {
  const c = (u.searchParams.get('code') || '').trim();
  if (!/^[0-9A-Z]{6}$/.test(c)) return new Response(JSON.stringify({ err: 'code' }), { status: 400, headers: cors });
  const kst = t => new Date(t + 9 * 3600e3).toISOString().slice(0, 10).replace(/-/g, '');
  const now = Date.now(), from = kst(now - 14 * 86400e3) + '0800', to = kst(now) + '2359';
  const H = { 'User-Agent': 'Mozilla/5.0' };
  const get = async (tf, max) => {
    try {
      const r = await fetch(`https://api.stock.naver.com/chart/domestic/item/${c}/${tf}?startDateTime=${from}&endDateTime=${to}`, { headers: H });
      const j = await r.json();
      const rows = (Array.isArray(j) ? j : []).map(d => {
        const cl = +d.currentPrice; if (!isFinite(cl) || !cl) return null;
        const o = +d.openPrice || cl, h = +d.highPrice || Math.max(o, cl), l = +d.lowPrice || Math.min(o, cl);
        return [+String(d.localDateTime).slice(0, 12), o, h, l, cl, +d.accumulatedTradingVolume || 0];
      }).filter(Boolean);
      return rows.slice(-max);
    } catch (e) { return []; }
  };
  const [a, b, f, h] = await Promise.all([get('minute', 1500), get('minute5', 900), get('minute15', 900), get('minute60', 900)]);
  return new Response(JSON.stringify({ t: now, src: 'worker', a, b, f, h }), { headers: cors });
}

// 공통 관심 종목: KV(DB)에 { codes, at } 로 저장
async function fav(req, env, cors) {
  const out = (o, st) => new Response(JSON.stringify(o), { status: st || 200, headers: cors });
  if (!env.DB) return out({ nokv: 1, codes: FAV_SEED, at: 0 });
  if (req.method === 'GET') { const v = await env.DB.get('fav', { type: 'json' }); return out(v && Array.isArray(v.codes) ? v : { codes: FAV_SEED, at: 0 }); }
  if (req.method !== 'POST') return out({ err: 'method' }, 405);
  const b = await keyed(req); if (!b) return out({ err: 'key' }, 403);
  const codes = [...new Set((Array.isArray(b.codes) ? b.codes : []).map(String).filter(c => /^[A-Za-z0-9:._-]{1,20}$/.test(c)))].slice(0, 500);
  const v = { codes, at: Date.now() };
  await env.DB.put('fav', JSON.stringify(v));
  return out(Object.assign({ ok: 1 }, v));
}

// 연결 키 확인: 맞으면 요청 본문(JSON)을, 틀리면 null
async function keyed(req) {
  let b = null; try { b = JSON.parse(await req.text()); } catch (e) {}
  if (!b || typeof b.key !== 'string') return null;
  const h = [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(b.key)))].map(x => x.toString(16).padStart(2, '0')).join('');
  return h === FAV_HASH ? b : null;
}

// 보유 종목: { 종목코드: { p 진입가, q 수량, n 메모, d 날짜 } } — 사람(me)마다 따로, 연결 키가 있어야 읽고 쓴다
async function hold(req, env, cors) {
  const out = (o, st) => new Response(JSON.stringify(o), { status: st || 200, headers: cors });
  if (!env.DB) return out({ nokv: 1 });
  if (req.method !== 'POST') return out({ err: 'method' }, 405);
  const b = await keyed(req); if (!b) return out({ err: 'key' }, 403);
  const me = /^[A-Za-z0-9_-]{1,32}$/.test(String(b.me || '')) ? String(b.me) : 'main', K = 'hold:' + me;
  if (b.hold && typeof b.hold === 'object' && !Array.isArray(b.hold)) {
    const H = {};
    for (const [c, v] of Object.entries(b.hold).slice(0, 500)) {
      if (!/^[A-Za-z0-9:._-]{1,20}$/.test(c) || !v || !(+v.p > 0)) continue;
      H[c] = { p: +v.p, q: +v.q > 0 ? +v.q : null, n: String(v.n || '').slice(0, 200), d: String(v.d || '').slice(0, 20) };
    }
    const v = { hold: H, at: Date.now() };
    await env.DB.put(K, JSON.stringify(v));
    return out(Object.assign({ ok: 1 }, v));
  }
  const v = await env.DB.get(K, { type: 'json' });
  return out(v && v.hold ? v : { hold: null, at: 0 });
}

// 매매 신호: { rbs:[{c,n,sc,p,pb}], eb:{코드:[{p,k,t}]}, names:{코드:이름}, at } — 읽기는 누구나, 올리기는 연결 키
async function sig(req, env, cors) {
  const out = (o, st) => new Response(JSON.stringify(o), { status: st || 200, headers: cors });
  if (!env.DB) return out({ nokv: 1 });
  if (req.method === 'GET') { const v = await env.DB.get('sig', { type: 'json' }); return out(v || { at: 0 }); }
  if (req.method !== 'POST') return out({ err: 'method' }, 405);
  const b = await keyed(req); if (!b || !b.sig || typeof b.sig !== 'object') return out({ err: 'key' }, 403);
  const j = JSON.stringify(b.sig); if (j.length > 300000) return out({ err: 'big' }, 413);
  const v = Object.assign({}, b.sig, { at: Date.now() });
  await env.DB.put('sig', JSON.stringify(v));
  return out({ ok: 1, at: v.at });
}

// 차트 설정과 그린 선: { cv:{설정}, draw:{종목코드:[도형]}, at } — 읽기는 누구나, 바꾸기는 연결 키
// 올리는 쪽이 본 판(base)보다 서버가 새것이면 409로 서버 판을 돌려줘, 합친 뒤 다시 올리게 한다
async function view(req, env, cors) {
  const out = (o, st) => new Response(JSON.stringify(o), { status: st || 200, headers: cors });
  if (!env.DB) return out({ view: 1, nokv: 1, at: 0 });
  const get = async () => (await env.DB.get('view', { type: 'json' })) || { cv: null, draw: {}, at: 0 };
  if (req.method === 'GET') return out(Object.assign({ view: 1 }, await get()));
  if (req.method !== 'POST') return out({ err: 'method' }, 405);
  const b = await keyed(req); if (!b) return out({ view: 1, err: 'key' }, 403);
  if (!b.cv || typeof b.cv !== 'object' || !b.draw || typeof b.draw !== 'object') return out({ view: 1, err: 'data' }, 400);
  const old = await get(); if ((old.at || 0) > (+b.base || 0)) return out(Object.assign({ view: 1, err: 'old' }, old), 409);
  const draw = {};
  for (const [c, L] of Object.entries(b.draw).slice(0, 500)) if (/^[A-Za-z0-9:._=^-]{1,20}$/.test(c) && Array.isArray(L) && L.length) draw[c] = tidy(L.slice(0, 200), 0);
  const v = { cv: tidy(b.cv, 0), draw, at: Math.max(Date.now(), (old.at || 0) + 1) }, j = JSON.stringify(v);
  if (j.length > 400000) return out({ view: 1, err: 'big' }, 413);
  await env.DB.put('view', j);
  return out({ view: 1, ok: 1, at: v.at });
}
// 숫자·짧은 글자·참거짓만 남기고 화면 코드로 쓰일 수 있는 글자는 뺀다
function tidy(x, d) {
  if (typeof x === 'number') return isFinite(x) ? x : null;
  if (typeof x === 'boolean' || x === null) return x;
  if (typeof x === 'string') return x.replace(/[<>"'`&]/g, '').slice(0, 200);
  if (d > 6 || typeof x !== 'object') return null;
  if (Array.isArray(x)) return x.slice(0, 500).map(y => tidy(y, d + 1));
  const o = {}; for (const [k, y] of Object.entries(x).slice(0, 200)) if (/^[A-Za-z0-9_]{1,20}$/.test(k) && k !== '__proto__') o[k] = tidy(y, d + 1); return o;
}
