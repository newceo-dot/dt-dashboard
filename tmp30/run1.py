import json,subprocess,urllib.request as U,concurrent.futures as F
s=open('stock/live/build_close.py',encoding='utf-8').read()
a="now = T.datetime.now(T.timezone(T.timedelta(hours=9)))";assert a in s
s=s.replace(a,"now = T.datetime(2026,12,30,16,12,tzinfo=T.timezone(T.timedelta(hours=9)))")
open('/tmp/b.py','w').write(s)
r=subprocess.run(['python3','/tmp/b.py','out/close50.json'],capture_output=True,text=True);open('out/log.txt','w').write(r.stdout+r.stderr)
D=json.load(open('out/close50.json'))['days'][0]['list']
def g(u):
    try:return json.loads(U.urlopen(U.Request(u,headers={'User-Agent':'Mozilla/5.0'}),timeout=20).read())
    except Exception as e:return {'err':str(e)}
def one(x):
    c=x['c'];return c,{'n':x['n'],'news':g(f'https://m.stock.naver.com/api/news/stock/{c}?pageSize=40&page=1'),'dis':g(f'https://m.stock.naver.com/api/stock/{c}/disclosure?pageSize=10&page=1')}
json.dump(dict(F.ThreadPoolExecutor(6).map(one,D)),open('out/news.json','w'),ensure_ascii=False)
