"""상한가·거래상위 날의 기사 제목 모으기. 사용: python3 stock/live/build_hit_news.py hits.json 이전.json 새.json [최대쪽=15] [며칠=7]
결과: {종목코드:{날짜:[제목, 매체, 주소, 종류]}}. 네이버 증권 종목 뉴스에서 고르고, 맞는 기사가 없으면 비워 둔다.
이미 찾은 날은 다시 찾지 않고, 못 찾은 날은 최근 며칠만 다시 본다."""
import sys, os, re, json, html, time, urllib.request, concurrent.futures as cf
from datetime import datetime, timedelta, timezone

src, prev, out = sys.argv[1:4]; PAGES = int(sys.argv[4]) if len(sys.argv) > 4 else 15; DAYS = int(sys.argv[5]) if len(sys.argv) > 5 else 7
HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
KST = timezone(timedelta(hours=9)); since = int((datetime.now(KST) - timedelta(days=DAYS)).strftime('%Y%m%d'))
H = json.load(open(src, encoding='utf-8')); P = json.load(open(prev, encoding='utf-8')) if os.path.exists(prev) else {}
N = {x[0]: x[1] for x in json.load(open(os.path.join(HERE, 'charts/u/index.json'), encoding='utf-8'))}
N.update({x['c']: x['n'] for x in json.load(open(os.path.join(HERE, 'data.json'), encoding='utf-8'))['items']})
UP = re.compile(r'특징주|상한가|급등|강세|신고가|껑충|불기둥|폭등|치솟|쑥|뛰|↑|오름세|상승|훨훨|들썩')
DN = re.compile(r'급락|하락|약세|하한가|폭락|↓|내림세')
GRP = re.compile(r'주[들도는가]?[ ,·…\'’”"]|주$|株|그룹주|관련주')
LIST = re.compile(r'마감|시황|코스피|코스닥|증시|마켓뷰|종목 ?체크|거래상위|인기 검색|종목 ?20|주요 ?종목|외 \d+|오늘의|데이터랩|삼전|리포트 조회|VI |신용등급|임원 인사|부고|\[인사')
bad = []


def get(c, p):
    for k in range(3):
        try:
            q = urllib.request.Request(f'https://m.stock.naver.com/api/news/stock/{c}?pageSize=20&page={p}', headers={'User-Agent': 'Mozilla/5.0'})
            return [i for g in json.loads(urllib.request.urlopen(q, timeout=15).read()) for i in g['items']]
        except Exception as e: err = e; time.sleep(1 + k)
    raise err


def pick(name, L, eve):
    """종류: 1 이 종목이 올랐다는 기사, 2 같은 업종이 올랐다는 기사, 3 그날(또는 전날 장 마감 뒤) 나온 이 회사 기사"""
    best = None; key = name.replace(' ', '').lower()
    for i, old in [(x, 0) for x in L] + [(x, 1) for x in eve]:
        t = re.sub(r'<[^>]+>', '', html.unescape(html.unescape(i['title']))).replace('<', '').replace('>', '').strip()
        me, up = key in t.replace(' ', '').lower(), bool(UP.search(t))
        if DN.search(t) or LIST.search(t): continue
        if me and up and not old: k, s = 1, 60
        elif not me and up and GRP.search(t) and not old: k, s = 2, 40
        elif me: k, s = 3, 20 - 5 * old
        else: continue
        s += 3 * bool(re.search('특징주|핫종목|핫스탁', t)) + 2 * bool(re.search('상한가|급등|폭등', t)) + bool(re.search('…|에 |로 |소식|기대', t))
        if best is None or s > best[0]: best = (s, t[:90], i['officeName'], f"https://n.news.naver.com/mnews/article/{i['officeId']}/{i['articleId']}", k)
    return list(best[1:]) if best else None


def before(d):
    """전 거래일 15:30 뒤에 나온 기사의 날짜들(월요일이면 금요일부터)"""
    a = datetime.strptime(d, '%Y%m%d'); return [(a - timedelta(days=n)).strftime('%Y%m%d') for n in range(1, 4 if a.weekday() == 0 else 2)]


def one(c):
    old = P.get(c, {}); want = {str(z[0]) for z in H['d'][c] if z[0] >= since and str(z[0]) not in old}
    if not want or c not in N: return c, old
    G, lo = {}, min(want)
    try:
        for p in range(1, PAGES + 1):
            L = get(c, p)
            for i in L: G.setdefault(i['datetime'][:8], []).append(i)
            if len(L) < 20 or L[-1]['datetime'][:8] < before(lo)[-1]: break
    except Exception as e: bad.append(f'{c} {str(e)[:30]}')
    new = {d: r for d in want for r in [pick(N[c], G.get(d, []), [i for k, q in enumerate(before(d)) for i in G.get(q, []) if k < len(before(d)) - 1 or i['datetime'][8:] >= '1530'])] if r}
    return c, {**old, **new}


with cf.ThreadPoolExecutor(6) as ex: R = {c: v for c, v in ex.map(one, list(H['d'])) if v}
keep = {c: {str(z[0]) for z in v} for c, v in H['d'].items()}
R = {c: {d: x for d, x in v.items() if d in keep[c]} for c, v in R.items()}; R = {c: v for c, v in R.items() if v}
json.dump(R, open(out, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
print('기사 붙은 날', sum(map(len, R.values())), '/', sum(map(len, H['d'].values())), '실패', len(bad), bad[:3])
