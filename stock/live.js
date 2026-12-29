/* 실시간 연동
   국내: 네이버 증권 공개 시세(JSONP, 5초, 가입 불필요) → 막히면 내 중계 서버(설정 시) → 깃허브 자동 갱신 live.json
   미국·지수·원자재: 하이퍼리퀴드 24시간 시세(5초), 코인: 바이낸스(5초)
   차트는 정규장 시간에만 마지막 봉을 고친다(장 밖 24시간 가격은 위 숫자로만). */
{
const LIVE = window.DTLIVE = {};
const RAW = 'https://raw.githubusercontent.com/newceo-dot/dt-dashboard/stock-live/live.json';
const API = 'https://api.github.com/repos/newceo-dot/dt-dashboard/contents/live.json?ref=stock-live';
const WK = 'etfdash-worker', KWK = 'etfdash-kiwoom', KWURL = 'http://127.0.0.1:8790';
const DEFW = 'https://stock-relay.newceo81.workers.dev';   // 기본 중계 서버(클라우드플레어 워커) 주소: 넣어 두면 모든 기기가 자동으로 쓴다
try { const qw = new URLSearchParams(location.search).get('worker'); if (qw && /^https:\/\//.test(qw)) localStorage.setItem(WK, qw); } catch (e) {}
try { const qk = new URLSearchParams(location.search).get('kiwoom'); if (qk === '1') localStorage.setItem(KWK, '1'); if (qk === '0') localStorage.removeItem(KWK); } catch (e) {}
const getK = () => { try { return localStorage.getItem(KWK) === '1'; } catch (e) { return false; } };
const krSession = () => { const P = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Seoul', weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date()).map(x => [x.type, x.value])); const hm = +P.hour * 60 + +P.minute; return !/Sat|Sun/.test(P.weekday) && hm >= 539 && hm <= 931; };
const tfetch = (u, ms) => { const c = new AbortController(), t = setTimeout(() => c.abort(), ms); return fetch(u, { cache: 'no-store', signal: c.signal }).finally(() => clearTimeout(t)); };
const getW = () => { let v = ''; try { v = localStorage.getItem(WK); } catch (e) {} return (v == null ? DEFW : v).trim().replace(/\/+$/, ''); };
const ST = { kr: '', krT: 0, us: 0, cr: 0, kwFail: 0, kwT: 0 };
const HLMAP = { 'X:NQ': 'XYZ100', 'X:NDX': 'XYZ100', 'X:SPX': 'SP500', 'X:GOLD': 'GOLD', 'X:WTI': 'CL' };
const IXK = { 'X:NQ': 'nq', 'X:SPX': 'spx', 'X:KOSPI': 'kospi', 'X:KOSDAQ': 'kosdaq', 'X:GOLD': 'gold', 'X:WTI': 'oil' };
let D = null, HL = new Set(), coins = [];

fetch('data.json', { cache: 'no-cache' }).then(r => r.json()).then(j => { D = j; start(); }).catch(() => {});

const krCodes = () => { const a = D.items.filter(x => x.mk === 'KR').map(x => x.c); try { (window.cvFAV ? [...window.cvFAV] : []).forEach(c => { if (/^[0-9A-Z]{6}$/.test(c) && /^[0-9]/.test(c) && !a.includes(c)) a.push(c); }); } catch (e) {} try { [...(window.planCodes ? window.planCodes() : []), ...(window.nwCodes ? window.nwCodes() : [])].forEach(c => { if (/^[0-9A-Z]{6}$/.test(c) && !a.includes(c)) a.push(c); }); } catch (e) {} try { (window.dtPaCodes ? window.dtPaCodes() : []).forEach(c => { if (/^[0-9][0-9A-Z]{5}$/.test(c) && !a.includes(c)) a.push(c); }); } catch (e) {} return a; };
const put = (code, v) => { LIVE[code] = Object.assign(LIVE[code] || {}, v); };

/* ---- 국내 ---- */
const takeKR = j => {
  if (!j || !j.kr) return false;
  for (const [c, r] of Object.entries(j.kr)) if (r && r[0]) put(c, { p: r[0], o: r[1], h: r[2], l: r[3], v: r[4], cp: r[5], at: r[6], open: !!r[7], mk: 'KR' });
  for (const [k, r] of Object.entries(j.ix || {})) if (r && r[0]) put('X:' + k.toUpperCase(), { p: r[0], o: r[1], h: r[2], l: r[3], cp: r[5], at: r[6], open: !!r[7], mk: 'KR' });
  ST.krT = j.t || Date.now();
  return true;
};
/* 네이버 공개 시세: 스크립트 태그(JSONP)로 받아 브라우저 출처 제한을 피한다 */
let nvSeq = 0, nvFail = 0;
const jsonp = url => new Promise((res, rej) => {
  const cb = '__nvcb' + (++nvSeq), s = document.createElement('script');
  const done = (f, v) => { clearTimeout(to); window[cb] = () => {}; setTimeout(() => { try { delete window[cb]; } catch (e) {} }, 30000); s.remove(); f(v); };
  const to = setTimeout(() => done(rej, new Error('timeout')), 8000);
  window[cb] = j => done(res, j);
  s.onerror = () => done(rej, new Error('load'));
  s.charset = 'euc-kr'; s.async = true; s.src = url + '&_callback=' + cb;
  document.head.appendChild(s);
});
const nnum = v => { if (v == null || v === '') return 0; const n = parseFloat(String(v).replace(/,/g, '')); return isFinite(n) ? n : 0; };
const sgn = rf => (rf === '4' || rf === '5') ? -1 : 1;
async function naverKR() {
  const codes = krCodes(), cur = window.cvCur && window.cvCur();
  if (cur && /^[0-9A-Z]{6}$/.test(cur) && !codes.includes(cur)) codes.push(cur);
  const now = new Date().toISOString(), out = { t: Date.now(), kr: {}, ix: {} };
  for (let i = 0; i < codes.length; i += 170) {
    const j = await jsonp('https://polling.finance.naver.com/api/realtime?query=SERVICE_ITEM:' + codes.slice(i, i + 170).join(',') + (i ? '' : '|SERVICE_INDEX:KOSPI,KOSDAQ'));
    if (!j || j.resultCode !== 'success') throw new Error('naver');
    for (const a of j.result.areas || []) for (const d of a.datas || []) {
      if (a.name === 'SERVICE_INDEX') { const k = 100; out.ix[d.cd.toLowerCase()] = [d.nv / k, d.ov / k, d.hv / k, d.lv / k, d.aq, sgn(d.rf) * Math.abs(d.cr), now, d.ms === 'OPEN' ? 1 : 0]; continue; }
      const open = d.ms === 'OPEN', x = d.nxtOverMarketPriceInfo;
      const nxt = !open && x && x.overMarketStatus === 'OPEN' && x.overPrice ? x : null;   // 정규장 밖엔 대체거래소(NXT) 가격
      if (nxt) { const p = nnum(nxt.overPrice), c = nxt.compareToPreviousPrice && nxt.compareToPreviousPrice.code; out.kr[d.cd] = [p, nnum(nxt.openPrice), nnum(nxt.highPrice), nnum(nxt.lowPrice), nnum(nxt.accumulatedTradingVolumeRaw), sgn(c) * Math.abs(nnum(nxt.fluctuationsRatio)), nxt.localTradedAt || now, 0]; }
      else out.kr[d.cd] = [d.nv, d.ov, d.hv, d.lv, d.aq, sgn(d.rf) * Math.abs(d.cr), now, open ? 1 : 0];
    }
  }
  return out;
}
/* 분봉 받는 곳: 키움 중계기(이 컴퓨터) → 내 중계 서버(클라우드플레어, 모든 기기) */
const kwLive = () => getK() && (ST.kwFail || 0) < 3;
const minURL = () => kwLive() ? KWURL : (getW() && (ST.wmFail || 0) < 3 ? getW() : '');
/* 보고 있는 국내 종목의 최근 분봉을 차트에 합치기 (키움 5초, 중계 서버 10초마다) */
async function kwMin(cur) {
  const base = minURL(), gap = base === KWURL ? 5000 : 10000;
  if (!base || !cur || !/^[0-9]{6}$/.test(cur) || !window.cvMergeMin || Date.now() - (ST.mT || 0) < gap) return;
  ST.mT = Date.now();
  try { const r = await tfetch(base + '/m?code=' + cur, 8000); const j = await r.json(); if (r.ok && j.a && j.a.length) window.cvMergeMin(cur, j); } catch (e) {}
}
// 차트가 분봉 파일이 없는 국내 종목도 바로 받게 (키움 중계기나 내 중계 서버가 있을 때)
window.cvKwOn = () => !!minURL();
window.cvKiwoomMin = async c => {
  const base = minURL(); if (!base) return null;
  try { const r = await tfetch(base + '/m?code=' + c, 15000); if (!r.ok) throw new Error(r.status); ST.mT = Date.now(); if (base !== KWURL) ST.wmFail = 0; return r.json(); }
  catch (e) { if (base !== KWURL) ST.wmFail = (ST.wmFail || 0) + 1; else { ST.kwFail = (ST.kwFail || 0) + 1; ST.kwT = Date.now(); } throw e; }
};
let krBusy = false;
async function pollKR() {
  if (krBusy || document.hidden) return; krBusy = true;
  try {
    const w = getW();
    let nv = null, kwOk = false;
    // 1순위: 내 컴퓨터의 키움 중계기 (켜 둔 경우, 정규장 시간)
    if (getK() && krSession() && (ST.kwFail < 3 || Date.now() - ST.kwT > 30e3)) {
      try {
        const codes = krCodes(), cur = window.cvCur && window.cvCur();
        if (cur && /^[0-9A-Z]{6}$/.test(cur) && !codes.includes(cur)) codes.push(cur);
        const r = await tfetch(KWURL + '/q?idx=1&codes=' + codes.join(','), 4000);
        const j = await r.json();
        if (r.ok && takeKR(j)) { kwOk = true; ST.kr = 'kiwoom'; ST.kwFail = 0; kwMin(cur); }
        else throw new Error(j.err || r.status);
      } catch (e) { ST.kwFail = (ST.kwFail || 0) + 1; ST.kwT = Date.now(); ST.kwErr = String(e.message || e); }
    }
    if (!kwOk && (nvFail < 3 || Math.random() < 0.1)) { try { nv = await naverKR(); nvFail = 0; } catch (e) { nvFail++; } }
    if (kwOk) {}
    else if (nv && takeKR(nv)) { ST.kr = 'naver'; if (krSession()) kwMin(window.cvCur && window.cvCur()); }
    else if (w) {
      const cur = window.cvCur && window.cvCur();
      const codes = krCodes(); if (cur && /^[0-9A-Z]{6}$/.test(cur) && !codes.includes(cur)) codes.push(cur);
      const r = await fetch(w + '/q?idx=1&codes=' + codes.join(','), { cache: 'no-store' });
      if (takeKR(await r.json())) { ST.kr = 'worker'; if (krSession()) kwMin(cur); }
    } else {
      let j = null;
      try { const r = await fetch(RAW + '?t=' + Math.floor(Date.now() / 30000), { cache: 'no-store' }); if (r.ok) j = await r.json(); } catch (e) {}
      // 저장소 주소가 막히거나 오래됐으면 깃허브 API로 (시간당 60번 한도라 3분에 한 번만)
      if ((!j || Date.now() - (j.t || 0) > 12 * 60e3) && Date.now() - (ST.apiT || 0) > 180e3) {
        ST.apiT = Date.now();
        try { const r = await fetch(API, { headers: { Accept: 'application/vnd.github.raw' }, cache: 'no-store' }); if (r.ok) { const k = await r.json(); if (!j || (k.t || 0) > (j.t || 0)) j = k; } } catch (e) {}
      }
      if (j && takeKR(j)) ST.kr = 'github';
    }
  } catch (e) { ST.kr = ST.kr ? ST.kr : 'fail'; }
  krBusy = false; apply();
}

/* ---- 미국·지수·원자재 (하이퍼리퀴드 xyz) ---- */
async function pollUS() {
  if (document.hidden) return;
  try {
    const r = await fetch('https://api.hyperliquid.xyz/info', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ type: 'metaAndAssetCtxs', dex: 'xyz' }) });
    const [meta, ctx] = await r.json(); const by = {};
    meta.universe.forEach((u, i) => { by[u.name.replace(/^xyz:/, '')] = ctx[i]; });
    HL = new Set(Object.keys(by));
    const set = (code, sym) => { const c = by[sym]; if (!c || !c.markPx) return; const p = +c.markPx, pv = +c.prevDayPx; put(code, { p, cp: pv ? (p / pv - 1) * 100 : null, at: new Date().toISOString(), mk: 'US', perp: 1 }); };
    D.items.filter(x => x.mk === 'US').forEach(x => set(x.c, x.c.replace('.', '')));
    Object.entries(HLMAP).forEach(([code, sym]) => set(code, sym));
    ST.us = Date.now();
  } catch (e) {}
  apply();
}

/* ---- 코인 (바이낸스) ---- */
async function pollCR() {
  if (document.hidden || !coins.length) return;
  try {
    const r = await fetch('https://api.binance.com/api/v3/ticker/24hr?symbols=' + encodeURIComponent(JSON.stringify(coins.map(c => c + 'USDT'))));
    (await r.json()).forEach(t => put('X:' + t.symbol.replace(/USDT$/, ''), { p: +t.lastPrice, o: +t.openPrice, h: +t.highPrice, l: +t.lowPrice, cp: +t.priceChangePercent, at: new Date().toISOString(), mk: 'CR', open: true }));
    ST.cr = Date.now();
  } catch (e) {}
  apply();
}

/* ---- 화면에 반영 ---- */
const fmt = (v, d) => v.toLocaleString('en-US', { maximumFractionDigits: d, minimumFractionDigits: d });
function apply() {
  // 위 주요 지수 칸
  document.querySelectorAll('[data-cvx]').forEach(el => {
    const L = LIVE[el.dataset.cvx]; if (!L || !L.p) return;
    const b = el.querySelector('b'), em = el.querySelector('em'); if (!b) return;
    const d = el.dataset.cvx === 'X:WTI' ? 2 : 0;
    b.textContent = fmt(L.p, d);
    if (em && L.cp != null) { em.textContent = (L.cp > 0 ? '+' : '') + L.cp.toFixed(1) + '%'; em.className = L.cp > 0 ? 'up' : L.cp < 0 ? 'dn' : ''; }
    el.classList.add('lv');
  });
  if (window.cvLiveTick) window.cvLiveTick();
  if (window.nwTick) window.nwTick();
  if (window.cvFavTick) window.cvFavTick();
  badge();
}

/* ---- 상태 배지 + 설정 ---- */
const ago = t => { if (!t) return ''; const s = Math.round((Date.now() - t) / 1000); return s < 60 ? s + '초 전' : Math.round(s / 60) + '분 전'; };
function badge() {
  let b = document.getElementById('lvB');
  if (!b) {
    const css = document.createElement('style');
    css.textContent = `#lvB{position:fixed;left:10px;bottom:10px;z-index:900;display:flex;gap:6px;align-items:center;padding:7px 11px;border-radius:999px;background:#10223a;color:#fff;font:600 12px/1.2 system-ui,sans-serif;border:0;cursor:pointer;box-shadow:0 2px 10px rgba(0,0,0,.25)}
@media(max-width:760px){#lvB{left:auto;right:10px;bottom:calc(66px + env(safe-area-inset-bottom,0px));padding:5px 9px;font-size:11px;opacity:.92}#lvB .lvD{display:none}}
#lvB i{width:8px;height:8px;border-radius:50%;background:#3ddc84;display:inline-block}#lvB i.w{background:#ffb020}#lvB i.x{background:#ff5252}
.lv b{transition:color .3s}
#lvP{position:fixed;left:10px;bottom:52px;z-index:901;width:min(420px,calc(100vw - 20px));max-height:75vh;overflow:auto;background:var(--bg,#fff);color:var(--ink,#14110f);border:1px solid #c9d3e3;border-radius:12px;padding:14px;font:14px/1.55 system-ui,sans-serif;box-shadow:0 8px 30px rgba(0,0,0,.25)}
#lvP h3{margin:0 0 6px;font-size:16px}#lvP ol{padding-left:20px;margin:6px 0}#lvP input{width:100%;font-size:16px;padding:8px;border:1px solid #c9d3e3;border-radius:8px;box-sizing:border-box}
#lvP button{font:inherit;padding:8px 12px;border-radius:8px;border:1px solid #c9d3e3;background:#fff;color:#10223a;cursor:pointer;margin:6px 6px 0 0}#lvP button.p{background:#10223a;color:#fff;border-color:#10223a}
#lvP pre{max-height:160px;overflow:auto;background:#f4f6fa;color:#10223a;padding:8px;border-radius:8px;font-size:11px;white-space:pre}#lvP small{color:#667}`;
    document.head.appendChild(css);
    b = document.createElement('button'); b.id = 'lvB'; b.type = 'button'; b.setAttribute('aria-label', '실시간 연결 상태와 설정');
    b.addEventListener('click', panel); document.body.appendChild(b);
  }
  const fast = ST.kr === 'worker' || ST.kr === 'naver' || ST.kr === 'kiwoom', krOk = fast || ST.kr === 'github', fresh = ST.krT && Date.now() - ST.krT < (fast ? 30e3 : 15 * 60e3);
  const cls = fast && fresh ? '' : krOk ? 'w' : 'x';
  b.innerHTML = `<i class="${cls}"></i>실시간<span class="lvD"> · 국내 ${ST.kr === 'kiwoom' ? '키움 2초' : ST.kr === 'naver' ? '5초' : ST.kr === 'worker' ? '3초' : ST.kr === 'github' ? '5분' : '연결 전'}${ST.krT ? ' (' + ago(ST.krT) + ')' : ''} · 미국 ${ST.us ? '5초' : '—'}</span>`;
}
async function panel() {
  let p = document.getElementById('lvP'); if (p) { p.remove(); return; }
  p = document.createElement('div'); p.id = 'lvP'; p.setAttribute('role', 'dialog'); p.setAttribute('aria-label', '실시간 설정');
  const w = getW();
  p.innerHTML = `<h3>실시간 연동</h3>
<p><b>미국 주식·지수·금·유가</b>: 하이퍼리퀴드 24시간 시세로 5초마다 바뀌어요. 미국 정규장 밖에는 24시간 선물 가격이라 실제 종가와 조금 다를 수 있어요(차트 봉은 정규장에만 고침).<br>
<b>국내 주식·ETF</b>: 지금은 <b>${ST.kr === 'kiwoom' ? '키움증권 시세로 2초마다(오늘 1분봉 포함)' : ST.kr === 'naver' ? '네이버 증권 공개 시세로 5초마다' : ST.kr === 'worker' ? '내 중계 서버로 3초마다' : '깃허브 자동 갱신으로 5분마다'}</b> 바뀌어요. 정규장 밖(08:00~08:50, 15:30~20:00)에는 넥스트레이드(NXT) 가격이에요.<br>
<div id="lvK"><b>키움 연결 (내 컴퓨터)</b><br><small>키움자동매매 폴더의 <b>3_키움시세중계.bat</b>를 켜 두면 국내 시세가 키움에서 2초마다 오고, 차트에 오늘 1분봉이 실시간으로 채워져요. 이 컴퓨터의 이 브라우저에서만 적용돼요. 브라우저가 「로컬 네트워크 접근」을 물으면 허용하세요.</small><br>
<button type="button" class="p" id="lvKon">${getK() ? '키움 연결 끄기' : '키움 연결 켜기'}</button> <span id="lvKs"><small>${getK() ? (ST.kr === 'kiwoom' ? '연결됨' : '중계기 확인 중… ' + (ST.kwErr ? '(' + ST.kwErr + ')' : '')) : '꺼짐'}</small></span></div>
${favKey() ? `<div id="lvL"><b>연결 링크</b><br><small>관심 종목은 가족 모두 같이 보고, <b>보유 종목은 사람마다 따로</b> 저장돼요. 이 기기는 <b>${myId() === 'main' ? '주인(나)' : '가족 ' + myId()}</b> 보유를 써요. 링크는 다른 사람에게 보내지 마세요.</small><br>
<button type="button" id="lvMy">내 다른 기기용 링크 복사</button> <button type="button" id="lvFam">가족용 새 링크 만들기</button><div id="lvLk" style="word-break:break-all;font-size:12px;margin-top:4px"></div></div>` : ''}
<b>내 중계 서버 (모든 기기)</b><br><small>클라우드플레어 무료 중계 서버를 만들어 두면 <b>휴대폰·다른 컴퓨터에서도 모든 국내 종목의 분봉</b>(1·5·15분·1시간, 최근 약 7거래일)이 나오고 실시간으로 채워져요. 네이버 시세가 막힐 때 예비 시세로도 써요. ${getW() ? '<b>지금 연결돼 있어요.</b>' : ''}</small></p>
<ol><li><a href="https://dash.cloudflare.com/sign-up" target="_blank" rel="noopener">클라우드플레어</a>에 무료 가입</li>
<li>왼쪽 메뉴 <b>Workers &amp; Pages → Create → Create Worker</b> → 이름 정하고 <b>Deploy</b></li>
<li><b>Edit code</b>를 눌러 있던 코드를 지우고 아래 코드를 붙여 넣은 뒤 <b>Deploy</b></li>
<li>위에 보이는 주소(…workers.dev)를 복사해 아래 칸에 넣고 <b>저장</b></li></ol>
<button type="button" id="lvCp">중계 코드 복사</button><pre id="lvCode">불러오는 중…</pre>
<label for="lvW"><small>내 중계 서버 주소</small></label><input id="lvW" placeholder="https://이름.내아이디.workers.dev" value="${w.replace(/"/g, '&quot;')}">
<button type="button" class="p" id="lvS">저장</button><button type="button" id="lvT">연결 시험</button><button type="button" id="lvX">닫기</button>
<p id="lvM"><small>키·로그인 없이 네이버 증권 공개 시세를 받아 옮겨 주기만 해요. 무료 한도(하루 10만 번) 안에서 충분해요. 참고용, 매매 권유 아님.</small></p>`;
  document.body.appendChild(p);
  const code = await fetch('live/worker.js?t=' + Date.now(), { cache: 'no-store' }).then(r => r.text()).catch(() => '');
  p.querySelector('#lvCode').textContent = code || '코드를 불러오지 못했어요.';
  p.querySelector('#lvCp').onclick = () => navigator.clipboard.writeText(code).then(() => msg('복사했어요. 클라우드플레어 코드 칸에 붙여 넣으세요.'), () => msg('복사가 막혔어요. 위 코드를 길게 눌러 직접 복사하세요.'));
  p.querySelector('#lvX').onclick = () => p.remove();
  const lnk = me => location.origin + location.pathname + '?sync=' + encodeURIComponent(favKey()) + (me && me !== 'main' ? '&me=' + me : '');
  const cpL = (u, t) => { const box = p.querySelector('#lvLk'); box.textContent = u; navigator.clipboard.writeText(u).then(() => { box.insertAdjacentHTML('afterbegin', '<b>' + t + ' 복사했어요.</b><br>'); }, () => { box.insertAdjacentHTML('afterbegin', '<b>복사가 막혔어요. 아래 주소를 길게 눌러 복사하세요.</b><br>'); }); };
  const bMy = p.querySelector('#lvMy'); if (bMy) bMy.onclick = () => cpL(lnk(myId()), '내 링크를');
  const bFam = p.querySelector('#lvFam'); if (bFam) bFam.onclick = () => { const a = new Uint8Array(6); crypto.getRandomValues(a); const id = 'f' + [...a].map(x => x.toString(36).padStart(2, '0')).join('').slice(0, 9); cpL(lnk(id), '가족용 새 링크를'); };
  p.querySelector('#lvKon').onclick = async () => {
    const ks = p.querySelector('#lvKs');
    if (getK()) { try { localStorage.removeItem(KWK); } catch (e) {} ST.kr = ''; ks.innerHTML = '<small>껐어요. 네이버 시세(5초)로 돌아가요.</small>'; p.querySelector('#lvKon').textContent = '키움 연결 켜기'; restartKR(); return; }
    ks.innerHTML = '<small>중계기 확인 중…</small>';
    try { const r = await tfetch(KWURL + '/ping', 3000); const j = await r.json(); if (!j.ok) throw 0;
      localStorage.setItem(KWK, '1'); ST.kwFail = 0; p.querySelector('#lvKon').textContent = '키움 연결 끄기';
      ks.innerHTML = `<small>연결됐어요 (키움 ${j.mode === 'real' ? '실전' : '모의'} 서버). ${krSession() ? '' : '정규장(09:00~15:30)에만 키움 시세를 써요.'}</small>`; restartKR();
    } catch (e) { ks.innerHTML = '<small>중계기가 안 켜져 있어요. 3_키움시세중계.bat를 먼저 실행하세요.</small>'; }
  };
  const msg = t => { p.querySelector('#lvM').textContent = t; };
  const test = async u => { try { const r = await fetch(u.replace(/\/+$/, '') + '/q?idx=1&codes=005930', { cache: 'no-store' }); const j = await r.json(); return j.kr && j.kr['005930'] ? j.kr['005930'][0] : null; } catch (e) { return null; } };
  p.querySelector('#lvT').onclick = async () => { const u = p.querySelector('#lvW').value.trim(); if (!u) return msg('주소를 넣어 주세요.'); msg('시험 중…'); const v = await test(u); msg(v ? `연결됐어요. 삼성전자 ${v.toLocaleString()}원` : '연결이 안 돼요. 주소와 코드를 다시 확인하세요.'); };
  p.querySelector('#lvS').onclick = async () => { const u = p.querySelector('#lvW').value.trim(); if (u && !/^https:\/\//.test(u)) return msg('https:// 로 시작하는 주소를 넣어 주세요.'); if (u) { msg('시험 중…'); const v = await test(u); if (!v) return msg('연결이 안 돼서 저장하지 않았어요.'); } try { localStorage.setItem(WK, u); } catch (e) {} ST.kr = ''; ST.krT = 0; ST.wmFail = 0; msg(u ? '저장했어요. 이제 이 기기에서도 모든 종목 분봉이 나와요.' : '지웠어요.'); restartKR(); };
}

/* ---- 공통 관심 종목 (깃허브 사이트에서: 내 중계 서버에 저장, 모든 기기가 같이 봄) ---- */
const FK = 'etfdash-favkey';
try { const sp = new URLSearchParams(location.search), k = sp.get('sync'); if (k) { localStorage.setItem(FK, k); sp.delete('sync'); history.replaceState(null, '', location.pathname + (sp.toString() ? '?' + sp : '') + location.hash); } } catch (e) {}
const favKey = () => { try { return localStorage.getItem(FK) || ''; } catch (e) { return ''; } };
// 보유는 사람마다 따로: 링크의 me 값으로 구분 (없으면 main = 주인)
const MK = 'etfdash-me';
try { const sp = new URLSearchParams(location.search), m = sp.get('me'); if (m && /^[A-Za-z0-9_-]{1,32}$/.test(m)) { if ((localStorage.getItem(MK) || 'main') !== m) localStorage.removeItem('etfdash-hold'); localStorage.setItem(MK, m); sp.delete('me'); history.replaceState(null, '', location.pathname + (sp.toString() ? '?' + sp : '') + location.hash); } } catch (e) {}
const myId = () => { try { return localStorage.getItem(MK) || 'main'; } catch (e) { return 'main'; } };
const inClaude = () => !!(window.claude && window.claude.use);
const ftoast = t => { let el = document.getElementById('favToast'); if (!el) { el = document.createElement('div'); el.id = 'favToast'; el.setAttribute('role', 'status'); el.style.cssText = 'position:fixed;left:50%;bottom:120px;transform:translateX(-50%);background:#111827;color:#fff;padding:10px 16px;border-radius:12px;font-size:14px;z-index:9999;max-width:90vw;text-align:center;box-shadow:0 6px 20px rgba(0,0,0,.25)'; document.body.appendChild(el); } el.textContent = t; el.hidden = false; clearTimeout(ftoast.t); ftoast.t = setTimeout(() => { el.hidden = true; }, 3500); };
let favAt = 0, favBusy = false, favLast = null;
async function favPull() {
  const w = getW(); if (!w || inClaude() || favBusy || document.hidden || !window.cvFavSet) return;
  try { const r = await tfetch(w + '/fav', 8000); const j = await r.json(); if (!r.ok || !Array.isArray(j.codes)) return; ST.favKV = !j.nokv; if ((j.at || 0) >= favAt) { favAt = j.at || 0; favLast = JSON.stringify(j.codes); window.cvFavSet(j.codes); } } catch (e) {}
}
window.cvFavPushW = async codes => {
  const w = getW(); if (!w || inClaude()) return;
  const j0 = JSON.stringify(codes); if (j0 === favLast) return;
  const k = favKey();
  if (!k) { ftoast('이 기기는 공통 관심 목록 연결 전이라 이 기기에만 저장돼요. 연결 링크를 한 번 열어 주세요.'); return; }
  favBusy = true;
  try {
    const p = await fetch(w + '/fav', { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify({ key: k, codes }) });
    const j = await p.json();
    if (p.ok && j.ok) { favAt = j.at; favLast = j0; }
    else if (j.err === 'key') ftoast('연결 키가 맞지 않아 이 기기에만 저장됐어요.');
    else if (j.nokv) ftoast('중계 서버에 저장 공간(KV)이 아직 연결되지 않았어요.');
    else ftoast('공통 저장에 실패했어요. 잠시 뒤 다시 해 주세요.');
  } catch (e) { ftoast('공통 저장에 실패했어요. 인터넷 연결을 확인해 주세요.'); }
  favBusy = false;
};

/* ---- 보유 종목 (연결 키가 있는 기기끼리만 공통) ---- */
let holdAt = 0, holdLast = null, holdBusy = false;
async function holdPull() {
  const w = getW(), k = favKey(); if (!w || !k || inClaude() || holdBusy || document.hidden || !window.cvHoldSet) return;
  try {
    const r = await fetch(w + '/hold', { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify({ key: k, me: myId() }) }); const j = await r.json();
    if (!r.ok || j.nokv) return;
    if (j.hold == null) { const H = window.cvHOLD || {}; if (Object.keys(H).length) window.cvHoldPushW(H); return; } // 서버가 비어 있으면 이 기기 보유를 처음 목록으로 올림
    if ((j.at || 0) >= holdAt) { holdAt = j.at || 0; holdLast = JSON.stringify(j.hold); window.cvHoldSet(j.hold); }
  } catch (e) {}
}
window.cvHoldPushW = async H => {
  const w = getW(); if (!w || inClaude()) return;
  const j0 = JSON.stringify(H); if (j0 === holdLast) return;
  const k = favKey(); if (!k) { ftoast('이 기기는 연결 전이라 보유 종목이 이 기기에만 저장돼요. 연결 링크를 한 번 열어 주세요.'); return; }
  holdBusy = true;
  try {
    const p = await fetch(w + '/hold', { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify({ key: k, me: myId(), hold: H }) }); const j = await p.json();
    if (p.ok && j.ok) { holdAt = j.at; holdLast = JSON.stringify(j.hold); }
    else if (j.err === 'key') ftoast('연결 키가 맞지 않아 보유 종목이 이 기기에만 저장됐어요.');
    else ftoast('보유 종목 공통 저장에 실패했어요. 잠시 뒤 다시 해 주세요.');
  } catch (e) { ftoast('보유 종목 공통 저장에 실패했어요. 인터넷 연결을 확인해 주세요.'); }
  holdBusy = false;
};

/* ---- 차트 설정·그린 선 (주인이 바꾸면 사이트에 오는 누구나 같이 봄) ----
   VB = 마지막으로 서버와 맞춘 상태 {at, cv, draw}. 지금 상태와 VB가 다른 부분이 이 기기에서 바꾼 것이다.
   주인 기기(연결 키 + main): 바꾼 부분만 서버 판 위에 얹어 올린다. 그 밖의 기기: 서버 판을 따르고 직접 그린 선만 이 기기에 남긴다 */
const VK = 'etfdash-vbase', J = JSON.stringify;
let VB = null, vBusy = false, vT = 0, vOff = 0, vFirst = true; try { VB = JSON.parse(localStorage.getItem(VK)); } catch (e) {}
const vOwner = () => !!favKey() && myId() === 'main';
const vStat = m => { const a = window.cvAuth || {}; if (a.pub === m) return; window.cvAuth = Object.assign({}, a, { pub: m }); if (window.cvMkStat) window.cvMkStat(); };
const vClean = (x, d) => { if (typeof x === 'number') return isFinite(x) ? x : null; if (typeof x === 'boolean' || x == null) return x; if (typeof x === 'string') return x.replace(/[<>"'`&]/g, '').slice(0, 200); if (d > 6 || typeof x !== 'object') return null; if (Array.isArray(x)) return x.map(y => vClean(y, d + 1)); const o = {}; for (const k of Object.keys(x)) if (k !== '__proto__') o[k] = vClean(x[k], d + 1); return o; };
const vMerge = (S, C, own) => { // S 서버, C 지금 화면
  const cv = Object.assign({}, S.cv || C.cv), draw = Object.assign({}, S.draw), B = VB;
  if (own && B && S.cv) for (const k of new Set([...Object.keys(C.cv), ...Object.keys(B.cv || {})])) if (J(C.cv[k]) !== J((B.cv || {})[k])) { if (C.cv[k] === undefined) delete cv[k]; else cv[k] = C.cv[k]; }
  for (const c of new Set([...Object.keys(C.draw), ...Object.keys((B && B.draw) || {})])) {
    const now = C.draw[c] || [], was = (B && B.draw && B.draw[c]) || [], srv = (S.draw && S.draw[c]) || []; if (J(now) === J(was)) continue;
    const W = new Map(was.map(z => [z.id, J(z)])), N = new Map(now.map(z => [z.id, z])), have = new Set(srv.map(z => z.id));
    const L = own ? srv.filter(z => N.has(z.id) || !W.has(z.id)).map(z => N.has(z.id) && J(N.get(z.id)) !== W.get(z.id) && W.has(z.id) ? N.get(z.id) : z) : srv.slice();
    now.forEach(z => { if (!have.has(z.id) && (!W.has(z.id) || (own && J(z) !== W.get(z.id)))) L.push(z); });
    if (L.length) draw[c] = L; else delete draw[c];
  }
  return { cv, draw };
};
const vBase = (at, S) => { VB = { at, cv: S.cv, draw: S.draw }; try { localStorage.setItem(VK, J(VB)); } catch (e) {} };
const vTake = (S, own) => { const M = vMerge(S, window.cvViewGet(), own); window.cvViewApply(M); const C = window.cvViewGet(); vBase(S.at || 0, { cv: S.cv ? Object.fromEntries(Object.keys(C.cv).map(k => [k, own && J(M.cv[k]) !== J(S.cv[k]) ? S.cv[k] : C.cv[k]])) : {}, draw: S.draw || {} }); };
async function viewPull() {
  const w = getW(); if (!w || inClaude() || vBusy || vT || document.hidden || !window.cvViewGet || Date.now() < vOff || (window.cvViewBusy && window.cvViewBusy())) return;
  vBusy = true;
  try {
    const r = await tfetch(w + '/view', 8000), j = await r.json();
    if (r.ok && (!j.view || j.nokv)) { vOff = Date.now() + 6e5; vStat('old'); } // 중계 서버가 아직 옛 코드
    else if (r.ok) {
      const own = vOwner(), S = { cv: j.cv ? vClean(j.cv, 0) : null, draw: vClean(j.draw || {}, 0), at: j.at || 0 }; vStat(own ? 'own' : 'view');
      if (!vT && !(window.cvViewBusy && window.cvViewBusy()) && S.at >= ((VB && VB.at) || 0) && (vFirst || S.at !== (VB && VB.at))) { if (S.at) vTake(S, own); vFirst = false; }
      if (own && vDiff()) vT = setTimeout(viewPush, 300);
    }
  } catch (e) {}
  vBusy = false;
}
const vDiff = () => { const C = window.cvViewGet(); return !VB || J(C.draw) !== J(VB.draw) || Object.keys(Object.assign({}, C.cv, VB.cv)).some(k => J(C.cv[k]) !== J(VB.cv[k])); };
async function viewPush(re) {
  clearTimeout(vT); vT = 0; const w = getW(), k = favKey(); if (!w || inClaude() || !vOwner() || !window.cvViewGet || Date.now() < vOff) return;
  if (vBusy && !re) { vT = setTimeout(viewPush, 1500); return; }
  vBusy = true;
  try {
    const C = window.cvViewGet(), body = J({ key: k, base: (VB && VB.at) || 0, cv: C.cv, draw: C.draw });
    const p = await fetch(w + '/view', { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body, keepalive: body.length < 6e4 }), j = await p.json();
    if (p.ok && j.ok) vBase(j.at, C);
    else if (p.status === 409 && !re) { vTake({ cv: j.cv ? vClean(j.cv, 0) : null, draw: vClean(j.draw || {}, 0), at: j.at }, true); await viewPush(1); }
    else if (j.err === 'key') { vOff = Date.now() + 6e5; ftoast('연결 키가 맞지 않아 차트 설정이 이 기기에만 저장됐어요.'); }
    else if (!j.view) { vOff = Date.now() + 6e5; vStat('old'); }
    else ftoast('차트 설정 공통 저장에 실패했어요. 잠시 뒤 다시 시도할게요.');
  } catch (e) {}
  vBusy = false;
}
// 바꾼 뒤 1.5초 조용하면 한 번에 올린다
window.cvViewDirty = () => { if (inClaude() || !vOwner() || vFirst) return; clearTimeout(vT); vT = setTimeout(viewPush, 1500); };

/* ---- 매매 신호 올리기 (연결 키가 있는 기기에서 30분마다) ---- */
let sigT = 0;
async function sigPush() {
  const w = getW(), k = favKey(); if (!w || !k || inClaude() || document.hidden || !window.cvSigBuild || Date.now() - sigT < 30 * 60e3) return;
  sigT = Date.now();
  try { const s = await window.cvSigBuild(); if (!s || !s.rbs) return; await fetch(w + '/sig', { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify({ key: k, sig: s }) }); ST.sigAt = Date.now(); } catch (e) { sigT = Date.now() - 25 * 60e3; }
}

let krTimer = null;
function restartKR() { clearInterval(krTimer); pollKR(); krTimer = setInterval(pollKR, getK() ? 2000 : 5000); }
function start() {
  coins = ['BTC', 'ETH', 'SOL', 'XRP', 'BNB', 'ADA', 'AVAX', 'DOGE'];
  restartKR(); pollUS(); pollCR();
  setInterval(pollUS, 5000); setInterval(pollCR, 5000); setInterval(badge, 5000);
  favPull(); setTimeout(favPull, 2500); setInterval(favPull, 30000);
  setTimeout(holdPull, 1500); setTimeout(holdPull, 4000); setInterval(holdPull, 30000);
  viewPull(); setTimeout(viewPull, 2000); setInterval(viewPull, 60000);
  setTimeout(sigPush, 20000); setInterval(sigPush, 60000);
  document.addEventListener('visibilitychange', () => { if (document.hidden && vT) viewPush(); if (!document.hidden) { viewPull(); pollKR(); pollUS(); pollCR(); favPull(); holdPull(); } });
}
}
