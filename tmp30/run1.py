import json,re,html,sys,urllib.request as U,concurrent.futures as F
sys.path.insert(0,'stock/live')
raw='https://raw.githubusercontent.com/newceo-dot/dt-dashboard/'
g=lambda u:json.loads(U.urlopen(U.Request(u,headers={'User-Agent':'Mozilla/5.0'}),timeout=30).read())
N=g(raw+'claude/close-1230-data/news.json') if 0 else json.load(open('tmp30/news.json'))
L=json.load(open('tmp30/close50.json'))['days'][0]['list'];T=L[20:50]
old=g(raw+'stock-close/close.json')['days'][0]['list']
urls={}
for x in old:
    for n,u in x['src']:urls[u]=n
for x in L[:50]:
    for q in (N[x['c']]['news'] if isinstance(N[x['c']]['news'],list) else []):
        for a in q['items']:
            if '20261229'<=a['datetime'][:8]<='20261231':urls[f"https://n.news.naver.com/mnews/article/{a['officeId']}/{a['articleId']}"]=a['officeName']+' '+a['title']+' '+a['datetime']
def f(u):
    try:
        t=U.urlopen(U.Request(u,headers={'User-Agent':'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/143 Safari/537.36'}),timeout=20).read().decode('utf-8','replace')
        m=re.search(r'(?is)<article id="dic_area".*?</article>',t);t=m.group(0) if m else t
        t=re.sub(r'(?is)<(script|style).*?</\1>',' ',t);return u,re.sub(r'\s+',' ',html.unescape(re.sub(r'<[^>]+>',' ',t)))
    except Exception as e:return u,'ERR '+str(e)
B=dict(F.ThreadPoolExecutor(8).map(f,urls))
O={}
for x in T:
    O[x['c']]=[[urls[u],u,[t[max(0,m.start()-170):m.start()+230] for m in list(re.finditer(re.escape(x['n']),t))[:3]]] for u,t in B.items() if x['n'] in t]
json.dump({'hits':O,'err':[u for u,t in B.items() if t.startswith('ERR')],'n':len(B)},open('out/hits.json','w'),ensure_ascii=False)
