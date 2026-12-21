// 주식·ETF 대시보드 실시간 중계 (클라우드플레어 워커, 무료)
// 네이버 증권 실시간 시세를 받아 대시보드가 읽을 수 있게 넘겨 준다. 키·로그인 필요 없음.
// 사용: https://<내 워커 주소>/q?codes=005930,000660&idx=1
export default {
  async fetch(req) {
    const cors = {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, OPTIONS',
      'Cache-Control': 'no-store',
      'Content-Type': 'application/json; charset=utf-8',
    };
    if (req.method === 'OPTIONS') return new Response(null, { headers: cors });
    const u = new URL(req.url);
    if (u.pathname !== '/q') return new Response(JSON.stringify({ ok: true, use: '/q?codes=005930,000660&idx=1' }), { headers: cors });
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
