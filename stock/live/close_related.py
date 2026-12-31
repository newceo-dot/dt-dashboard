# 마감 탭 관련종목: 네이버 증권 테마 편입 종목에서 고른다
# 1) python stock/live/close_related.py 초안.json                 → 종목별 후보 테마만 출력
# 2) python stock/live/close_related.py 초안.json 이유.json        → 이유·관련종목·추이·일봉을 채운다
# 이유.json: {"sum":["요약 1~3문장"],"list":{"종목코드":{"k":"a|t|n","t":"짧은 이유 분류","why":"설명","src":[["매체","https 주소"]],"theme":테마번호 또는 "섹터이름"}}}
# 이유는 등락률 상위 30종목 이상을 채운다. 빠진 종목은 '이유 확인 전'으로 표시된다.
# theme는 후보에 나온 번호만 쓴다. 맞는 테마가 없으면 섹터 이름을 글자로 준다.
import concurrent.futures as F
import json
import re
import sys
import time
import urllib.error
import urllib.request

B = 'https://m.stock.naver.com/api/stocks/theme'
MAXN = 12  # 화면에 보여 줄 종목 수
NAME = {55: '정보보안', 99: '인공지능·지능형로봇'}


def get(u):
    for i in range(4):
        try:
            return json.loads(urllib.request.urlopen(urllib.request.Request(u, headers={'User-Agent': 'Mozilla/5.0'}), timeout=20).read())
        except urllib.error.HTTPError as e:
            if e.code == 404:  # 마지막 쪽 다음
                return None
            err = e
        except Exception as e:
            err = e
        time.sleep(1 + i)
    raise SystemExit(f'fail {u} {err}')


T, tot = {}, 0
for _ in range(3):  # 순위가 바뀌며 빠지는 테마가 있어 다 모일 때까지 다시 훑는다
    for p in range(1, 9):
        j = get(f'{B}?page={p}&pageSize=50')
        if not j:
            break
        tot = j['totalCount']
        T.update({x['no']: x for x in j['groups']})
    if len(T) >= tot:
        break


def one(k):
    o, p = [], 1
    while True:
        j = get(f'{B}/{k}?page={p}&pageSize=100')
        if not j or not j['stocks']:
            break
        o += j['stocks']
        if len(o) >= j['totalCount']:
            break
        p += 1
    return k, sorted({x['itemCode']: (x['itemCode'], x['stockName'], float(x['fluctuationsRatio'])) for x in o}.values(), key=lambda z: -z[2])


with F.ThreadPoolExecutor(5) as ex:
    M = dict(ex.map(one, T))

f = sys.argv[1]
W0 = json.load(open(sys.argv[2], encoding='utf8')) if len(sys.argv) > 2 else None
INFO = W0['list'] if W0 else {}
pick = {c: z['theme'] for c, z in INFO.items() if isinstance(z.get('theme'), int)}
J = json.load(open(f, encoding='utf8'))
if W0:
    J['days'][0]['sum'] = W0['sum']
for x in J['days'][0]['list']:
    c, k = x['c'], pick.get(x['c'])
    x.pop('rl', None)
    x.pop('s', None)
    if c in INFO:
        x.update({q: INFO[c][q] for q in ('k', 't', 'why', 'src')})
        if isinstance(INFO[c].get('theme'), str):
            x['s'] = INFO[c]['theme']
            continue
    elif W0:  # 이유 파일에 없는 종목은 빠뜨리지 않고 '확인 전'으로 올린다
        x.update(k='n', t='이유 확인 전', why='아직 기사와 공시로 오른 이유를 확인하지 않았다.', src=[], s='기타')
        continue
    if k is None:
        print(c, x['n'], x.get('t'), '→ 후보', [(n, T[n]['name']) for n in M if any(z[0] == c for z in M[n])])
        continue
    if not any(z[0] == c for z in M.get(k, [])):
        raise SystemExit(f'{c}는 테마 {k}에 없습니다')
    o = [z for z in M[k] if z[0] != c]
    x['rl'] = [NAME.get(k) or re.sub(r'\(.*?\)', '', T[k]['name']).strip(), [[a, b] for a, b, _ in o[:MAXN]], len(o)]

# 차트에 이어 붙일 최근 일봉(close_d.json)과 카드에 그릴 60거래일 종가(sp)
if not W0:
    raise SystemExit(0)
day = J['days'][0]['day'].replace('-', '')
TOP = {x['c']: x for x in J['days'][0]['list']}
W = {c: x['n'] for c, x in TOP.items()}
for x in TOP.values():
    W.update({c: n for c, n in (x.get('rl') or [0, []])[1] if c not in TOP})


def bars(c):
    st = (time.strftime('%Y%m%d', time.localtime(time.time() - 86400 * (130 if c in TOP else 60))))
    a = get(f'https://api.stock.naver.com/chart/domestic/item/{c}/day?startDateTime={st}0000&endDateTime={day}2359') or []
    o = [[int(z['localDate']), int(z['openPrice']), int(z['highPrice']), int(z['lowPrice']), int(z['closePrice']), int(z['accumulatedTradingVolume'])] for z in a if z['openPrice'] > 0]
    if c in TOP and o and o[-1][0] == int(day):  # 마감 뒤 시간외 가격 대신 15:30 종가 기준
        t = TOP[c]
        o[-1][1:5] = [t['o'], t['hi'], t['lo'], t['p']]
        if len(o) > 1:  # 등락률이 거래소 기준가와 맞도록
            o[-2][4] = t['p'] - t['d']
            o[-2][2], o[-2][3] = max(o[-2][2], o[-2][4]), min(o[-2][3], o[-2][4])
    return c, o


with F.ThreadPoolExecutor(6) as ex:
    BR = dict(ex.map(bars, W))
for c, x in TOP.items():
    x['sp'] = [z[4] for z in BR[c][-60:]]
json.dump({c: [W[c], BR[c][-60:]] for c in W}, open(re.sub(r'\.json$', '-bars.json', f), 'w', encoding='utf8'), ensure_ascii=False, separators=(',', ':'))
json.dump(J, open(f, 'w', encoding='utf8'), ensure_ascii=False, separators=(',', ':'))
