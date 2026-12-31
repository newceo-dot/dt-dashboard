"""마감 초안 검사기. 사용: python3 stock/live/check_close.py 초안.json 결과폴더 [이전close.json 이전close_d.json [이전why.json]] [--draft]
why.json에는 급등한 날마다 {코드:{날짜:[등락률, 거래대금 억, 상한가 1·0, 이유]}}를 계속 쌓는다(종목 탭의 저장한 종목에 쓴다).
숫자나 형식이 틀리면 결과를 만들지 않고 1로 끝난다(사이트는 이전 자료를 유지).
이유의 근거 기사가 하나도 열리지 않으면 그 종목만 '이유 못 찾음'으로 바꾼다. --draft: 인터넷 확인을 건너뛴다."""
import sys, os, re, json, concurrent.futures as cf
from datetime import datetime
from check_news import text, fetch, when, NOW

KEEP = 10   # 보관할 거래일 수
OLD = 7     # 근거 기사로 인정하는 날짜(일)
CODE = re.compile(r'[0-9][0-9A-Z]{5}$')
isn = lambda v: isinstance(v, (int, float)) and not isinstance(v, bool)


def die(m): print('중단: ' + m); sys.exit(1)


def bars_ok(b): return isinstance(b, list) and 0 < len(b) <= 60 and all(isinstance(r, list) and len(r) == 6 and all(isn(v) for v in r) and r[4] > 0 for r in b)


def shape(x):
    if not (isinstance(x.get('c'), str) and CODE.match(x['c'])): return '코드'
    if not text(x.get('n'), 1, 30) or x.get('m') not in ('코스피', '코스닥'): return '이름·시장'
    if not all(isn(x.get(k)) for k in ('p', 'd', 'r', 'hi', 'lo', 'o', 'v')): return '숫자'
    if x['p'] <= x['d'] or abs((x['p'] / (x['p'] - x['d']) - 1) * 100 - x['r']) > .02 or not x['lo'] <= x['p'] <= x['hi']: return '가격이 서로 맞지 않음'
    if x.get('k') not in ('a', 't', 'n') or not text(x.get('t'), 1, 16) or not text(x.get('why'), 8, 160): return '이유'
    s = x.get('src')
    if not isinstance(s, list) or len(s) > 3 or not all(isinstance(z, list) and len(z) == 2 and text(z[0], 1, 25) and isinstance(z[1], str) and re.match(r'https://[\w.-]+\.[a-z]{2,}/\S+$', z[1]) for z in s): return '출처 형식'
    if x['k'] != 'n' and not s: return '이유에 출처 없음'
    r = x.get('rl')
    if r is not None and not (isinstance(r, list) and len(r) == 3 and text(r[0], 1, 30) and isn(r[2]) and isinstance(r[1], list) and 0 < len(r[1]) <= 12 and all(isinstance(z, list) and len(z) == 2 and CODE.match(str(z[0])) and text(z[1], 1, 30) for z in r[1])): return '관련종목'
    if r is None and not text(x.get('s'), 1, 20): return '섹터 이름'
    if not (isinstance(x.get('sp'), list) and 0 < len(x['sp']) <= 60 and all(isn(v) for v in x['sp'])): return '추이'
    return None


def online(x):
    keep = []
    for n, u in x['src']:
        t, e = fetch(u)
        if t is None: print(f"  {x['n']} | {n} 안 열림({e})"); continue
        z = re.search(r'data-date-time="(20\d\d)-(\d\d)-(\d\d)', t)   # 네이버 뉴스 입력 시각
        g = z.groups() if z else when(u, t)
        try: a = (NOW.date() - datetime(*map(int, g)).date()).days if g else None
        except ValueError: a = None
        if a is not None and a > OLD: print(f"  {x['n']} | {n} {a}일 전 기사라 뺌"); continue
        keep.append([n, u])
    x['src'] = keep
    if x['k'] != 'n' and not keep:
        print(f"  {x['n']} | 확인되는 기사가 없어 '이유 못 찾음'으로 바꿈")
        x.update(k='n', t='재료 없음', why='오른 이유를 확인할 수 있는 기사나 공시를 찾지 못했다.')


def main():
    A = [a for a in sys.argv[1:] if not a.startswith('--')]; src, out = A[:2]
    D = json.load(open(src, encoding='utf-8'))['days'][0]; B = json.load(open(re.sub(r'\.json$', '-bars.json', src), encoding='utf-8'))
    if D.get('day') != NOW.strftime('%Y-%m-%d'): die(f"오늘 자료가 아님({D.get('day')})")
    if not re.fullmatch(r'\d\d:\d\d', str(D.get('at'))) or D['at'] < '15:35' or not isn(D.get('min')): die('수집 시각')
    if not (isinstance(D.get('ix'), list) and len(D['ix']) == 2 and all(len(z) == 3 and text(z[0], 1, 10) and isn(z[1]) and isn(z[2]) for z in D['ix'])): die('지수')
    if not (isinstance(D.get('sum'), list) and 1 <= len(D['sum']) <= 3 and all(text(z, 8, 160) for z in D['sum'])): die('요약')
    L = D.get('list')
    if not isinstance(L, list) or not 20 <= len(L) <= 50 or len({x.get('c') for x in L}) != len(L): die('종목 수가 20~50개가 아니거나 겹침')
    for x in L:
        r = shape(x)
        if r: die(f"{x.get('n')} [{r}]")
        if not bars_ok(B.get(x['c'], [0, 0])[1]): die(f"{x['n']} [일봉]")
    if [x['r'] for x in L] != sorted((x['r'] for x in L), reverse=True): die('등락률 순서')
    if '--draft' not in sys.argv:
        with cf.ThreadPoolExecutor(8) as p: list(p.map(online, L))
    F = ('c', 'n', 'm', 'p', 'd', 'r', 'hi', 'lo', 'o', 'v', 'cap', 'k', 't', 'why', 'src', 's', 'rl', 'sp')
    D = {k: D[k] for k in ('day', 'at', 'min', 'ix', 'sum')} | {'list': [{k: x[k] for k in F if k in x} for x in L]}
    days, old = [], {}
    if len(A) >= 4:
        try: days = json.load(open(A[2], encoding='utf-8'))['days']; old = json.load(open(A[3], encoding='utf-8'))
        except Exception as e: print('이전 자료를 읽지 못함', str(e)[:60])
    days = ([D] + [d for d in days if d['day'] != D['day']])[:KEEP]
    bars = {c: old[c] for d in days[1:] for x in d['list'] for c in [x['c']] if c in old}   # 지난 날은 급등 종목 일봉만 남긴다
    bars.update({c: [z[0], z[1]] for c, z in B.items() if CODE.match(c) and text(z[0], 1, 30) and bars_ok(z[1])})
    why = {}
    if len(A) >= 5 and os.path.exists(A[4]): why = json.load(open(A[4], encoding='utf-8'))   # 읽지 못하면 멈춘다: 쌓아 둔 이유를 지우지 않으려고
    for d in reversed(days):
        for x in d['list']: why.setdefault(x['c'], {})[d['day'].replace('-', '')] = [x['r'], x['v'], int(x['r'] >= 29 and x['p'] >= x['hi']), '' if x['k'] == 'n' else x['why']]
    os.makedirs(out, exist_ok=True)
    for n, v in (('close.json', {'v': 1, 'days': days}), ('close_d.json', bars), ('why.json', why)):
        json.dump(v, open(os.path.join(out, n), 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    print(f"{D['day']} {len(L)}종목 통과, 이유 못 찾음 {sum(x['k'] == 'n' for x in L)}개, 보관 {len(days)}일")


main()
