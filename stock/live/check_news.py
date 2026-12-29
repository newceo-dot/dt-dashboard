"""뉴스 초안 검사기. 사용: python3 stock/live/check_news.py 초안.json 결과.json [--draft]
틀린 뉴스는 빼고, 남은 뉴스가 5건보다 적으면 결과를 만들지 않고 1로 끝난다(사이트는 이전 뉴스를 유지).
--draft: 인터넷 확인 없이 형식과 종목만 본다."""
import sys, os, re, json, time, html, urllib.request, urllib.parse, concurrent.futures as cf
from datetime import datetime, timedelta, timezone

KST = timezone(timedelta(hours=9)); NOW = datetime.now(KST); MAXD = 4; MIN = 5; TOP = 12
HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BAD = re.compile(r'매수\s*추천|강력\s*추천|유망|사야\s*(한다|할)|무조건|<|>')


def names():
    m = {}
    for x in json.load(open(os.path.join(HERE, 'charts/u/index.json'), encoding='utf-8')): m[x[0]] = x[1]
    for x in json.load(open(os.path.join(HERE, 'data.json'), encoding='utf-8'))['items']: m[x['c']] = x['n']
    return m


def text(v, lo, hi): return isinstance(v, str) and lo <= len(v.strip()) <= hi and not BAD.search(v)


def shape(x, U):
    """형식이 틀리면 이유, 맞으면 None. 틀린 종목은 종목만 뺀다."""
    if not isinstance(x, dict): return '형식'
    if not text(x.get('t'), 1, 10): return '분류'
    if not re.fullmatch(r'\d{1,2}/\d{1,2}', str(x.get('d'))): return '날짜 형식'
    if not text(x.get('h'), 8, 70): return '제목'
    b = x.get('b')
    if not isinstance(b, list) or not 2 <= len(b) <= 3 or not all(text(z, 8, 130) for z in b): return '요약'
    s = x.get('src')
    if not isinstance(s, list) or not 1 <= len(s) <= 3 or not all(isinstance(z, list) and len(z) == 2 and text(z[0], 1, 25) and isinstance(z[1], str) and re.match(r'https://[\w.-]+\.[a-z]{2,}/\S+$', z[1]) for z in s): return '출처'
    out = []
    for r in x.get('rel') if isinstance(x.get('rel'), list) else []:
        if not (isinstance(r, list) and len(r) == 4 and all(isinstance(z, str) for z in r)): print('   종목 형식 오류', r); continue
        c, n, d, w = r
        if U.get(c) != n: print(f'   종목 뺌: {c} {n} (목록에는 {U.get(c)})'); continue
        if d not in '+-0' or len(d) != 1 or not text(w, 5, 70): print(f'   종목 뺌: {n} 방향이나 이유 없음'); continue
        if c not in [z[0] for z in out]: out.append([c, n, d, w.strip()])
    if not out: return '맞는 관련 종목 없음'
    x['rel'] = out[:4]
    return None


def when(url, t):
    """기사 날짜: 머리말 정보 → 주소 → 본문 순서"""
    for p in (r'(?:article:published_time|datePublished|og:regDate|date_published|pubdate)["\']?[^>]{0,40}?(20\d\d)[-./]?(\d\d)[-./]?(\d\d)',
              r'content=["\'](20\d\d)[-./](\d\d)[-./](\d\d)[^>]{0,40}(?:published_time|pubdate)'):
        m = re.search(p, t, re.I)
        if m: return m.groups()
    m = re.search(r'(20\d\d)[-/]?(0[1-9]|1[0-2])[-/]?(0[1-9]|[12]\d|3[01])', url)
    if m: return m.groups()
    m = re.search(r'(20\d\d)[-./]\s?(0?[1-9]|1[0-2])[-./]\s?(0?[1-9]|[12]\d|3[01])', re.sub(r'(?is)<(script|style).*?</\1>', ' ', t))
    return m.groups() if m else None


def fetch(url):
    for i in range(2):
        try:
            q = urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/143 Safari/537.36', 'Accept-Language': 'ko,en;q=0.8'})
            with urllib.request.urlopen(q, timeout=12) as r:
                if urllib.parse.urlparse(r.url).path in ('', '/'): return None, '첫 화면으로 넘어감'
                b = r.read(3_000_000)
            m = re.search(rb'charset=["\']?([\w-]+)', b[:4000])
            return b.decode(m.group(1).decode() if m else 'utf-8', 'replace'), ''
        except LookupError: return b.decode('utf-8', 'replace'), ''
        except Exception as e: err = str(e)[:60]; time.sleep(1)
    return None, err


def online(x):
    keep, fresh, note = [], False, []
    for n, u in x['src']:
        t, e = fetch(u)
        if t is None: note.append(f'{n} 안 열림({e})'); continue
        keep.append([n, u]); g = when(u, t)
        try: a = (NOW.date() - datetime(*map(int, g)).date()).days if g else None
        except ValueError: a = None
        note.append(f'{n} {"날짜 모름" if a is None else str(a) + "일 전"}')
        if a is not None and -1 <= a <= MAXD: fresh = True
    x['src'] = keep
    return (None if fresh else '최근 기사로 확인되지 않음' if keep else '열리는 기사 없음'), ', '.join(note)


def main():
    src, dst = sys.argv[1:3]; U = names(); j = json.load(open(src, encoding='utf-8'))
    L = j['list'] if isinstance(j, dict) else j; ok, seen = [], set()
    for x in L[:20]:
        r = shape(x, U); h = x.get('h') if isinstance(x, dict) else '?'
        if r is None and h in seen: r = '같은 제목'
        seen.add(h); print(('빼기 [' + r + '] ' if r else '형식 통과 ') + str(h))
        if not r: ok.append({k: x[k] for k in ('t', 'd', 'h', 'b', 'rel', 'src')})
    if '--draft' not in sys.argv:
        with cf.ThreadPoolExecutor(8) as p: R = list(p.map(online, ok))
        for x, (r, n) in zip(ok, R): print(('빼기 [' + r + '] ' if r else '기사 확인 ') + x['h'] + ' | ' + n)
        ok = [x for x, (r, _) in zip(ok, R) if not r]
    print(f'남은 뉴스 {len(ok)}건')
    if len(ok) < MIN: print(f'{MIN}건보다 적어 이전 뉴스를 그대로 둔다'); sys.exit(1)
    w = '월화수목금토일'[NOW.weekday()]
    json.dump({'at': f'{NOW.month}/{NOW.day}({w}) {NOW:%H:%M}', 'ts': int(NOW.timestamp()), 'list': ok[:TOP]}, open(dst, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)


if __name__ == '__main__': main()
