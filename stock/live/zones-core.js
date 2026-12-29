// 두 대시보드(stock, v15)와 build_bars.js 가 같이 쓰는 일봉 매물대 계산
(function(R){
/* 일봉 주요 매물대: 최근 180개 일봉에서 크게 꺾인 자리의 꼬리~몸통을 묶고, 꼬리가 여러 번 겹치고 거래가 몰린 곳만 위·아래 2곳까지. 끝난 봉만 쓴다. B=[시각,시,고,저,종,량] */
const kz4Calc=(B,keep=2)=>{B=B.slice(-180);if(!B.some(b=>b[5]>0))B=B.map(b=>[...b.slice(0,5),1]);const m=B.length;if(m<60)return null;const px=B[m-1][4],q=B.slice(-100);let ar=0;q.forEach(b=>ar+=b[2]-b[3]);ar/=q.length;if(!(ar>0))return null;const P=[];
 for(let i=3;i<m-3;i++)for(const s of [1,-1]){const A=j=>s>0?B[j][2]:B[j][3],O=j=>s>0?B[j][3]:B[j][2],e=A(i);let ok=true;for(let j=i-3;j<=i+3;j++)if((A(j)-e)*s>0){ok=false;break;}if(!ok)continue;
  const mv=d=>{let x=0;for(let j=i+d,k=0;j>=0&&j<m&&k<24;j+=d,k++){if((A(j)-e)*s>0)break;x=Math.max(x,(e-O(j))*s);}return x/ar;},r=Math.min(mv(-1),mv(1));if(r<1.5)continue;
  const bd=s>0?Math.max(B[i][1],B[i][4]):Math.min(B[i][1],B[i][4]),w=Math.max(ar*.25,Math.min(ar*.6,Math.abs(e-bd)));P.push([Math.min(1,r/4)*(.5+.5*i/m),s>0?e-w:e,s>0?e:e+w,s>0?1:2]);}
 const G=[];P.sort((a,b)=>b[0]-a[0]).forEach(([r,a,b,k])=>{const g=G.find(g=>Math.max(g.hi,b)-Math.min(g.lo,a)<=ar&&a<=g.hi+ar*.15&&b>=g.lo-ar*.15);if(g){g.lo=Math.min(g.lo,a);g.hi=Math.max(g.hi,b);g.n++;g.r+=r;g.k|=k;}else G.push({lo:a,hi:b,n:1,r,k});});
 let hh=-Infinity,lo=Infinity;B.forEach(b=>{hh=Math.max(hh,b[2]);lo=Math.min(lo,b[3]);});const st=ar/4,nb=Math.floor((hh-lo)/st)+2,V0=Array(nb).fill(0),bi=v=>Math.floor((v-lo)/st);
 B.forEach(b=>{const i=bi(b[3]),j=bi(b[2]),v=(b[5]||0)/(j-i+1);for(let k=i;k<=j;k++)V0[k]+=v;});const V=V0.map((v,i)=>V0[Math.max(0,i-1)]+2*v+V0[Math.min(nb-1,i+1)]),top=Math.max(...V)||1,out=[];
 G.forEach(g=>{const a=g.lo,b=g.hi;let x=0,w=0;for(let k=bi(a);k<=bi(b);k++)x=Math.max(x,V[k]||0);x/=top;B.forEach(z=>{const u=Math.max(z[1],z[4]),d=Math.min(z[1],z[4]);if((d>=b&&z[3]<=b-(b-a)*.3)||(u<=a&&z[2]>=a+(b-a)*.3))w++;});
  if(x<.5||!(g.n>=2||g.k===3||w>=3)||Math.abs((a+b)/2-px)>12*ar)return;out.push({lo:a,hi:b,n:g.n,w,turn:g.k===3,s:g.r/(g.r+.8)+.7*x+(g.k===3?.25:0)+.3*w/(w+3)});});
 const R={sup:[],res:[],atr:ar};out.sort((a,b)=>b.s-a.s).forEach(z=>{const L=R[(z.lo+z.hi)/2<px?'sup':'res'];if(L.length<keep&&[...R.sup,...R.res].every(g=>z.lo>=g.hi+ar||z.hi<=g.lo-ar))L.push(z);});R.L=[...R.sup,...R.res];return R;};
/* 일봉 [유닉스초,시,고,저,종,량] → 끝난 일봉만. mk: KR 15:40, US 16:10(각 나라 시각) 뒤에 그날 봉을 쓰고, 그 밖은 시작 24시간 뒤부터 */
const F={},loc=(t,tz)=>{const f=F[tz]||(F[tz]=new Intl.DateTimeFormat('en-CA',{timeZone:tz,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'})),p={};f.formatToParts(new Date(t*1000)).forEach(x=>p[x.type]=x.value);return [+(p.year+p.month+p.day),+p.hour*60+ +p.minute];};
const kz4Days=(D,mk,now=Date.now()/1000)=>{const S=mk==='KR'?['Asia/Seoul',940]:mk==='US'?['America/New_York',970]:null,n=S&&loc(now,S[0]);
 return D.filter(b=>{if(!(b[1]>0&&b[2]>0&&b[3]>0&&b[4]>0))return false;if(!S)return b[0]+86400<=now;const d=loc(b[0],S[0])[0];return d<n[0]||(d===n[0]&&n[1]>=S[1]);}).map(b=>[b[0],b[1],b[2],b[3],b[4],b[5]||0]);};
/* 저장용으로 줄인 모양: {d:1(일봉), t:마지막 봉 시작(초), a:평균 봉 크기, L:[[아래,위,꼬리 횟수,지지·저항 전환]]} */
const kz4Pack=B=>{const R=kz4Calc(B);if(!R)return null;const r=v=>+v.toPrecision(7);return {d:1,t:B[B.length-1][0],a:r(R.atr),L:R.L.map(z=>[r(z.lo),r(z.hi),z.w,z.turn?1:0])};};
const O={kz4Calc,kz4Days,kz4Pack};if(typeof module!=='undefined'&&module.exports)module.exports=O;else Object.assign(R,O);
})(typeof window!=='undefined'?window:globalThis);
