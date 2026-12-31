import json,re,subprocess as S,sys,time,ast,urllib.request as U
sys.path.insert(0,'stock/live');from check_news import fetch
log=open('out/log.txt','w');say=lambda *a:print(*a,file=log,flush=True)
raw='https://raw.githubusercontent.com/newceo-dot/dt-dashboard/stock-close/'
for f in('close','close_d','why'):open(f'/tmp/{f}.json','wb').write(U.urlopen(raw+f+'.json',timeout=30).read())
OLD=json.load(open('/tmp/close.json'));D0=OLD['days'][0];assert D0['day']=='2026-12-30'
R=json.load(open('tmp30/reasons.json'));N=json.load(open('tmp30/close50.json'));d=N['days'][0]
have={x['c'] for x in D0['list']};assert have=={x['c'] for x in d['list'][:20]}
d['list']=[x for x in d['list'] if x['c'] not in have][:30]
json.dump(N,open('/tmp/new.json','w'))
o=S.run(['python3','stock/live/close_related.py','/tmp/new.json'],capture_output=True,text=True);say(o.stderr[-500:])
C={}
for l in o.stdout.splitlines():
    m=re.match(r'(\w{6}) .*→ 후보 (\[.*\])$',l)
    if m:C[m[1]]=ast.literal_eval(m[2])
I={}
for c,(k,t,why,src,kw,sec) in R.items():
    th=next((n for q in kw for n,nm in C.get(c,[]) if q in nm),None);say(c,t,'->',th,[nm for _,nm in C.get(c,[])])
    I[c]=dict(k=k,t=t,why=why,src=src,theme=th if th is not None else sec)
json.dump({'sum':D0['sum'],'list':I},open('/tmp/why_in.json','w'),ensure_ascii=False)
o=S.run(['python3','stock/live/close_related.py','/tmp/new.json','/tmp/why_in.json'],capture_output=True,text=True);say('related',o.returncode,o.stdout[-300:],o.stderr[-500:])
N=json.load(open('/tmp/new.json'))['days'][0]['list'];B=json.load(open('/tmp/new-bars.json'));OB=json.load(open('/tmp/close_d.json'))
F={**D0,'list':sorted(D0['list']+N,key=lambda x:-x['r'])}
B={**{c:OB[c] for x in D0['list'] for c in [x['c']]+[z[0] for z in (x.get('rl') or [0,[]])[1]] if c in OB},**B}
json.dump({'v':1,'days':[F]},open('/tmp/draft.json','w'),ensure_ascii=False);json.dump(B,open('/tmp/draft-bars.json','w'),ensure_ascii=False)
s=open('stock/live/check_news.py',encoding='utf-8').read();a='NOW = datetime.now(KST)';assert a in s
open('stock/live/check_news.py','w',encoding='utf-8').write(s.replace(a,'NOW = datetime(2026,12,30,16,12,tzinfo=KST)'))
o=S.run(['python3','stock/live/check_close.py','/tmp/draft.json','out/pub','/tmp/close.json','/tmp/close_d.json','/tmp/why.json','--draft'],capture_output=True,text=True);say('check',o.returncode,o.stdout,o.stderr[-800:])
for u in sorted({u for v in R.values() for _,u in v[3]}):
    for i in range(3):
        t,e=fetch(u)
        if t:break
        time.sleep(6)
    say('link',u,'OK' if t else e);time.sleep(1.5)
