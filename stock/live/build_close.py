# 장마감 급등 50종목(오른 종목이 적은 날은 30개 이상이면 통과): 네이버 상승 순위 → 15:30 종가로 다시 계산 → JSON
# 쓰는 법: python stock/live/build_close.py out.json  (정규장이 끝난 15:35 이후, 그날 안에)
# 상승 이유(why)는 넣지 않는다. 뉴스·공시를 확인해 이유 파일을 만든 뒤 close_related.py로 채운다.
import concurrent.futures as F
import datetime as T
import json
import sys
import time
import urllib.error
import urllib.request

OUT = sys.argv[1] if len(sys.argv) > 1 else 'close.json'
H = {'User-Agent': 'Mozilla/5.0'}
MINV = 10  # 거래대금 하한(억원): 거의 거래되지 않은 종목을 뺀다
N, NMIN = 50, 30


def get(u):
    for k in range(3):
        try:
            return json.loads(urllib.request.urlopen(urllib.request.Request(u, headers=H), timeout=20).read())
        except urllib.error.HTTPError as e:
            if e.code == 404 and 'page=2' in u:  # 오른 종목이 한 쪽뿐인 날
                return {'stocks': []}
            err = e
        except Exception as e:
            err = e
        time.sleep(1 + k)
    raise SystemExit(f'fail {u} {err}')


num = lambda s: float(str(s).replace(',', ''))
now = T.datetime.now(T.timezone(T.timedelta(hours=9)))
day = now.strftime('%Y%m%d')
if now.hour * 60 + now.minute < 935:
    raise SystemExit('정규장이 아직 끝나지 않았습니다')

L = []
for m in ('KOSPI', 'KOSDAQ'):
    L += [(m, x) for g in (1, 2) for x in get(f'https://m.stock.naver.com/api/stocks/up/{m}?page={g}&pageSize=60')['stocks']
          if x['stockEndType'] == 'stock' and '스팩' not in x['stockName']]


def one(z):
    m, x = z
    val = num(x['accumulatedTradingValue']) / 100  # 백만원 → 억원
    if val < MINV or not x['localTradedAt'].startswith(now.strftime('%Y-%m-%d')):
        return None
    b = get(f"https://api.stock.naver.com/chart/domestic/item/{x['itemCode']}/minute?startDateTime={day}0900&endDateTime={day}1530")
    if not b:
        return None
    p = b[-1]['currentPrice']                                      # 15:30 종가
    base = num(x['closePrice']) - num(x['compareToPreviousClosePrice'])  # 기준가
    return dict(c=x['itemCode'], n=x['stockName'], m='코스피' if m == 'KOSPI' else '코스닥', p=int(p), d=int(p - base),
                r=round((p / base - 1) * 100, 2), hi=int(max(i['highPrice'] for i in b)), lo=int(min(i['lowPrice'] for i in b)),
                o=int(b[0]['openPrice']), v=round(val, 1), cap=round(num(x['marketValue'])), last=b[-1]['localDateTime'])


R = list({x['c']: x for x in F.ThreadPoolExecutor(8).map(one, L) if x}.values())  # 두 쪽에 겹친 종목은 한 번만
R.sort(key=lambda x: -x['r'])
if len(R) < NMIN:
    raise SystemExit(f'오늘 거래된 상승 종목이 {len(R)}개뿐입니다. 휴장일이거나 자료를 받지 못했습니다')
IX = []
for k, n in (('KOSPI', '코스피'), ('KOSDAQ', '코스닥')):
    z = get(f'https://m.stock.naver.com/api/index/{k}/basic')
    IX.append([n, num(z['closePrice']), float(z['fluctuationsRatio'])])
json.dump({'v': 1, 'days': [{'day': now.strftime('%Y-%m-%d'), 'at': now.strftime('%H:%M'), 'min': MINV, 'list': R[:N], 'ix': IX, 'sum': []}]},
          open(OUT, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
for i, x in enumerate(R[:N + 4], 1):
    print(i, x['c'], x['n'], x['m'], x['p'], x['d'], x['r'], x['v'], x['last'])
