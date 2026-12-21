# 깃허브 자동 실행(5분마다)용: 네이버 실시간 시세 → live.json
import json, sys, time, urllib.request

OUT = sys.argv[1] if len(sys.argv) > 1 else 'live.json'
H = {'User-Agent': 'Mozilla/5.0'}
items = json.load(open('stock/data.json', encoding='utf-8'))['items']
codes = [i['c'] for i in items if i.get('mk') == 'KR']


def get(u):
    for k in range(3):
        try:
            return json.loads(urllib.request.urlopen(urllib.request.Request(u, headers=H), timeout=20).read())
        except Exception as e:
            err = e
            time.sleep(2 * (k + 1))
    print('fail', u, err)
    return {}


def num(s):
    try:
        return float(str(s).replace(',', ''))
    except Exception:
        return None


def row(d):
    o = d.get('overMarketPriceInfo') if d.get('marketStatus') != 'OPEN' else None
    if o and not o.get('overPrice'):
        o = None
    s = o or d
    return [num(o['overPrice'] if o else d.get('closePrice')), num(s.get('openPrice')), num(s.get('highPrice')), num(s.get('lowPrice')),
            num(s.get('accumulatedTradingVolumeRaw') or s.get('accumulatedTradingVolume')), num(s.get('fluctuationsRatio')),
            s.get('localTradedAt', ''), 1 if d.get('marketStatus') == 'OPEN' else 0]


out = {'t': int(time.time() * 1000), 'src': 'github', 'kr': {}, 'ix': {}}
for i in range(0, len(codes), 100):
    for d in get('https://polling.finance.naver.com/api/realtime/domestic/stock/' + ','.join(codes[i:i + 100])).get('datas', []):
        out['kr'][d['itemCode']] = row(d)
for d in get('https://polling.finance.naver.com/api/realtime/domestic/index/KOSPI,KOSDAQ').get('datas', []):
    out['ix'][d['itemCode'].lower()] = row(d)
json.dump(out, open(OUT, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
print('kr', len(out['kr']), 'ix', len(out['ix']))
