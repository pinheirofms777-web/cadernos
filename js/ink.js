// Writing by hand on a page, with the Pencil on an iPad: pen, highlighter, eraser, lasso, zoom and a window to write large in.
// The engine is Eco's (its versions 61 to 80), brought here with its comments; what is this app's own is at the end.
// Strokes lie in units of the page: 1000 across, 1545 down. Each is one short text (inkEnc), so both apps read the same ink.
import { $, make, ui } from "./util.js";

const HLS=['#5B8CFF','#3FC7A6','#F2A34B','#F06A8A','#B07CF2'];
const ICM='<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 4l6 6-9 9H5v-6z"/></svg>',ICU='<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 14L4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/></svg>';
const IW=1000,IH=1545;let ILS=66.7,ILO=42.9;                              /* a folha do caderno; ILS = distância entre as linhas dela */
export const INKDEV=(()=>{try{if(localStorage.getItem('cad.inkon')==='1')return true}catch(e){}const u=navigator.userAgent;return/iPad/.test(u)||(/Macintosh/.test(u)&&navigator.maxTouchPoints>1)})();
const IPC=['','#5B8CFF','#E5484D','#2F9E62','#E8900C','#8E6CEF'],IPN=['Tinta','Azul','Vermelho','Verde','Laranja','Roxo'],IHW=[16,24,34];
const IPY={f:{n:'Tinteiro',w:[1.5,2.5,3.9]},b:{n:'Esferográfica',w:[1.3,2.1,3.2]},r:{n:'Pincel',w:[2.2,3.6,5.6]}};
const IPRE=['#000000','#3A3F47','#7A808A','#B9BEC6','#FFFFFF','#1E2A5A','#2457D6','#5B8CFF','#18A0C8','#2F9E62','#7BC043','#C9D53A','#F5C518','#E8900C','#E5603B','#E5484D','#C2185B','#F06A8A','#8E6CEF','#5B3CC4','#8D5B3A','#C79A6B','#0B6E4F','#9AA9FF'];

function ifav(k,d){try{const v=JSON.parse(localStorage.getItem(k));if(Array.isArray(v)&&v.length===5)return v}catch(e){}return d}
const IK={t:'p',c:0,s:1,y:'f',hc:'#5B8CFF',hs:1,f:0,pop:'',undo:[],redo:[],id:'',pages:null,bg:'l',pc:'',fi:0,hfi:0,fav:ifav('cad.inkfav',[0,'#2457D6','#E5484D','#2F9E62','#8E6CEF']),hfav:ifav('cad.inkhfav',['#5B8CFF','#3FC7A6','#F2A34B','#F06A8A','#B07CF2'])};IK.c=IK.fav[0];IK.hc=IK.hfav[0];
function hexL(h){if(!/^#[0-9a-f]{6}$/i.test(h||''))return null;const v=[1,3,5].map(i=>parseInt(h.slice(i,i+2),16)/255).map(c=>c<=.03928?c/12.92:Math.pow((c+.055)/1.055,2.4));return .2126*v[0]+.7152*v[1]+.0722*v[2]}
function hsv2hex(h,s2,v){const f=n=>{const k=(n+h/60)%6;return v-v*s2*Math.max(0,Math.min(k,4-k,1))};return'#'+[f(5),f(3),f(1)].map(x=>Math.round(x*255).toString(16).padStart(2,'0')).join('')}
function hex2hsv(h){if(!/^#[0-9a-f]{6}$/i.test(h||''))return[220,.6,.8];const [r,g,b]=[1,3,5].map(i=>parseInt(h.slice(i,i+2),16)/255),mx=Math.max(r,g,b),mn=Math.min(r,g,b),d=mx-mn;let hh=0;if(d){hh=mx===r?((g-b)/d)%6:mx===g?(b-r)/d+2:(r-g)/d+4;hh*=60;if(hh<0)hh+=360}return[hh,mx?d/mx:0,mx]}let IKD=null;


/* formato novo: "P;cor;esp;tipo:x,y,p dx,dy,p ..." (décimos de unidade, pressão 0-99); antigo (v61): "p01:x,y,p ..." (unidades, pressão 0-9) */
export function inkDec(s){if(s&&s[0]==='T')return txDec(s);let m=/^([PH]);([^;]*);(\d);([a-z]?):(.*)$/.exec(s||''),k,q=10,pm=99;
  if(m)k={t:m[1].toLowerCase(),c:/^#[0-9a-f]{6}$/i.test(m[2])?m[2]:+m[2]||0,s:+m[3],y:m[4]||'f',r:m[5]};
  else{m=/^([ph])(\d)(\d):(.*)$/.exec(s||'');if(!m)return null;k={t:m[1],c:+m[2],s:+m[3],y:'f',r:m[4]};q=1;pm=9}
  const pts=[];let x=0,y=0;k.r.split(' ').forEach(z=>{const a=z.split(',');if(a.length<3){if(/^W\d+$/.test(z))k.w=+z.slice(1)/100;else if(/^N[0-7]$/.test(z))k.n=+z.slice(1);return}if(pts.length){x+=+a[0];y+=+a[1]}else{x=+a[0];y=+a[1]}pts.push([x/q,y/q,Math.max(0,Math.min(1,+a[2]/pm))])});delete k.r;k.pts=pts;return pts.length?k:null}
const encOf=k=>{if(k.t==='t')return txEnc(k);const g=k.c+'|'+k.s+'|'+(k.y||'')+'|'+(k.w||'')+'|'+(k.n||'');if(k._ep!==k.pts||k._eg!==g){k._e=inkEnc(k);k._ep=k.pts;k._eg=g}return k._e};
function inkEnc(k){let px=0,py=0;return k.t.toUpperCase()+';'+k.c+';'+k.s+';'+(k.t==='p'?k.y||'f':'')+':'+(k.w?'W'+Math.round(k.w*100)+' ':'')+(k.n?'N'+k.n+' ':'')+k.pts.map((p,i)=>{const x=Math.round(p[0]*10),y=Math.round(p[1]*10),o=i?(x-px)+','+(y-py):x+','+y;px=x;py=y;return o+','+Math.round(p[2]*99)}).join(' ')}



function inkCol(c){return typeof c==='string'?c:c?IPC[c]:'#1d2440'}
const iswc=c=>c===0||c==='0'?inkCol(0):c;

const IKI={p:'<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M16.5 3.5l4 4L8 20H4v-4z"/><path d="M14 6l4 4"/></svg>',
 e:'<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M7 20h13"/><path d="M4.5 14.5l9-9a2 2 0 0 1 2.8 0l2.2 2.2a2 2 0 0 1 0 2.8L11 18H7.5z"/><path d="M9 10l5 5"/></svg>',
 r:'<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 14l5-5-5-5"/><path d="M20 9H10a6 6 0 0 0 0 12h3"/></svg>',
 l:'<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="3 3"><path d="M12 4c5 0 9 2.5 9 6s-4 6-9 6c-1.5 0-3-.2-4.2-.6"/><path d="M7.8 15.4C5 14.3 3 12.3 3 10c0-3.5 4-6 9-6"/><path d="M8 15.5c-1 1.5-1.5 3-1 4.5" stroke-dasharray="0"/></svg>'};
function inkTb(){const h=IK.t==='h',fv=h?IK.hfav:IK.fav,fi=h?IK.hfi:IK.fi,cur=h?IK.hc:IK.c,sz=h?IK.hs:IK.s,on=x=>x?' on':'';
  return'<button data-ik="t" data-v="p" class="'+on(IK.t==='p')+'" aria-label="Caneta ('+IPY[IK.y].n+')">'+IKI.p+'</button><button data-ik="t" data-v="h" class="'+on(h)+'" aria-label="Marca-texto">'+ICM+'</button><button data-ik="t" data-v="e" class="'+on(IK.t==='e')+'" aria-label="Borracha">'+IKI.e+'</button><button data-ik="t" data-v="l" class="'+on(IK.t==='l')+'" aria-label="Laço">'+IKI.l+'</button><span class="sp"></span>'+
  (IK.t==='e'?'<button data-ik="em" data-v="k" class="'+on(IK.em==='k')+'">Traço inteiro</button><button data-ik="em" data-v="p" class="'+on(IK.em==='p')+'">Parcial</button>'+(IK.em==='p'?'<span class="sp"></span>'+[0,1,2].map(i=>'<button class="sz'+on(IK.es===i)+'" data-ik="es" data-v="'+i+'" aria-label="Borracha '+IERN[i]+'"><i style="width:'+[7,11,17][i]+'px;height:'+[7,11,17][i]+'px;border-radius:50%;background:none;border:1.5px solid currentColor"></i></button>').join(''):''):IK.t==='l'?'<span style="font-size:13px;color:var(--mut);padding:0 6px">Circule para selecionar</span>':(h?'<button data-ik="ha" class="'+on(IK.ha)+'" aria-pressed="'+!!IK.ha+'" aria-label="Traço reto, alinhado à linha escrita">Reto</button><span class="sp"></span>':'')+fv.map((c,i)=>'<button class="sw'+on(fi===i&&String(cur)===String(c))+'" data-ik="c" data-v="'+i+'" aria-label="Cor '+(i+1)+'"><i style="background:'+iswc(c)+(h?';opacity:.75':'')+'"></i></button>').join('')+'<button class="sw spec'+on(IK.pop==='c')+'" data-ik="pc" aria-label="Escolher cor"><i></i></button><span class="sp"></span>'+[0,1,2].map(i=>'<button class="sz'+on(sz===i)+'" data-ik="s" data-v="'+i+'" aria-label="Espessura '+(i+1)+(h?'':' ('+inkMM(IK.wfav[i])+')')+'"><i style="width:14px;height:'+(h?[5,8,11][i]:inkWIc(IK.wfav[i]))+'px"></i></button>').join(''))+
  '<span class="gr"></span><button data-ik="u" aria-label="Desfazer"'+(IK.undo.length?'':' disabled')+'>'+ICU+'</button><button data-ik="r" aria-label="Refazer"'+(IK.redo.length?'':' disabled')+'>'+IKI.r+'</button><button data-ik="bg" class="'+on(IK.pop==='g')+'" aria-label="Zoom e dedo">Zoom</button><button data-ik="z" class="'+on(IK.zw)+'" aria-label="Janela de ampliação">Ampliar</button>'+
  (IK.pop==='y'?'<div class="ipop">'+Object.keys(IPY).map(k=>'<button data-ik="y" data-v="'+k+'" class="'+on(IK.y===k)+'"><svg width="46" height="16" viewBox="0 0 46 16"><path d="M3 11 C14 3,26 13,43 5" fill="none" stroke="currentColor" stroke-linecap="round" stroke-width="'+(k==='b'?2:k==='f'?2.6:4)+'"/></svg>'+IPY[k].n+'</button>').join('')+'<div class="ipt">Estabilização do traço</div><div class="ipr">'+ISMN.map((n,i)=>'<button data-ik="sm" data-v="'+i+'" class="'+on(IK.sm===i)+'">'+n+'</button>').join('')+'</div></div>':'')+
  (IK.pop==='w'&&!h?'<div class="ipop ipw"><div class="ipt">Espessura '+(IK.s+1)+' da caneta</div><svg class="iwpv" viewBox="0 0 240 40"><path id="iwp" d="M10 26 C60 6,110 34,160 16 S220 14,230 20" fill="none" stroke="'+iswc(IK.c)+'" stroke-linecap="round" stroke-width="'+Math.max(1,IK.wfav[IK.s]*7)+'"/></svg><div class="ipr"><button data-ik="wm" aria-label="Mais fina">−</button><span class="iwv" id="iwt">'+inkMM(IK.wfav[IK.s])+'</span><button data-ik="wp" aria-label="Mais grossa">+</button></div><input type="range" id="iwr" min="'+IWMIN+'" max="'+IWMAX+'" step="0.01" value="'+IK.wfav[IK.s]+'" aria-label="Espessura em milímetros"><div class="ipt">Toque de novo na espessura para fechar. Vale para os próximos traços.</div></div>':'')+
  (IK.pop==='c'?'<div class="ipop ipc"><div class="ipt">'+(h?'Cor do marca-texto':'Cor da caneta')+'</div><div class="ipg2">'+(h?[]:[0]).concat(IPRE).map(c=>'<button class="sw'+on(String(cur)===String(c))+'" data-ik="pk" data-v="'+c+'" aria-label="'+(c===0?'Tinta do caderno':c)+'"><i style="background:'+iswc(c)+'"></i></button>').join('')+'</div><div class="ipt">Espectro</div><canvas id="isv" width="264" height="140"></canvas><canvas id="ihu" width="264" height="18"></canvas><div class="ipv"><i id="ipvw" style="background:'+iswc(cur)+'"></i><span id="ipvt">'+(cur===0?'Tinta do caderno':cur)+'</span></div></div>':'')+
  (IK.pop==='g'?'<div class="ipop ipp"><div class="ipt">Zoom da página (ou pinça com dois dedos)</div><div class="ipr"><button data-ik="pzm" aria-label="Afastar">−</button><button data-ik="pz1" id="ipzl">'+Math.round(IV.z*100)+'%</button><button data-ik="pzp" aria-label="Aproximar">+</button></div><div class="ipt">Escrever com o dedo</div><div class="ipr"><button data-ik="f" data-v="0" class="'+on(!IK.f)+'">Só a Pencil</button><button data-ik="f" data-v="1" class="'+on(IK.f)+'">Dedo também</button></div></div>':'')}
/* janela de ampliação (v65/v66): escreve grande embaixo, entra pequeno na página */
/* v74: espessuras da caneta em milímetros (3 favoritas editáveis); a página tem 210 mm de largura = 1000 unidades */
const IMM=.21,IWR={f:1,b:.84,r:1.44},IWMIN=.1,IWMAX=2.5;IK.wfav=(()=>{try{const a=JSON.parse(localStorage.getItem('cad.inkwfav')||'null');if(Array.isArray(a)&&a.length===3&&a.every(x=>x>=IWMIN&&x<=IWMAX))return a}catch(e){}return[.32,.53,.82]})();
function inkWNow(){return Math.round(IK.wfav[IK.s]/IMM*(IWR[IK.y]||1)*100)/100}
function inkMM(v){return v.toFixed(2).replace('.',',')+' mm'}
function inkWBind(){const r=document.getElementById('iwr');if(!r)return;r.addEventListener('input',()=>inkWSet(+r.value,1));r.addEventListener('change',()=>inkWSet(+r.value))}
function inkWSet(v,live){v=Math.round(Math.max(IWMIN,Math.min(IWMAX,v))*100)/100;IK.wfav[IK.s]=v;const t=document.getElementById('iwt'),r=document.getElementById('iwr'),pv=document.getElementById('iwp'),b=document.querySelector('#itb [data-ik=s][data-v="'+IK.s+'"] i');if(t)t.textContent=inkMM(v);if(r&&+r.value!==v)r.value=v;if(pv)pv.setAttribute('stroke-width',Math.max(1,v*7));if(b)b.style.height=inkWIc(v)+'px';if(!live)try{localStorage.setItem('cad.inkwfav',JSON.stringify(IK.wfav))}catch(e){}}
/* v75: borracha de traço inteiro ou parcial (apaga só onde passa) */
const IER=[4,9,18],IERN=['Pequena','Média','Grande'];IK.em=(()=>{try{return localStorage.getItem('cad.inkem')==='p'?'p':'k'}catch(e){return'k'}})();IK.es=(()=>{try{const v=+localStorage.getItem('cad.inkes');return v>=0&&v<=2&&localStorage.getItem('cad.inkes')!=null?v:1}catch(e){return 1}})();
function inkRdp(P,eps){const N=P.length;if(N<3)return P.map(q=>q.slice());const k=new Uint8Array(N);k[0]=k[N-1]=1;const st=[[0,N-1]];while(st.length){const[a,b]=st.pop();const ax=P[a][0],ay=P[a][1],dx=P[b][0]-ax,dy=P[b][1]-ay,L=Math.hypot(dx,dy)||1e-9;let m=-1,mi=-1;for(let i=a+1;i<b;i++){const d=Math.abs((P[i][0]-ax)*dy-(P[i][1]-ay)*dx)/L+Math.abs(P[i][2]-P[a][2]-(P[b][2]-P[a][2])*(i-a)/(b-a))*.5;if(d>m){m=d;mi=i}}if(m>eps){k[mi]=1;st.push([a,mi],[mi,b])}}const o=[];for(let i=0;i<N;i++)if(k[i])o.push(P[i].slice());return o}
function inkDense(P,st){const o=[P[0]];for(let i=1;i<P.length;i++){const a=P[i-1],b=P[i],n=Math.ceil(Math.hypot(b[0]-a[0],b[1]-a[1])/st);for(let j=1;j<n;j++){const t=j/n;o.push([a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t,a[2]+(b[2]-a[2])*t])}o.push(b)}return o}
function inkEraseP(d,p){const pg=IK.pages[d.i],R=IER[IK.es]||9;if(!d.pg0)d.pg0=pg.slice();let hit=0;
  for(let j=pg.length-1;j>=0;j--){const k=pg[j];if(k.t==='t')continue;const hw=k.t==='h'?IHW[k.s]/2:inkW(k,.6)/2,b=inkBBox(k),m=R+hw;if(p[0]<b[0]-m||p[0]>b[2]+m||p[1]<b[1]-m||p[1]>b[3]+m)continue;
    const q=inkDense(inkPre(k)?k.pts:inkSmooth(k.pts),.8),rr=Math.pow(R+hw*.6,2),N=q.length;let any=0;const keep=q.map(t=>{const o=(t[0]-p[0])*(t[0]-p[0])+(t[1]-p[1])*(t[1]-p[1])>=rr;if(!o)any=1;return o});if(!any)continue;
    const parts=[];let st=-1;for(let a=0;a<=N;a++){if(a<N&&keep[a]){if(st<0)st=a}else if(st>=0){if(a-st>=2)parts.push([st,a-1]);st=-1}}
    const nf=k.n||0,np=parts.map(([a,z])=>{const o={t:k.t,c:k.c,s:k.s,y:k.y,pts:inkRdp(q.slice(a,z+1),.05)},f=((a===0?nf&1:1)|(z===N-1?nf&2:2))|4;if(k.w)o.w=k.w;if(f)o.n=f;return o});
    pg.splice(j,1,...np);ivDirty(d.i,b);hit=1}
  if(hit){d.cut=1;if(IK.zw)izPaint()}}
function inkEcur(d,p){const o=d.ov;if(!o)return;const g=o.getContext('2d'),D=ivD();g.setTransform(1,0,0,1,0,0);g.clearRect(0,0,o.width,o.height);if(!p)return;let s,ox,oy;if(d.z){s=IZ.Z;ox=-IK.zr.x*s;oy=-IK.zr.y*s}else{s=IV.s;ox=-IV.x*s;oy=(ivTop(d.i)-IV.y)*s}
  g.setTransform(D,0,0,D,0,0);g.beginPath();g.arc(ox+p[0]*s,oy+p[1]*s,Math.max(3,IER[IK.es]*s),0,7);g.fillStyle='rgba(127,127,127,.12)';g.fill();g.lineWidth=1.5;g.strokeStyle='rgba(127,127,127,.8)';g.stroke()}
function inkWIc(v){return Math.max(1.5,Math.min(10,v*6.5))}
const IZMH=90,IZ={W:330,H:210,Z:2,RH:100,LM:60};try{const w=+localStorage.getItem('cad.izw'),h=+localStorage.getItem('cad.izh');if(w>=110&&w<=700)IZ.W=w;if(h>=IZMH&&h<=1200)IZ.H=h}catch(e){}
function izSave(){try{localStorage.setItem('cad.izw',Math.round(IZ.W));localStorage.setItem('cad.izh',Math.round(IZ.H))}catch(e){}}
function izDrag(el,f,end){el.addEventListener('pointerdown',e=>{e.preventDefault();e.stopPropagation();try{el.setPointerCapture(e.pointerId)}catch(_){}const st=f(e,null);const mv=ev=>{ev.preventDefault();f(ev,st)},up=()=>{el.removeEventListener('pointermove',mv);el.removeEventListener('pointerup',up);el.removeEventListener('pointercancel',up);if(end)end()};el.addEventListener('pointermove',mv);el.addEventListener('pointerup',up);el.addEventListener('pointercancel',up)})}
function izBind(){const zc=document.getElementById('izc');if(zc&&!zc._pz){zc._pz=1;let Q=null;const dd=t=>Math.hypot(t[0].clientX-t[1].clientX,t[0].clientY-t[1].clientY);zc.addEventListener('touchstart',e=>{if(e.touches.length===2&&e.touches[0].touchType!=='stylus'&&e.touches[1].touchType!=='stylus')Q={d:dd(e.touches),w:IZ.W}},{passive:false});zc.addEventListener('touchmove',e=>{if(!Q||e.touches.length<2)return;e.preventDefault();IZ.W=Math.max(110,Math.min(700,Q.w*Q.d/dd(e.touches)));izGeo();izClamp();izPaint();ivReq()},{passive:false});zc.addEventListener('touchend',e=>{if(Q&&e.touches.length<2){Q=null;izSave()}})}
  const gb=document.querySelector('.izg');if(gb&&!gb._b){gb._b=1;izDrag(gb,(e,st)=>{if(!st){gb.classList.add('on');const v=document.getElementById('ivp'),zw=document.getElementById('izw'),mx=v&&zw?IV.h-140-(zw.offsetHeight-IZ.H):IZ.H;return{y:e.clientY,h:IZ.H,mx:Math.max(IZMH,mx)}}IZ.H=Math.round(Math.max(IZMH,Math.min(st.mx,st.h-(e.clientY-st.y))));izGeo();izClamp();izPaint();const zw=document.getElementById('izw');IV.ph=zw?zw.offsetHeight:0;if(!IZ.lr)IZ.lr=requestAnimationFrame(()=>{IZ.lr=0;ivClamp();ivShow();ivReq()})},()=>{gb.classList.remove('on');izSave();ivClamp();ivShow();ivReq()})}}
function izGeo(){const c=document.getElementById('izc');if(c&&c.clientWidth){IZ.Z=c.clientWidth/IZ.W;IZ.RH=IZ.H/IZ.Z}return c}
function izInit(i){izGeo();const ri=i!=null?i:0;IK.zr={i:ri,x:IZ.LM,y:Math.max(0,3*ILS+ILO-IZ.RH*.72)}}
function izClamp(){const z=IK.zr;if(!z)return;if(z.x<0)z.x=0;if(z.x>IW-IZ.W)z.x=IW-IZ.W;if(z.y<0)z.y=0;if(z.y>IH-IZ.RH)z.y=IH-IZ.RH}
function izNL(dir){const z=IK.zr;z.x=IZ.LM;z.y+=ILS*(dir||1);if(z.y>IH-IZ.RH&&IK.pages[z.i+1]){z.i++;z.y=Math.max(0,3*ILS+ILO-IZ.RH*.72)}izClamp();ivShow()}
function izAdv(k){const z=IK.zr,o=[z.i,z.x,z.y];let mx=-1e9;k.pts.forEach(p=>{if(p[0]>mx)mx=p[0]});if(mx>z.x+IZ.W*.72){if(z.x+IZ.W>=IW-8)izNL(1);else{z.x+=IZ.W*.5;if(z.x+IZ.W>IW)z.x=IW-IZ.W}}izPaint();if(o[0]!==z.i||o[1]!==z.x||o[2]!==z.y){ivReq();ivShow()}}

function izPaint(){const c=izGeo();if(!c||!IK.zr)return;const D=Math.min(devicePixelRatio||1,3),w=c.clientWidth,h=IZ.H,Z=IZ.Z,z=IK.zr,o=document.getElementById('izo');
  [c,o].forEach(x=>{if(x.width!==Math.round(w*D)||x.height!==Math.round(h*D)){x.width=Math.round(w*D);x.height=Math.round(h*D)}x.style.height=h+'px'});
  const g=c.getContext('2d');g.setTransform(D,0,0,D,0,0);g.clearRect(0,0,w,h);under('izp',-z.x*Z,-z.y*Z,Z);g.fillStyle='rgba(91,140,255,.08)';g.fillRect(w*.72,0,w*.28,h);
  g.setTransform(D*Z,0,0,D*Z,-z.x*Z*D,-z.y*Z*D);const pg=IK.pages[z.i]||[],box=[z.x-20,z.y-20,z.x+IZ.W+20,z.y+IZ.RH+20],vis=k=>{const b=inkBBox(k);return b[2]>box[0]&&b[0]<box[2]&&b[3]>box[1]&&b[1]<box[3]};
  inkHL(g,pg.filter(k=>k.t==='h'&&vis(k)),[0,0,c.width,c.height]);pg.forEach(k=>{if(k.t!=='h'&&vis(k))inkStroke(g,k,1)})}
function izDown(e){if(!inkOk(e)||IKD||e.button>0)return;if(e.pointerType==='touch'&&!IK.f)return;e.preventDefault();const c=e.currentTarget,r=c.getBoundingClientRect(),z=IK.zr;try{c.setPointerCapture(e.pointerId)}catch(_){}if(IK.pop){IK.pop='';inkTbRef()}
  const mp=ev=>[z.x+(ev.clientX-r.left)/IZ.Z,z.y+(ev.clientY-r.top)/IZ.Z,inkPr(ev)],p=mp(e);
  if(IK.t==='e'){IKD={cv:c,r,i:z.i,id:e.pointerId,e:1,del:[],lp:p,mp,z:1,ov:document.getElementById('izo')};inkErase(IKD,p);if(IK.em==='p')inkEcur(IKD,p);return}
  if(IK.t==='l'){IK.t='p';inkTbRef()}
  IKD={cv:c,r,i:z.i,id:e.pointerId,ov:document.getElementById('izo'),pr:[],z:1,mp,k:{t:IK.t,c:IK.t==='h'?IK.hc:IK.c,s:IK.t==='h'?IK.hs:IK.s,y:IK.y,w:IK.t==='h'?0:inkWNow(),pts:[p]}};inkLive()}
/* laço (v64) */
let ISEL=null;
/* estabilização (v68): filtro 1-euro; quanto mais devagar, mais suaviza o tremor; rápido quase sem atraso */
const ISM=[0,3,1.6,.8],ISMN=['Desligada','Leve','Média','Forte'];IK.sm=(()=>{try{const v=localStorage.getItem('cad.inksm');return v==null?1:+v}catch(e){return 1}})();
function inkF(d,p,t){d.raw=p;const mc=ISM[IK.sm]||0;if(!mc)return p;const f=d.f;if(!f){d.f={x:p[0],y:p[1],dx:0,dy:0,t};return p}const dt=Math.max(.001,(t-f.t)/1000);f.t=t;
  const al=c=>{const tau=1/(2*Math.PI*c);return 1/(1+tau/dt)},ad=al(1),vx=(p[0]-f.x)/dt,vy=(p[1]-f.y)/dt;f.dx+=ad*(vx-f.dx);f.dy+=ad*(vy-f.dy);const sp=Math.hypot(f.dx,f.dy),a=al(mc+.03*sp);f.x+=a*(p[0]-f.x);f.y+=a*(p[1]-f.y);return[f.x,f.y,p[2]]}
/* visor (v70): um único canvas do tamanho da tela desenha as páginas visíveis na resolução do aparelho, em qualquer zoom.
   Câmera: IV.s = pixels por unidade, IV.x/IV.y = canto superior esquerdo em unidades do documento (páginas empilhadas com IGAP entre elas). */
const IGAP=40,IZMIN=.5,IZMAX=5;
const IV={z:(()=>{try{const v=+localStorage.getItem('cad.inkpz');return v>=IZMIN&&v<=IZMAX?v:1}catch(e){return 1}})(),s:1,x:0,y:0,w:0,h:0,id:''};
const IVP=new Map();let IVG=null,IVI=0,IVR=0;
function ivFit(){return Math.max(.05,(IV.w-24)/IW)}
function ivTop(i){return i*(IH+IGAP)}
function ivDocH(){return IK.pages.length*(IH+IGAP)-IGAP}
function ivClamp(){const s=IV.s,vw=IV.w/s,vh=IV.h/s,m=12/s;if(vw>=IW+2*m)IV.x=-(vw-IW)/2;else IV.x=Math.max(-m,Math.min(IW+m-vw,IV.x));const H=ivDocH()+(70+(IK.zw||TX?IV.ph||0:0))/s;if(vh>=H+2*m)IV.y=-m;else IV.y=Math.max(-m,Math.min(H+m-vh,IV.y))}
function ivSave(){try{localStorage.setItem('cad.inkpz',+IV.z.toFixed(3))}catch(e){}}
function ivZoomAt(nz,fx,fy){nz=Math.max(IZMIN,Math.min(IZMAX,nz));if(fx==null){fx=IV.w/2;fy=IV.h/2}const dx=IV.x+fx/IV.s,dy=IV.y+fy/IV.s;IV.z=nz;IV.s=ivFit()*nz;IV.x=dx-fx/IV.s;IV.y=dy-fy/IV.s;ivClamp();ivCam();const l=document.getElementById('ipzl');if(l)l.textContent=Math.round(nz*100)+'%'}
function inkZoom(nz){ivZoomAt(nz);ivSave()}
function ivLayout(){const v=document.getElementById('ivp');if(!v||!IK.pages)return;
  const z=document.getElementById('izw'),h=Math.max(200,v.clientHeight);if(z){const least=Math.min(190,h*.36),too=z.offsetHeight-(h-least);if(too>0&&IZ.H>IZMH){IZ.H=Math.max(IZMH,Math.floor(IZ.H-too));izGeo();if(IK.zr){izClamp();izPaint()}}}IV.ph=z?z.offsetHeight:0;IV.w=v.clientWidth;IV.h=h;
  const fresh=IV.id!==IK.id;IV.s=ivFit()*IV.z;if(fresh){IV.id=IK.id;IV.x=0;IV.y=-12/IV.s}ivClamp();
  ['ivc','ivo'].forEach(id=>{const c=document.getElementById(id),D=Math.min(devicePixelRatio||1,3);if(c&&(c.width!==Math.round(IV.w*D)||c.height!==Math.round(h*D))){c.width=Math.round(IV.w*D);c.height=Math.round(h*D)}});IVF.full=1;ivNow()}

/* v72: redesenho por quadro. Rolar desloca o que já está desenhado e só pinta a faixa nova; na pinça usa a imagem anterior ampliada e redesenha nítido ao parar; traço novo e borracha repintam só a área mexida. */
const IVF={full:1,dr:[],dc:null,snap:null,ms:0,st:0,blur:0};
function ivReq(){IVF.full=1;ivSched()}
function ivCam(){ivSched()}
function ivDirty(i,b){if(!b)return;IVF.dr.push([i,b[0],b[1],b[2],b[3]]);ivSched()}
function ivSched(){if(!IVR)IVR=requestAnimationFrame(()=>{IVR=0;ivFrame()})}
function ivNow(){if(IVR){cancelAnimationFrame(IVR);IVR=0}ivFrame()}
function ivDraw(){IVF.full=1;ivNow()}
function inkPaint(){ivReq()}function inkRepaintAll(){ivReq()}
function ivD(){return Math.min(devicePixelRatio||1,3)}
function ivFrame(){const c=document.getElementById('ivc');if(!c||!IK.pages||!IV.w)return;const dc=IVF.dc,s=IV.s,D=ivD();
  if(IVF.full||!dc){ivPaint(null);return}
  const pinch=IVG&&IVG.n>1;
  if(Math.abs(dc.s-s)>1e-9||IVF.blur){if(pinch&&IVF.ms>9){ivSnapDraw(c);clearTimeout(IVF.st);IVF.st=setTimeout(ivReq,140);ivUI();return}ivPaint(null);return}
  if(dc.x!==IV.x||dc.y!==IV.y){let ddx=Math.round((dc.x-IV.x)*s*D),ddy=Math.round((dc.y-IV.y)*s*D);IV.x=dc.x-ddx/(s*D);IV.y=dc.y-ddy/(s*D);
    if(Math.abs(ddx)>=c.width*.8||Math.abs(ddy)>=c.height*.8){ivPaint(null);return}
    if(ddx||ddy){const g=c.getContext('2d');g.setTransform(1,0,0,1,0,0);g.globalCompositeOperation='copy';g.drawImage(c,ddx,ddy);g.globalCompositeOperation='source-over';
      const W=IV.w,H=IV.h;if(ddx>0)ivPaint([0,0,ddx/D,H]);else if(ddx<0)ivPaint([W+ddx/D,0,W,H]);if(ddy>0)ivPaint([0,0,W,ddy/D]);else if(ddy<0)ivPaint([0,H+ddy/D,W,H])}
    IVF.dc={x:IV.x,y:IV.y,s}}
  if(IVF.dr.length){let x0=1e9,y0=1e9,x1=-1e9,y1=-1e9;IVF.dr.forEach(([i,a,b,cc,d])=>{const T=(ivTop(i)-IV.y)*s;x0=Math.min(x0,(a-IV.x)*s);x1=Math.max(x1,(cc-IV.x)*s);y0=Math.min(y0,T+b*s);y1=Math.max(y1,T+d*s)});IVF.dr=[];
    x0=Math.max(0,Math.floor((x0-3)*D)/D);y0=Math.max(0,Math.floor((y0-3)*D)/D);x1=Math.min(IV.w,Math.ceil((x1+3)*D)/D);y1=Math.min(IV.h,Math.ceil((y1+3)*D)/D);if(x1>x0&&y1>y0)ivPaint([x0,y0,x1,y1])}
  ivUI()}
function ivSnapDraw(c){const D=ivD(),dc=IVF.dc;let sn=IVF.snap;if(!IVF.blur){if(!sn){sn=IVF.snap=document.createElement('canvas')}if(sn.width!==c.width||sn.height!==c.height){sn.width=c.width;sn.height=c.height}const q=sn.getContext('2d');q.setTransform(1,0,0,1,0,0);q.clearRect(0,0,sn.width,sn.height);q.drawImage(c,0,0);IVF.blur=1}
  ivPaint(null,1);const g=c.getContext('2d'),k=IV.s/dc.s;g.setTransform(k,0,0,k,(dc.x-IV.x)*IV.s*D,(dc.y-IV.y)*IV.s*D);g.drawImage(sn,0,0);g.setTransform(1,0,0,1,0,0)}
function ivUI(){under('ivl',-IV.x*IV.s,(ivTop(0)-IV.y)*IV.s,IV.s);
  if(ISEL&&!(IKD&&IKD.l==='d')){const b=ISEL.bb||inkBB(ISEL.ks),s=IV.s;inkSelBar((b[0]-IV.x)*s,(ivTop(ISEL.i)+b[1]-IV.y)*s,(ivTop(ISEL.i)+b[3]-IV.y)*s)}}
function ivPaint(R,bare){const c=document.getElementById('ivc');if(!c||!IK.pages||!IV.w)return;const t0=performance.now(),D=ivD(),w=IV.w,h=IV.h,s=IV.s,g=c.getContext('2d');
  if(!R){R=[0,0,w,h];if(!bare){IVF.full=0;IVF.dr=[];IVF.blur=0;clearTimeout(IVF.st)}}
  g.setTransform(D,0,0,D,0,0);g.save();g.beginPath();g.rect(R[0],R[1],R[2]-R[0],R[3]-R[1]);g.clip();g.clearRect(R[0],R[1],R[2]-R[0],R[3]-R[1]);
  for(let i=0;i<IK.pages.length;i++){const L=-IV.x*s,T=(ivTop(i)-IV.y)*s,PW=IW*s,PH=IH*s;if(T>R[3]||T+PH<R[1]||L>R[2]||L+PW<R[0])continue;
    g.save();g.beginPath();g.rect(L,T,PW,PH);g.clip();
    if(!bare){g.setTransform(D*s,0,0,D*s,D*L,D*T);const vx0=IV.x+R[0]/s-2,vx1=IV.x+R[2]/s+2,vy0=IV.y-ivTop(i)+R[1]/s-2,vy1=IV.y-ivTop(i)+R[3]/s+2,pg=IK.pages[i],vis=k=>{const b=inkBBox(k);return b[2]>vx0&&b[0]<vx1&&b[3]>vy0&&b[1]<vy1};
      inkHL(g,pg.filter(k=>k.t==='h'&&vis(k)),[R[0]*D,R[1]*D,(R[2]-R[0])*D,(R[3]-R[1])*D]);pg.forEach(k=>{if(k.t!=='h'&&vis(k))inkStroke(g,k,1)})}
    g.restore();g.setTransform(D,0,0,D,0,0);
    if(!bare&&IK.zw&&IK.zr&&IK.zr.i===i&&INKDEV){const z=IK.zr,bx=L+z.x*s,by=T+z.y*s,bw=IZ.W*s,bh=IZ.RH*s;g.fillStyle='rgba(91,140,255,.08)';g.fillRect(bx,by,bw,bh);g.strokeStyle='#5B8CFF';g.lineWidth=2;g.strokeRect(bx,by,bw,bh);g.fillStyle='#5B8CFF';g.beginPath();g.arc(bx+bw,by+bh,10,0,7);g.fill();g.strokeStyle='#fff';g.lineWidth=2;g.stroke()}
    if(!bare&&ISEL&&ISEL.i===i&&!(IKD&&IKD.l==='d')){const b=ISEL.bb=inkBB(ISEL.ks),bx=L+b[0]*s,by=T+b[1]*s,bw=(b[2]-b[0])*s,bh=(b[3]-b[1])*s;g.save();g.setLineDash([6,5]);g.lineWidth=1.5;g.strokeStyle='#5B8CFF';g.fillStyle='rgba(91,140,255,.07)';g.fillRect(bx,by,bw,bh);g.strokeRect(bx,by,bw,bh);g.setLineDash([]);g.fillStyle='#5B8CFF';g.beginPath();g.arc(bx+bw,by+bh,9,0,7);g.fill();g.strokeStyle='#fff';g.lineWidth=2;g.stroke();g.restore()}}
  g.restore();
  if(!bare&&R[2]-R[0]>=w-1&&R[3]-R[1]>=h-1){IVF.dc={x:IV.x,y:IV.y,s};IVF.ms=performance.now()-t0;ivUI()}}
function izBoxB(){const z=IK.zr;if(!z)return null;const m=16/IV.s;return[z.x-m,z.y-m,z.x+IZ.W+m,z.y+IZ.RH+m]}
function ivCur(){let cur=0,best=1e9;for(let i=0;i<IK.pages.length;i++){const T=(ivTop(i)-IV.y)*IV.s,m=Math.abs(T+IH*IV.s/2-IV.h/2);if(m<best){best=m;cur=i}}return cur}
function ivShow(){const z=IK.zr;if(!z)return;const s=IV.s,T=(ivTop(z.i)+z.y-IV.y)*s,B=T+IZ.RH*s,Lx=(z.x-IV.x)*s,R=Lx+IZ.W*s;let ch=0;
  const VH=IV.h-(IV.ph||0);if(T<8||B>VH-8){IV.y=ivTop(z.i)+z.y-(B-T>VH*.7?8:VH*.3)/s;ch=1}if(Lx<8||R>IV.w-8){IV.x=z.x+IZ.W/2-IV.w/2/s;ch=1}if(ch){ivClamp();ivCam()}}
function ivHit(cx,cy,r){const x=IV.x+(cx-r.left)/IV.s,y=IV.y+(cy-r.top)/IV.s,i=Math.floor(y/(IH+IGAP)),py=y-ivTop(i);if(i<0||i>=IK.pages.length||x<0||x>IW||py<0||py>IH)return null;return{i,x,y:py}}
function inkPr(e){return Math.max(0,Math.min(1,e.pointerType==='pen'&&e.pressure>0?Math.pow(e.pressure,.8):.5))}
function ivMap(i,r){return ev=>[IV.x+(ev.clientX-r.left)/IV.s,IV.y+(ev.clientY-r.top)/IV.s-ivTop(i),inkPr(ev)]}
window.ivScr=(i,x,y)=>{const c=document.getElementById('ivc'),r=c.getBoundingClientRect();return[r.left+(x-IV.x)*IV.s,r.top+(ivTop(i)+y-IV.y)*IV.s]};
function inkOk(e){return e.pointerType==='pen'||e.pointerType==='mouse'||(IK.f&&e.pointerType==='touch')}
/* gestos de dedo: 1 dedo rola (com inércia), 2 dedos aproximam/afastam e rolam */
function ivGStart(ps){ps=ps||[...IVP.values()];const r=document.getElementById('ivc').getBoundingClientRect();if(!ps.length){IVG=null;return}
  const cx=ps.reduce((a,p)=>a+p.x,0)/ps.length-r.left,cy=ps.reduce((a,p)=>a+p.y,0)/ps.length-r.top,d=ps.length>1?Math.hypot(ps[0].x-ps[1].x,ps[0].y-ps[1].y):0;
  IVG={n:ps.length,ids:ps.map(p=>p.id).join(','),cx,cy,d,z:IV.z,dx:IV.x+cx/IV.s,dy:IV.y+cy/IV.s,t:performance.now(),vx:0,vy:0,lx:cx,ly:cy,mv:IVG?IVG.mv:0,r,t0:IVG?IVG.t0:performance.now(),sx:IVG?IVG.sx:cx,sy:IVG?IVG.sy:cy,ex:cx+r.left,ey:cy+r.top}}
function ivGMove(ps){const g=IVG;if(!g)return;ps=ps||[...IVP.values()];const r=g.r,cx=ps.reduce((a,p)=>a+p.x,0)/ps.length-r.left,cy=ps.reduce((a,p)=>a+p.y,0)/ps.length-r.top;
  if(Math.hypot(cx-g.sx,cy-g.sy)>10)g.mv=1;
  if(g.n>1&&ps.length>1&&g.d>20){const d=Math.hypot(ps[0].x-ps[1].x,ps[0].y-ps[1].y);IV.z=Math.max(IZMIN,Math.min(IZMAX,g.z*d/g.d));IV.s=ivFit()*IV.z}
  IV.x=g.dx-cx/IV.s;IV.y=g.dy-cy/IV.s;const t=performance.now(),dt=Math.max(1,t-g.t);g.vx=.8*((cx-g.lx)/dt)+.2*g.vx;g.vy=.8*((cy-g.ly)/dt)+.2*g.vy;g.lx=cx;g.ly=cy;g.ex=cx+r.left;g.ey=cy+r.top;g.t=t;ivClamp();ivCam()}
/* v76: dedos pelos eventos de toque (lista completa e confiável a cada evento); um dedo "preso" não deixa mais a pinça enlouquecer */
/* um traço cujo fim o sistema engoliu não prende mais a página: o seguinte, ou um dedo depois de um tempo parado, solta */
function ivFree(){const d=IKD;IKD=null;if(d&&d.raf)cancelAnimationFrame(d.raf);if(d&&d.l&&d.l!=='d'&&d.mv&&ISEL)ISEL.ks.forEach((k,j)=>{k.pts=d.orig[j]});if(d&&d.e&&(d.del.length||d.cut)){if(d.cut)IK.undo.push({i:d.i,pgs:[d.pg0,IK.pages[d.i].slice()]});else IK.undo.push({i:d.i,del:d.del});IK.redo=[];inkSave();inkTbRef()}['ivo','izo'].forEach(id=>{const o=document.getElementById(id);if(o){const g=o.getContext('2d');g.setTransform(1,0,0,1,0,0);g.clearRect(0,0,o.width,o.height)}});ivReq()}
function ivTouch(e){if(e.cancelable)e.preventDefault();if(e.type==='touchstart'&&IKD&&!IKD.touch&&performance.now()-(IKD.tm||(IKD.tm=performance.now()))>4000)ivFree();const ts=[...e.targetTouches].filter(t=>t.touchType!=='stylus').map(t=>({x:t.clientX,y:t.clientY,id:t.identifier}));
  if(IKD&&IKD.zb)return;
  if(IKD&&!IKD.touch&&ts.length)return;
  const draw=IK.f&&INKDEV&&!IK.zw;
  if(draw&&ts.length<=1&&(!IVG||IVG.n<2)){if(!ts.length&&IVG)ivGEnd(e);return}
  if(IKD&&IKD.touch){IKD=null;const o=document.getElementById('ivo');o.getContext('2d').setTransform(1,0,0,1,0,0);o.getContext('2d').clearRect(0,0,o.width,o.height)}
  if(!ts.length){ivGEnd(e);return}
  cancelAnimationFrame(IVI);IVP.clear();
  if(!IVG||IVG.ids!==ts.map(p=>p.id).join(','))ivGStart(ts);else ivGMove(ts)}
function ivGEnd(e){const g=IVG;IVG=null;if(!g)return;
  if(g.n===1&&!g.mv&&performance.now()-g.t0<350&&IK.t==='l'&&!IK.zw&&!TX&&INKDEV&&e.type!=='touchcancel'){const q=ivHit(g.ex,g.ey,g.r),k=q&&txAt(q.i,q.x,q.y);if(k){ISEL={i:q.i,ks:[k]};document.querySelector('#ivp .isb')?.remove();ivReq();ivNow()}else inkSelClear()}
  else if(g.n===1&&!g.mv&&performance.now()-g.t0<350&&IK.zw&&IK.zr&&INKDEV){const q=ivHit(g.ex,g.ey,g.r);if(q){IK.zr={i:q.i,x:q.x-IZ.W*.1,y:Math.round((q.y-ILO)/ILS)*ILS+ILO-IZ.RH*.72};izClamp();izPaint();ivReq()}}
  else if(e.type!=='touchcancel'&&e.type!=='pointercancel'&&g.n===1&&Math.hypot(g.vx,g.vy)>.25)ivInertia(g.vx,g.vy);
  ivSave();if(IVF.blur||(IVF.dc&&IVF.dc.s!==IV.s))ivReq()}
function ivInertia(vx,vy){cancelAnimationFrame(IVI);let t=performance.now();const step=()=>{const n=performance.now(),dt=n-t;t=n;IV.x-=vx*dt/IV.s;IV.y-=vy*dt/IV.s;ivClamp();ivNow();const f=Math.pow(.995,dt);vx*=f;vy*=f;if(Math.hypot(vx,vy)>.02)IVI=requestAnimationFrame(step)};IVI=requestAnimationFrame(step)}
function ivDown(e){if(TX&&e.pointerType!=='touch'){e.preventDefault();return}if(IKD&&!IKD.touch&&e.pointerType!=='touch'&&!IVP.size)ivFree();const c=e.currentTarget,r=c.getBoundingClientRect(),tch=e.pointerType==='touch';
  if(tch&&IKD&&!IKD.touch)return;
  const q=ivHit(e.clientX,e.clientY,r);
  if(INKDEV&&IK.zw&&IK.zr&&q&&q.i===IK.zr.i&&!IKD&&(!tch||!IVG)){const z=IK.zr,hd=Math.hypot(q.x-(z.x+IZ.W),q.y-(z.y+IZ.RH))*IV.s<26,inb=q.x>=z.x&&q.x<=z.x+IZ.W&&q.y>=z.y&&q.y<=z.y+IZ.RH;
    if(hd||inb){e.preventDefault();try{c.setPointerCapture(e.pointerId)}catch(_){}IKD={id:e.pointerId,zb:hd?'s':'m',cx:e.clientX,cy:e.clientY,x:z.x,y:z.y,w:IZ.W,touch:tch};return}}
  if(tch){if(!(IK.f&&INKDEV&&!IK.zw)||(IVG&&IVG.n>1)||IKD)return}
  else if(!INKDEV||IK.zw){e.preventDefault();cancelAnimationFrame(IVI);try{c.setPointerCapture(e.pointerId)}catch(_){}IVP.set(e.pointerId,{x:e.clientX,y:e.clientY,id:e.pointerId});ivGStart();return}
  if(IKD||e.button>0)return;e.preventDefault();cancelAnimationFrame(IVI);if(!q)return;try{c.setPointerCapture(e.pointerId)}catch(_){}
  if(IK.pop){IK.pop='';inkTbRef()}
  const mp=ivMap(q.i,r),p=mp(e);
  if(IK.t==='l'){inkLassoDown(q.i,p,e,mp);return}
  if(IK.t==='e'){IKD={i:q.i,id:e.pointerId,e:1,del:[],lp:p,mp,touch:tch,ov:document.getElementById('ivo')};inkErase(IKD,p);if(IK.em==='p')inkEcur(IKD,p);return}
  IKD={i:q.i,id:e.pointerId,ov:document.getElementById('ivo'),pr:[],mp,touch:tch,k:{t:IK.t,c:IK.t==='h'?IK.hc:IK.c,s:IK.t==='h'?IK.hs:IK.s,y:IK.y,w:IK.t==='h'?0:inkWNow(),pts:[p]}};inkLive()}
function ivMoveH(e){if(IVP.has(e.pointerId)){e.preventDefault();IVP.set(e.pointerId,{x:e.clientX,y:e.clientY,id:e.pointerId});ivGMove();return}
  const d=IKD;if(d&&d.zb&&e.pointerId===d.id){e.preventDefault();const z=IK.zr,ob=izBoxB(),dx=(e.clientX-d.cx)/IV.s,dy=(e.clientY-d.cy)/IV.s;ivDirty(z.i,ob);if(d.zb==='s'){IZ.W=Math.max(110,Math.min(700,d.w+dx));izGeo()}else{z.x=d.x+dx;z.y=d.y+dy}d.mv=1;izClamp();izPaint();ivDirty(z.i,izBoxB());return}
  inkMove(e)}
function ivUpH(e){if(IVP.has(e.pointerId)){IVP.delete(e.pointerId);if(!IVP.size)ivGEnd(e);else{IVG=null;ivGStart()}return}
  const d=IKD;if(d&&d.zb&&e.pointerId===d.id){IKD=null;if(d.zb==='s')izSave();return}
  inkUp(e)}
function ivWheel(e){e.preventDefault();const r=e.currentTarget.getBoundingClientRect();if(e.ctrlKey||e.metaKey){ivZoomAt(IV.z*Math.exp(-e.deltaY*.01),e.clientX-r.left,e.clientY-r.top);ivSave()}else{IV.x+=e.deltaX/IV.s;IV.y+=e.deltaY/IV.s;ivClamp();ivCam()}}
/* laço */
function inkPip(p,poly){let c=false;for(let i=0,j=poly.length-1;i<poly.length;j=i++){const a=poly[i],b=poly[j];if((a[1]>p[1])!==(b[1]>p[1])&&p[0]<(b[0]-a[0])*(p[1]-a[1])/(b[1]-a[1])+a[0])c=!c}return c}
function inkBB(ks){let x0=1e9,y0=1e9,x1=-1e9,y1=-1e9;ks.forEach(k=>{const b=inkBBox(k);x0=Math.min(x0,b[0]);y0=Math.min(y0,b[1]);x1=Math.max(x1,b[2]);y1=Math.max(y1,b[3])});return[x0-6,y0-6,x1+6,y1+6]}
function inkSelClear(){if(!ISEL)return;ISEL=null;const b=document.querySelector('#ivp .isb');if(b)b.remove();ivReq()}
function inkSelBar(bx,by,by2){const v=document.getElementById('ivp');if(!v||TX)return;const kind=ISEL.ks.length===1&&ISEL.ks[0].t==='t'?'e':ISEL.ks.some(k=>k.t==='p')?'t':'';let bar=v.querySelector('.isb');if(!bar){bar=document.createElement('div');bar.className='isb';v.appendChild(bar)}
  if(bar.dataset.k!==kind){bar.dataset.k=kind;bar.innerHTML=(kind?'<button data-ik="lx" data-v="t" class="m">'+(kind==='e'?'Editar texto':'Virar texto')+'</button>':'')+'<button data-ik="lx" data-v="c">Cor atual</button><button data-ik="lx" data-v="d">Duplicar</button><button data-ik="lx" data-v="x" class="d">Apagar</button><button data-ik="lx" data-v="o">Pronto</button>'}
  const h=bar.offsetHeight;let y=by-h-10;if(y<4)y=by2+16;bar.style.left=Math.max(4,Math.min(IV.w-bar.offsetWidth-4,bx))+'px';bar.style.top=Math.max(4,Math.min(IV.h-h-4,y))+'px'}
function inkLassoDown(i,p,e,mp){if(ISEL&&ISEL.i===i){const b=ISEL.bb||inkBB(ISEL.ks),hd=Math.hypot(p[0]-b[2],p[1]-b[3])*IV.s<24;if(hd||(p[0]>=b[0]&&p[0]<=b[2]&&p[1]>=b[1]&&p[1]<=b[3])){IKD={i,id:e.pointerId,mp,l:hd?'s':'m',p0:p,bb:b.slice(),orig:ISEL.ks.map(k=>k.pts.map(q=>q.slice()))};return}}
  inkSelClear();IKD={i,id:e.pointerId,mp,l:'d',pts:[p]}}
function inkLassoMove(d,p){if(d.l==='d'){d.pts.push(p);const o=document.getElementById('ivo'),D=Math.min(devicePixelRatio||1,3),g=o.getContext('2d');g.setTransform(1,0,0,1,0,0);g.clearRect(0,0,o.width,o.height);g.setTransform(D,0,0,D,0,0);g.save();g.setLineDash([6,5]);g.lineWidth=1.5;g.strokeStyle='#5B8CFF';g.beginPath();d.pts.forEach((q,j)=>{const x=(q[0]-IV.x)*IV.s,y=(ivTop(d.i)+q[1]-IV.y)*IV.s;j?g.lineTo(x,y):g.moveTo(x,y)});g.stroke();g.restore();return}
  const dx=p[0]-d.p0[0],dy=p[1]-d.p0[1],b=d.bb;let f=1;if(d.l==='s')f=Math.max(.15,Math.min(8,Math.max((b[2]+dx-b[0])/(b[2]-b[0]),(b[3]+dy-b[1])/(b[3]-b[1]))));
  ISEL.ks.forEach((k,j)=>{k.pts=d.orig[j].map(q=>d.l==='m'?[q[0]+dx,q[1]+dy,q[2]]:[b[0]+(q[0]-b[0])*f,b[1]+(q[1]-b[1])*f,q[2]])});d.mv=1;ivReq()}
function inkLassoUp(d){const o=document.getElementById('ivo');if(o)o.getContext('2d').clearRect(0,0,o.width,o.height);
  if(d.l==='d'){const poly=d.pts,q0=poly[0],tx=poly.every(q=>Math.hypot(q[0]-q0[0],q[1]-q0[1])*IV.s<10)&&txAt(d.i,q0[0],q0[1]);if(tx){ISEL={i:d.i,ks:[tx]};ivReq();ivNow();return}if(poly.length<4){inkSelClear();return}const ks=IK.pages[d.i].filter(k=>{let n=0;k.pts.forEach(q=>{if(inkPip(q,poly))n++});return n>=Math.max(1,k.pts.length*.5)});
    if(!ks.length){inkSelClear();return}ISEL={i:d.i,ks};if(ks.some(k=>k.t==='p'))txWarm();ivReq();ivNow();return}
  if(d.mv){IK.undo.push({i:d.i,tr:ISEL.ks.map((k,j)=>[k,d.orig[j],k.pts])});IK.redo=[];ivReq();inkSave();inkTbRef()}}
function inkSelAct(v){if(!ISEL)return;const i=ISEL.i,pg=IK.pages[i];
  if(v==='o'){inkSelClear();return}
  if(v==='t'){txOpen();return}
  if(v==='x'){const del=[];for(let j=pg.length-1;j>=0;j--)if(ISEL.ks.includes(pg[j])){del.push([j,pg[j]]);pg.splice(j,1)}IK.undo.push({i,del});inkSelClear()}
  else if(v==='d'){const cp=ISEL.ks.map(k=>({t:k.t,c:k.c,s:k.s,y:k.y,w:k.w,n:k.n,f:k.f,b:k.b,al:k.al,lh:k.lh,tx:k.tx,pts:k.pts.map(q=>[q[0]+24,q[1]+24,q[2]])}));cp.forEach(k=>pg.push(k));IK.undo.push({i,addm:cp});ISEL.ks=cp}
  else if(v==='c'){const col=ISEL.ks.map(k=>{const n=k.t==='h'?IK.hc:IK.c;const o=[k,k.c,n];k.c=n;return o});IK.undo.push({i,col})}
  IK.redo=[];ivReq();inkSave();inkTbRef()}
function inkTbRef(){const t=document.getElementById('itb');if(t){t.innerHTML=inkTb();if(IK.pop==='c')inkPick();if(IK.pop==='w')inkWBind()}}
function inkSetCol(c,keep){const h=IK.t==='h';if(h){IK.hc=c;IK.hfav[IK.hfi]=c}else{IK.c=c;IK.fav[IK.fi]=c}if(!keep)try{localStorage.setItem('cad.inkfav',JSON.stringify(IK.fav));localStorage.setItem('cad.inkhfav',JSON.stringify(IK.hfav))}catch(e){}}
function inkPick(){const sv=document.getElementById('isv'),hu=document.getElementById('ihu');if(!sv||!hu)return;const h=IK.t==='h';let [H,Sa,V]=hex2hsv(String(h?IK.hc:IK.c)==='0'?'#000000':h?IK.hc:IK.c);
  const draw=()=>{const g=sv.getContext('2d'),w=sv.width,ht=sv.height;g.fillStyle=hsv2hex(H,1,1);g.fillRect(0,0,w,ht);let gr=g.createLinearGradient(0,0,w,0);gr.addColorStop(0,'#fff');gr.addColorStop(1,'rgba(255,255,255,0)');g.fillStyle=gr;g.fillRect(0,0,w,ht);gr=g.createLinearGradient(0,0,0,ht);gr.addColorStop(0,'rgba(0,0,0,0)');gr.addColorStop(1,'#000');g.fillStyle=gr;g.fillRect(0,0,w,ht);
    g.strokeStyle=V>.6&&Sa<.5?'#000':'#fff';g.lineWidth=2;g.beginPath();g.arc(Sa*w,(1-V)*ht,7,0,7);g.stroke();
    const u=hu.getContext('2d');gr=u.createLinearGradient(0,0,hu.width,0);for(let i=0;i<=6;i++)gr.addColorStop(i/6,hsv2hex(i*60%360,1,1));u.fillStyle=gr;u.fillRect(0,0,hu.width,hu.height);u.strokeStyle='#fff';u.lineWidth=3;u.strokeRect(H/360*hu.width-3,1,6,hu.height-2)};
  const set=keep=>{const c=hsv2hex(H,Sa,V);inkSetCol(c,keep);const w=document.getElementById('ipvw'),t=document.getElementById('ipvt');if(w)w.style.background=c;if(t)t.textContent=c;const b=document.querySelector('#itb [data-ik="c"][data-v="'+(h?IK.hfi:IK.fi)+'"] i');if(b)b.style.background=c};
  const drag=(el,f)=>{el.addEventListener('pointerdown',e=>{e.preventDefault();el.setPointerCapture(e.pointerId);f(e);draw();set(1);const mv=ev=>{f(ev);draw();set(1)},up=()=>{el.removeEventListener('pointermove',mv);el.removeEventListener('pointerup',up);set(0)};el.addEventListener('pointermove',mv);el.addEventListener('pointerup',up)})};
  const rel=(el,e)=>{const r=el.getBoundingClientRect();return[Math.max(0,Math.min(1,(e.clientX-r.left)/r.width)),Math.max(0,Math.min(1,(e.clientY-r.top)/r.height))]};
  drag(sv,e=>{const [x,y]=rel(sv,e);Sa=x;V=1-y});drag(hu,e=>{H=rel(hu,e)[0]*359.9});draw()}

/* marca-texto assistido: a mão dá o começo, o fim e a altura aproximada; o traço sai reto. Quase na horizontal, fica na
   horizontal e no meio das letras: da linha digitada que estiver embaixo ou, sem ela, do que foi escrito à mão ali. */
IK.ha=(()=>{try{return localStorage.getItem('cad.inkha')!=='0'}catch(e){return true}})();
let HROW=null;
function hRows(){if(HROW)return HROW;HROW=[];const pg=document.querySelector('#ivl .page'),d=pg&&pg.querySelector('.doc');if(!d)return HROW;const R=pg.getBoundingClientRect(),s=IW/R.width,g=document.createElement('canvas').getContext('2d'),w=document.createTreeWalker(d,NodeFilter.SHOW_TEXT);let n;
  while((n=w.nextNode())){if(!n.data.trim())continue;const cs=getComputedStyle(n.parentElement),r=document.createRange();r.selectNodeContents(n);g.font=cs.fontStyle+' '+cs.fontWeight+' 100px '+cs.fontFamily;const f=parseFloat(cs.fontSize)/100,m=g.measureText('x'),a=(m.fontBoundingBoxAscent||80)*f,b=(m.fontBoundingBoxDescent||20)*f,x=m.actualBoundingBoxAscent*f;
    for(const q of r.getClientRects()){if(q.width<2)continue;const mid=(q.top+q.bottom)/2,base=(mid-R.top)*s+(a-b)/2;HROW.push({x0:(q.left-R.left)*s,x1:(q.right-R.left)*s,y0:(q.top-R.top)*s,y1:(q.bottom-R.top)*s,c:base-x/2})}}
  return HROW}
function hSnap(i,x0,x1,y,end){let best=null,bd=1e9;if(i===0)for(const r of hRows()){if(r.x1<x0||r.x0>x1)continue;const d=Math.abs(r.c-y);if(d<bd){bd=d;best=r}}if(best&&bd<ILS*.55)return best.c;
  if(!end)return y;const ys=[];for(const k of IK.pages[i]){if(k.t==='t'){const b=inkBBox(k),n=k.tx.split('\n').length,H=(b[3]-b[1])/n;if(b[2]>x0&&b[0]<x1)for(let j=0;j<n;j++){const c=b[1]+H*(j+TXB)-H/k.lh*.24;if(Math.abs(c-y)<ILS*.55)return c}continue}if(k.t!=='p')continue;const b=inkBBox(k);if(b[2]<x0||b[0]>x1||b[3]<y-30||b[1]>y+30)continue;for(const p of k.pts)if(p[0]>=x0-4&&p[0]<=x1+4&&Math.abs(p[1]-y)<30)ys.push(p[1])}if(ys.length<20)return y;ys.sort((a,b)=>a-b);return ys[ys.length>>1]}
function hAssist(d,end){const q=d.hp,a=q[0],z=q[q.length-1];let x0=1e9,x1=-1e9,y0=1e9,y1=-1e9;for(const p of q){x0=Math.min(x0,p[0]);x1=Math.max(x1,p[0]);y0=Math.min(y0,p[1]);y1=Math.max(y1,p[1])}
  let A=a,B=z;if(Math.abs(z[1]-a[1])<=Math.max(14,(x1-x0)*.21)){const m=q.map(p=>p[1]).sort((u,v)=>u-v)[q.length>>1],y=hSnap(d.i,x0,x1,m,end);A=[x0,y];B=[x1,y]}
  const L=Math.hypot(B[0]-A[0],B[1]-A[1]),n=Math.max(1,Math.ceil(L/8)),o=[];for(let j=0;j<=n;j++)o.push([A[0]+(B[0]-A[0])*j/n,A[1]+(B[1]-A[1])*j/n,.5]);return o}
function inkHint(){return IK.t==='l'&&!IK.zw?'Circule para selecionar · toque num texto digitado para editar':IK.zw?'Escreva no painel; toque na página para levar a caixa azul.':IK.f?'Dedo ligado: um dedo escreve; dois dedos rolam e dão zoom.':'Pencil escreve · um dedo rola · dois dedos dão zoom'}
const izHtml=()=>'<div class="izw" id="izw"><div class="izg" aria-label="Arraste para aumentar ou diminuir a área de escrita"><span><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M8 9l4-4 4 4"/><path d="M8 15l4 4 4-4"/></svg></span></div><div class="izb"><button data-ik="zl" aria-label="Voltar trecho">◀</button><button data-ik="zr" aria-label="Avançar trecho">▶</button><button data-ik="zu" aria-label="Linha de cima">▲</button><button data-ik="zd" aria-label="Linha de baixo">▼</button><button data-ik="zn">↵<span> Nova linha</span></button><span class="gr"></span><button data-ik="zm" aria-label="Menos ampliação">−</button><button data-ik="zp" aria-label="Mais ampliação">+</button><button data-ik="z">Fechar</button></div><div class="izc"><div class="ivu"><div id="izp" class="leafp"></div></div><canvas id="izc" style="height:'+IZ.H+'px"></canvas><canvas id="izo" style="height:'+IZ.H+'px"></canvas></div></div>';
/* traço: pontos suavizados (Catmull-Rom) e contorno preenchido de largura variável, montado uma vez em unidades da página (Path2D) e reaproveitado em qualquer zoom */
/* v78: tira o tremor fino da ponta (menor que ~0,1 mm), que no zoom alto deixava o traço serrilhado; pontos espaçados (zoom normal) não mudam */
function inkDen(p){const N=p.length;if(N<4)return p;const S=new Float64Array(N);for(let i=1;i<N;i++)S[i]=S[i-1]+Math.hypot(p[i][0]-p[i-1][0],p[i][1]-p[i-1][1]);const sg=.8,W=2.2,o=[p[0]];
  for(let i=1;i<N-1;i++){let x=0,y=0,z=0,t=0;const e=Math.min(1,Math.min(S[i],S[N-1]-S[i])/W);for(let j=i;j>=0&&S[i]-S[j]<=W;j--){const d=S[i]-S[j],w=Math.exp(-d*d/(2*sg*sg));x+=p[j][0]*w;y+=p[j][1]*w;z+=p[j][2]*w;t+=w}for(let j=i+1;j<N&&S[j]-S[i]<=W;j++){const d=S[j]-S[i],w=Math.exp(-d*d/(2*sg*sg));x+=p[j][0]*w;y+=p[j][1]*w;z+=p[j][2]*w;t+=w}
    o.push([p[i][0]+(x/t-p[i][0])*e,p[i][1]+(y/t-p[i][1])*e,z/t])}o.push(p[N-1]);return o}
function inkSmooth(p){p=inkDen(p);if(p.length<3)return p;const o=[p[0]];for(let i=0;i<p.length-1;i++){const a=p[i-1]||p[i],b=p[i],c=p[i+1],d=p[i+2]||c,L=Math.hypot(c[0]-b[0],c[1]-b[1]),n=Math.min(24,Math.floor(L/.45));
  for(let j=1;j<=n;j++){const t=j/(n+1),t2=t*t,t3=t2*t,f=(q,r,s,u)=>.5*(2*r+(-q+s)*t+(2*q-5*r+4*s-u)*t2+(-q+3*r-3*s+u)*t3);o.push([f(a[0],b[0],c[0],d[0]),f(a[1],b[1],c[1],d[1]),b[2]+(c[2]-b[2])*t])}o.push(c)}return o}
function inkW(k,p){const w=k.w||(IPY[k.y]||IPY.f).w[k.s]||2.5;return k.y==='b'?w*(.88+.12*p):k.y==='r'?w*(.18+1.7*Math.pow(p,1.25)):w*(.62+.55*p)}
/* v80: pedaços cortados pela borracha já guardam a curva suavizada; suavizar de novo (Catmull-Rom com pontos de espaçamento desigual) criava pontas que saíam do traço */
function inkPre(k){return!!(k.n&&!k.lv)}
function inkGeo(k,live){if(k.t==='t'){txGeo(k);return null}const p=inkPre(k)?k.pts:inkSmooth(k.pts),P=new Path2D(),N=p.length;let x0=1e9,y0=1e9,x1=-1e9,y1=-1e9;const bb=(x,y,m)=>{if(x-m<x0)x0=x-m;if(y-m<y0)y0=y-m;if(x+m>x1)x1=x+m;if(y+m>y1)y1=y+m};
  if(k.t==='h'){const m=IHW[k.s]/2;P.moveTo(p[0][0],p[0][1]);if(N===1)P.lineTo(p[0][0]+.1,p[0][1]);p.forEach(q=>{P.lineTo(q[0],q[1]);bb(q[0],q[1],m)})}
  else{const r=new Float64Array(N),nf=k.n||0;let pe=p[0][2];for(let i=0;i<N;i++){pe=i?pe*.75+p[i][2]*.25:p[i][2];r[i]=Math.max(.28,inkW(k,pe)/2)}
    if(k.y!=='b'&&N>6){const n=Math.min(10,Math.floor(N/4));for(let i=0;i<n;i++){const f=.4+.6*Math.sin(i/n*Math.PI/2);if(!(nf&1))r[i]*=f;if(!(nf&2))r[N-1-i]*=Math.max(f,.55)}}
    /* v72: contorno em faixas (poucos subcaminhos) com normais por ponto; círculos só nas pontas e nas curvas fechadas, em vez de um círculo por ponto */
    const nx=new Float64Array(N),ny=new Float64Array(N);let lx=0,ly=-1,got=0;
    for(let i=0;i<N;i++){const a=p[i>0?i-1:i],b=p[i<N-1?i+1:i],tx=b[0]-a[0],ty=b[1]-a[1],L=Math.hypot(tx,ty);if(L>1e-6){lx=-ty/L;ly=tx/L;if(!got){got=1;for(let j=0;j<i;j++){nx[j]=lx;ny[j]=ly}}}nx[i]=lx;ny[i]=ly;bb(p[i][0],p[i][1],r[i])}
    const cap=i=>{const x=p[i][0],y=p[i][1];P.moveTo(x+r[i],y);P.arc(x,y,r[i],0,6.2832)};
    const run=(a,b)=>{if(b<=a)return;const Q=[];for(let i=a;i<=b;i++)Q.push(p[i][0]+nx[i]*r[i],p[i][1]+ny[i]*r[i]);for(let i=b;i>=a;i--)Q.push(p[i][0]-nx[i]*r[i],p[i][1]-ny[i]*r[i]);
      let A=0;const m=Q.length;for(let j=0;j<m;j+=2){const u=(j+2)%m;A+=Q[j]*Q[u+1]-Q[u]*Q[j+1]}
      if(A<0){P.moveTo(Q[m-2],Q[m-1]);for(let j=m-4;j>=0;j-=2)P.lineTo(Q[j],Q[j+1])}else{P.moveTo(Q[0],Q[1]);for(let j=2;j<m;j+=2)P.lineTo(Q[j],Q[j+1])}P.closePath()};
    cap(0);if(N>1)cap(N-1);let s0=0,tu=0;
    for(let i=1;i<N-1;i++){const ax=p[i][0]-p[i-1][0],ay=p[i][1]-p[i-1][1],bx=p[i+1][0]-p[i][0],by=p[i+1][1]-p[i][1],la=Math.hypot(ax,ay),lb=Math.hypot(bx,by);if(la<1e-6||lb<1e-6)continue;
      const an=Math.acos(Math.max(-1,Math.min(1,(ax*bx+ay*by)/(la*lb))));
      if(an>.5||r[i]*an>.8*Math.min(la,lb)){run(s0,i);cap(i);s0=i;tu=0}else{tu+=an;if(tu>.8||i-s0>=48){run(s0,i);s0=i;tu=0}}}
    run(s0,N-1)}
  if(!live){k._pp=k.pts;k._ph=P;k._bb=[x0,y0,x1,y1]}else k._lb=[x0,y0,x1,y1];return P}
function inkBBox(k){if(k._pp!==k.pts||!k._bb)inkGeo(k);return k._bb}
/* v79: marca-texto numa camada própria, aplicada de uma vez com transparência: onde passa duas vezes (ou a ponta encosta e volta) não fica mais escuro */
let IHLC=null;
export function inkHL(g,hs,R){if(!hs.length)return;const c=g.canvas;if(!IHLC)IHLC=document.createElement('canvas');if(IHLC.width<c.width||IHLC.height<c.height){IHLC.width=Math.max(IHLC.width,c.width);IHLC.height=Math.max(IHLC.height,c.height)}
  const x=Math.max(0,Math.floor(R[0])),y=Math.max(0,Math.floor(R[1])),w=Math.min(c.width,Math.ceil(R[0]+R[2]))-x,h=Math.min(c.height,Math.ceil(R[1]+R[3]))-y;if(w<=0||h<=0)return;const l=IHLC.getContext('2d');
  l.setTransform(1,0,0,1,0,0);l.clearRect(x,y,w,h);l.save();l.beginPath();l.rect(x,y,w,h);l.clip();l.setTransform(g.getTransform());l.lineCap='round';l.lineJoin='round';
  hs.forEach(k=>{const P=k._pp===k.pts&&k._ph?k._ph:inkGeo(k);l.strokeStyle=typeof k.c==='string'?k.c:HLS[k.c]||HLS[0];l.lineWidth=IHW[k.s];l.stroke(P)});l.restore();
  g.save();g.setTransform(1,0,0,1,0,0);g.globalAlpha=.35;g.drawImage(IHLC,x,y,w,h,x,y,w,h);g.restore()}
export function inkStroke(g,k,sc,live){if(!k.pts||!k.pts.length)return;if(k.t==='t')return txDraw(g,k,sc);const P=live?inkGeo(k,1):(k._pp===k.pts&&k._ph?k._ph:inkGeo(k));g.save();if(sc!==1)g.scale(sc,sc);
  if(k.t==='h'){g.globalAlpha=.35;g.lineCap='round';g.lineJoin='round';g.strokeStyle=typeof k.c==='string'?k.c:HLS[k.c]||HLS[0];g.lineWidth=IHW[k.s];g.stroke(P)}else{g.fillStyle=inkCol(k.c);g.fill(P,'nonzero')}g.restore()}
function inkBind(){if(!IK.pages)return;const c=document.getElementById('ivc');if(!c)return;
  if(!c._b){c._b=1;c.addEventListener('pointerdown',ivDown);c.addEventListener('pointermove',ivMoveH);c.addEventListener('pointerup',ivUpH);c.addEventListener('pointercancel',ivUpH);c.addEventListener('wheel',ivWheel,{passive:false});['touchstart','touchmove','touchend','touchcancel'].forEach(t=>c.addEventListener(t,ivTouch,{passive:false}));c.addEventListener('contextmenu',e=>e.preventDefault())}
  ivLayout();const zc=document.getElementById('izc');
  if(zc&&INKDEV){if(!IK.zr||IK.zr.i>=IK.pages.length)izInit(ivCur());izBind();if(!zc._b){zc._b=1;zc.addEventListener('touchstart',e=>{if(e.cancelable)e.preventDefault()},{passive:false});zc.addEventListener('pointerdown',izDown);zc.addEventListener('pointermove',inkMove);zc.addEventListener('pointerup',inkUp);zc.addEventListener('pointercancel',inkUp)}izPaint();ivReq();ivShow()}}
function inkMove(e){const d=IKD;if(!d||e.pointerId!==d.id)return;d.tm=performance.now();e.preventDefault();let evs=[];try{evs=e.getCoalescedEvents?e.getCoalescedEvents():[]}catch(_){}if(!evs.length)evs=[e];
  if(d.l){inkLassoMove(d,d.mp(e));return}
  for(const ev of evs){const p=d.mp(ev);if(d.e){const l=d.lp,st=IK.em==='p'?Math.min(6,(IER[IK.es]||9)*.6):6,n=Math.max(1,Math.ceil(Math.hypot(p[0]-l[0],p[1]-l[1])/st));for(let j=1;j<=n;j++)inkErase(d,[l[0]+(p[0]-l[0])*j/n,l[1]+(p[1]-l[1])*j/n]);d.lp=p;continue}
    if(d.k.t==='h'&&IK.ha){const l=(d.hp||(d.hp=[d.k.pts[0]]))[d.hp.length-1];if(Math.abs(p[0]-l[0])+Math.abs(p[1]-l[1])>=.15)d.hp.push(p);continue}
    const q=inkF(d,p,ev.timeStamp||performance.now());const l=d.k.pts[d.k.pts.length-1];if(Math.abs(q[0]-l[0])+Math.abs(q[1]-l[1])<.15){l[2]=Math.max(l[2],q[2]);continue}d.k.pts.push(q)}
  if(d.e){if(IK.em==='p')inkEcur(d,d.lp);return}if(d.hp){d.k.pts=hAssist(d);if(!d.raf)d.raf=requestAnimationFrame(inkLive);return}let pv=[];try{pv=e.getPredictedEvents?e.getPredictedEvents():[]}catch(_){}d.pr=pv.slice(0,2).map(ev=>d.mp(ev));if(!d.raf)d.raf=requestAnimationFrame(inkLive)}
function inkLive(){const d=IKD;if(!d||d.e||d.l||d.zb)return;d.raf=0;if(!d.ov)return;const o=d.ov,g=o.getContext('2d'),D=ivD(),K=d.k,n=K.pts.length;
  let s,ox,oy;if(d.z){s=IZ.Z;ox=-IK.zr.x*s;oy=-IK.zr.y*s}else{s=IV.s;ox=-IV.x*s;oy=(ivTop(d.i)-IV.y)*s}
  /* v72: a parte já estável do traço vai para uma camada guardada; a cada quadro só a ponta é recalculada */
  if(K.t!=='h'&&n-(d.dn||0)>28){if(!d.bc){d.bc=document.createElement('canvas');d.bc.width=o.width;d.bc.height=o.height;d.dn=0}const a=Math.max(0,d.dn-3),b=n-10,q=d.bc.getContext('2d');
    q.setTransform(D*s,0,0,D*s,D*ox,D*oy);inkStroke(q,{t:K.t,c:K.c,s:K.s,y:K.y,w:K.w,lv:1,n:(d.dn?1:0)|2,pts:K.pts.slice(a,b+1)},1,1);d.dn=b}
  g.setTransform(1,0,0,1,0,0);g.clearRect(0,0,o.width,o.height);if(d.bc)g.drawImage(d.bc,0,0);g.setTransform(D*s,0,0,D*s,D*ox,D*oy);
  const tail=d.bc?K.pts.slice(Math.max(0,d.dn-3)):K.pts;inkStroke(g,{t:K.t,c:K.c,s:K.s,y:K.y,w:K.w,lv:1,n:d.bc?1:0,pts:d.pr.length?tail.concat(d.pr):tail},1,1)}
function inkUp(e){const d=IKD;if(!d||e.pointerId!==d.id)return;IKD=null;if(d.raf)cancelAnimationFrame(d.raf);if(d.l){inkLassoUp(d);return}
  if(!d.e&&d.f&&d.raw){const l=d.k.pts[d.k.pts.length-1],a=d.raw;if(Math.hypot(a[0]-l[0],a[1]-l[1])>.3)d.k.pts.push([a[0],a[1],l[2]])}
  if(d.e){inkEcur(d,null);if(d.cut){IK.undo.push({i:d.i,pgs:[d.pg0,IK.pages[d.i].slice()]});IK.redo=[];inkSave();inkTbRef()}else if(d.del.length){IK.undo.push({i:d.i,del:d.del});IK.redo=[];inkSave();inkTbRef()}ivNow();return}
  if(d.hp)d.k.pts=hAssist(d,1);
  if(d.k.t==='h'){let L=0;const q=d.k.pts;for(let i=1;i<q.length;i++)L+=Math.hypot(q[i][0]-q[i-1][0],q[i][1]-q[i-1][1]);if(L<3){if(d.ov){const g=d.ov.getContext('2d');g.setTransform(1,0,0,1,0,0);g.clearRect(0,0,d.ov.width,d.ov.height)}return}}
  IK.pages[d.i].push(d.k);IK.undo.push({i:d.i,add:d.k});IK.redo=[];ivDirty(d.i,inkBBox(d.k));
  if(d.ov){const g=d.ov.getContext('2d');g.setTransform(1,0,0,1,0,0);g.clearRect(0,0,d.ov.width,d.ov.height)}d.bc=null;
  if(d.z){izPaint();izAdv(d.k)}ivNow();inkSave();inkTbRef()}
function inkErase(d,p){if(IK.em==='p')return inkEraseP(d,p);const pg=IK.pages[d.i];let hit=0;for(let j=pg.length-1;j>=0;j--){const k=pg[j];if(k.t==='t'){const b=inkBBox(k);if(p[0]>b[0]&&p[0]<b[2]&&p[1]>b[1]&&p[1]<b[3]){d.del.push([j,k]);pg.splice(j,1);ivDirty(d.i,b);hit=1}continue}const rr=8+(k.t==='h'?IHW[k.s]/2:inkW(k,1)/2),b=inkBBox(k);if(p[0]<b[0]-8||p[0]>b[2]+8||p[1]<b[1]-8||p[1]>b[3]+8)continue;if(k.pts.some(q=>Math.abs(q[0]-p[0])<rr&&Math.abs(q[1]-p[1])<rr)){d.del.push([j,k]);pg.splice(j,1);ivDirty(d.i,b);hit=1}}if(hit&&IK.zw)izPaint()}
function inkUndo(){const o=IK.undo.pop();if(!o)return 0;const pg=IK.pages[o.i];inkSelClear();if(o.tr)o.tr.forEach(([k,a])=>{k.pts=a});else if(o.col)o.col.forEach(([k,a])=>{k.c=a});else if(o.addm)o.addm.forEach(k=>{const j=pg.indexOf(k);if(j>=0)pg.splice(j,1)});else if(o.add){const j=pg.lastIndexOf(o.add);if(j>=0)pg.splice(j,1)}else if(o.del)o.del.slice().reverse().forEach(([j,k])=>pg.splice(j,0,k));else if(o.pg)IK.pages.splice(o.i,1);else if(o.pgs)IK.pages[o.i]=o.pgs[0].slice();IK.redo.push(o);inkSave();return o}
function inkRedo(){const o=IK.redo.pop();if(!o)return 0;inkSelClear();if(o.pg)IK.pages.splice(o.i,0,[]);else if(o.pgs)IK.pages[o.i]=o.pgs[1].slice();else{const pg=IK.pages[o.i];if(o.tr)o.tr.forEach(k=>{k[0].pts=k[2]});else if(o.col)o.col.forEach(k=>{k[0].c=k[2]});else if(o.addm)o.addm.forEach(k=>pg.push(k));else if(o.add)pg.push(o.add);else if(o.del)o.del.forEach(([,k])=>{const x=pg.indexOf(k);if(x>=0)pg.splice(x,1)})}IK.undo.push(o);inkSave();return o}
document.addEventListener('click',e=>{const b=e.target.closest('[data-ik]');if(!b||!IK.pages)return;const k=b.dataset.ik,v=b.dataset.v;if(TX&&k!=='pzm'&&k!=='pzp'&&k!=='pz1'&&k!=='bg')txEnd(1);
  if(k==='t'){IK.pop=v==='p'&&IK.t==='p'&&IK.pop!=='y'?'y':'';if(v!=='l')inkSelClear();IK.t=v;const n=document.getElementById('nst');if(n)n.textContent=inkHint()}
  else if(k==='lx'){inkSelAct(v);return}
  else if(k==='sm'){IK.sm=+v;try{localStorage.setItem('cad.inksm',v)}catch(e){}inkTbRef();return}
  else if(k==='pzm'||k==='pzp'||k==='pz1'){inkZoom(k==='pz1'?1:IV.z*(k==='pzp'?1.25:.8));return}
  else if(k==='z'){IK.zw=IK.zw?0:1;IK.pop='';if(IK.zw){inkSelClear();if(IK.zr&&IK.zr.i!==ivCur())IK.zr=null}else IV.ph=0;build();return}
  else if(k==='zm'||k==='zp'){IZ.W=Math.max(110,Math.min(700,IZ.W*(k==='zp'?.8:1.25)));izGeo();izClamp();izSave();izPaint();ivReq();ivShow();return}
  else if(k==='zl'||k==='zr'||k==='zu'||k==='zd'||k==='zn'){const z=IK.zr;if(!z)return;if(k==='zl')z.x-=IZ.W*.5;else if(k==='zr')z.x+=IZ.W*.5;else if(k==='zu')z.y-=ILS;else if(k==='zd')z.y+=ILS;else{izNL(1);izPaint();ivReq();return}izClamp();izPaint();ivReq();ivShow();return}
  else if(k==='y'){IK.y=v;IK.pop=''}
  else if(k==='c'){const i=+v,h=IK.t==='h',c=(h?IK.hfav:IK.fav)[i];if(h){if(IK.hfi===i&&IK.hc===c){IK.pop=IK.pop==='c'?'':'c';inkTbRef();return}IK.hfi=i;IK.hc=c}else{if(IK.fi===i&&String(IK.c)===String(c)){IK.pop=IK.pop==='c'?'':'c';inkTbRef();return}IK.fi=i;IK.c=c}}
  else if(k==='pc'){IK.pop=IK.pop==='c'?'':'c';inkTbRef();return}
  else if(k==='pk'){inkSetCol(v==='0'?0:v);inkTbRef();return}
  else if(k==='s'){if(IK.t==='h')IK.hs=+v;else{if(IK.s===+v){IK.pop=IK.pop==='w'?'':'w';inkTbRef();return}IK.s=+v}}
  else if(k==='ha'){IK.ha=!IK.ha;try{localStorage.setItem('cad.inkha',IK.ha?'1':'0')}catch(e){}}
  else if(k==='em'){IK.em=v;try{localStorage.setItem('cad.inkem',v)}catch(e){}}
  else if(k==='es'){IK.es=+v;try{localStorage.setItem('cad.inkes',v)}catch(e){}}
  else if(k==='wm'||k==='wp'){inkWSet(IK.wfav[IK.s]+(k==='wp'?.05:-.05));return}
  else if(k==='f'){IK.f=v!=null?+v:IK.f?0:1;const n=document.getElementById('nst');if(n)n.textContent=inkHint()}
  else if(k==='bg'){IK.pop=IK.pop==='g'?'':'g';inkTbRef();return}
  else if(k==='u'||k==='r'){const o=k==='u'?inkUndo():inkRedo();if(!o)return;ivReq();if(IK.zw)izPaint()}
  if(k!=='t'&&k!=='y')IK.pop='';inkTbRef()});
addEventListener('resize',()=>{if(document.getElementById('ivp'))ivLayout()});
document.addEventListener('pointerdown',e=>{if(IK.pop&&!e.target.closest('#itb')){IK.pop='';inkTbRef()}},true);
// ---------------------------------------------------------------- typed words among the ink: what was written by hand, passed to a letter of the notebook
// "T;colour;letter;c or l;0 or 1 (bold);height of a line in letters:x0,y0,x1,y1:words". It is moved, stretched, coloured and undone like any stroke,
// for its box is kept as points: two corners, and six more along the middle so that the lasso finds it.
const TXB = 0.76, TXF = "Permanent Marker";                  // TXB: how far down its line the letters stand
const txBox = (x0, y0, x1, y1) => [[x0, y0, 0.5], [x1, y1, 0.5], ...[0.1, 0.26, 0.42, 0.58, 0.74, 0.9].map((t) => [x0 + (x1 - x0) * t, (y0 + y1) / 2, 0.5])];
const txEnc = (k) => ["T", k.c, k.f, k.al, k.b ? 1 : 0, +k.lh.toFixed(3)].join(";") + ":" + [...k.pts[0].slice(0, 2), ...k.pts[1].slice(0, 2)].map((v) => +v.toFixed(1)).join(",") + ":" + encodeURIComponent(k.tx);
function txDec(s) {
  const m = /^T;([^;]*);([\w ]{1,40});([cl]);([01]);([\d.]+):([-\d.]+),([-\d.]+),([-\d.]+),([-\d.]+):(.*)$/.exec(s); if (!m) return null;
  let tx; try { tx = decodeURIComponent(m[10]); } catch { return null; } const q = m.slice(6, 10).map(Number); if (!tx || q.some(isNaN)) return null;
  return { t: "t", c: /^#[0-9a-f]{6}$/i.test(m[1]) ? m[1] : +m[1] || 0, s: 0, y: "", f: m[2], al: m[3], b: +m[4], lh: +m[5] || 1.25, tx, pts: txBox(...q) };
}
const txAt = (i, x, y) => IK.pages[i].slice().reverse().find((k) => { const b = k.t === "t" && inkBBox(k); return b && x >= b[0] - 6 && x <= b[2] + 6 && y >= b[1] - 6 && y <= b[3] + 6; });
const txFont = (k, z) => `${k.b ? 700 : 400} ${z}px "${k.f}", "Mansalva", cursive`;
const txSize = (k) => (k.pts[1][1] - k.pts[0][1]) / (k.tx.split("\n").length * k.lh);
function txGeo(k) { k._pp = k.pts; k._ph = null; k._bb = [k.pts[0][0], k.pts[0][1], k.pts[1][0], k.pts[1][1]]; }
function txDraw(g, k, sc) {
  const [x0, y0, x1] = inkBBox(k), z = txSize(k), T = k.tx.split("\n"); g.save(); if (sc !== 1) g.scale(sc, sc);
  g.translate(k.al === "c" ? (x0 + x1) / 2 : x0, y0); g.scale(z / 100, z / 100); g.font = txFont(k, 100); g.fillStyle = inkCol(k.c); g.textAlign = k.al === "c" ? "center" : "left"; g.textBaseline = "alphabetic";
  T.forEach((t, j) => g.fillText(t, 0, (j + TXB) * k.lh * 100)); g.restore();
}
// The letters have to be here before a canvas can use them. True when they are; otherwise again() is called once they come.
const txHave = (k) => document.fonts.check(txFont(k, 40), k.tx);
export const inkFonts = (ks) => Promise.all(ks.map((k) => (typeof k === "string" ? (k[0] === "T" ? txDec(k) : null) : k.t === "t" ? k : null)).filter(Boolean).map((k) => document.fonts.load(txFont(k, 40), k.tx || "Aãg").catch(() => {})));
function later(c, all, again) { const w = (c._w8 = {}), miss = all.filter((k) => k.t === "t" && !txHave(k)); if (miss.length) inkFonts(miss).then(() => { if (c._w8 === w && c.width) again(); }); }

let TX = null;                                               // the words being passed: { i, k, pg0, gone, src, z, base, x, was }
const mem = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const txWarm = () => { if (mem("cad.leitor", 0)) import("./hand.js").then((h) => h.wake()).catch(() => {}); };       // once it has been used on this device
let ruler = null;
function txWide(k, t) { ruler ||= document.createElement("canvas").getContext("2d"); ruler.font = txFont(k, 100); return ruler.measureText(t).width / 100; }
function txSet() {                                           // the words as they now are, laid in their place on the page
  const { k, i } = TX, src = TX.src.replace(/[ \t]+/g, " ").replace(/^\s+|\s+$/g, ""), pg = TX.pg0.filter((q) => !TX.gone.includes(q));
  if (!src) { IK.pages[i] = TX.pg0.slice(); ivReq(); return; }
  const room = k.al === "c" ? 2 * Math.min(TX.x - 20, IW - 20 - TX.x) : IW - 20 - TX.x, lines = src.split("\n").map((l) => l.trim());
  if (!TX.own) { const w = Math.max(...lines.map((l) => txWide(k, l)), 0.1); TX.z = Math.max(TX.gap * 0.42, Math.min(TX.gap * 0.95, TX.w / w, room / w)); }
  const out = []; for (const l of lines) { let cur = ""; for (const w of l.split(" ")) { const n = cur ? cur + " " + w : w; if (cur && txWide(k, n) * TX.z > room) { out.push(cur); cur = w; } else cur = n; } out.push(cur); }
  k.tx = out.join("\n"); k.lh = TX.pitch && TX.pitch > TX.z * 0.95 ? TX.pitch / TX.z : 1.25;
  const w = Math.max(...out.map((l) => txWide(k, l)), 0.1) * TX.z, y0 = TX.base - TXB * k.lh * TX.z, x0 = k.al === "c" ? TX.x - w / 2 : TX.x; k.pts = txBox(x0, y0, x0 + w, y0 + out.length * k.lh * TX.z);
  IK.pages[i] = [...pg, k]; ivReq();
}
async function txOpen() {
  if (!ISEL || TX) return; const i = ISEL.i, sel = ISEL.ks, was = sel.length === 1 && sel[0].t === "t" ? sel[0] : null, keep = mem("cad.inktx", {}), H = await import("./hand.js").catch(() => null);
  if (!IK.pages || TX || !ISEL) return; const pens = was ? [was] : sel.filter((k) => k.t === "p"); let lines = null;
  if (was) { const b = inkBBox(was), z = txSize(was); TX = { k: { ...was }, src: was.tx, z, own: true, pitch: was.lh * z, base: b[1] + TXB * was.lh * z, x: was.al === "c" ? (b[0] + b[2]) / 2 : b[0], xs: [b[0], b[2]], gap: ILS, w: b[2] - b[0] }; }
  else {
    if (!H) return api.say("Não consegui abrir o leitor. Tente de novo com internet."); lines = H.lay(pens, ILS); const x0 = Math.min(...lines.map((l) => l.x0)), x1 = Math.max(...lines.map((l) => l.x1)), n = lines.length, sd = (v) => Math.max(...v) - Math.min(...v), mid = n > 1 && sd(lines.map((l) => l.x0 + l.x1)) / 2 < sd(lines.map((l) => l.x0));
    let pitch = n > 1 ? (lines[n - 1].base - lines[0].base) / (n - 1) : 0; const by = Math.round(pitch / ILS) || 1; if (pitch && Math.abs(pitch - by * ILS) < ILS * 0.25) pitch = by * ILS;
    const tally = {}; for (const k of pens) tally[k.c] = (tally[k.c] || 0) + k.pts.length; const c = Object.entries(tally).sort((a, b) => b[1] - a[1])[0][0];
    TX = { k: { t: "t", c: c[0] === "#" ? c : +c, s: 0, y: "", f: keep.f || TXF, b: keep.b ? 1 : 0, al: mid ? "c" : "l", lh: 1.25, tx: "", pts: txBox(x0, 0, x1, 1) }, src: "", z: 0, pitch, base: lines[0].base, x: mid ? (x0 + x1) / 2 : x0, xs: [x0, x1], gap: lines.gap, w: x1 - x0 };
  }
  const me = Object.assign(TX, { i, pg0: IK.pages[i].slice(), gone: pens, sel }), bb = inkBB(sel); ISEL = null; document.querySelector("#ivp .isb")?.remove(); if (IK.pop) { IK.pop = ""; inkTbRef(); }
  const box = make("div", "itx"), see = make("canvas", "itxv"), area = make("textarea"), row = make("div", "itxr"), note = make("div", "itxn"), but = (t, fn, cls = "", l = "") => { const b = make("button", cls, t); b.type = "button"; if (l) { b.setAttribute("aria-label", l); b.title = l; } b.onclick = fn; return b; };
  area.rows = Math.min(3, Math.max(1, (was ? was.tx.split("\n") : lines).length)); area.value = me.src; area.lang = "pt-BR"; area.spellcheck = true; area.autocapitalize = "sentences"; area.setAttribute("aria-label", "Texto");
  area.oninput = () => { me.typed = true; me.src = area.value; txSet(); ok.disabled = !area.value.trim(); };
  const faces = api.letters((f) => { me.k.f = f; inkFonts([me.k]).then(() => { if (TX === me) txSet(); }); }, () => me.k.f), bold = but("Negrito", () => { me.k.b = me.k.b ? 0 : 1; light(); inkFonts([me.k]).then(() => { if (TX === me) txSet(); }); }), mid = but("Centralizar", () => { const b = me.k.tx ? inkBBox(me.k) : [me.xs[0], 0, me.xs[1]]; me.k.al = me.k.al === "c" ? "l" : "c"; me.x = me.k.al === "c" ? (b[0] + b[2]) / 2 : b[0]; light(); txSet(); });
  const size = (f) => { if (!me.src.trim()) return; me.own = true; me.z = Math.max(12, Math.min(200, me.z * f)); if (me.pitch && me.pitch < me.z * 0.95) me.pitch = 0; txSet(); }, light = () => { bold.setAttribute("aria-pressed", !!me.k.b); mid.setAttribute("aria-pressed", me.k.al === "c"); };
  const ok = but("usar", () => txEnd(1), "main"); ok.disabled = !me.src; row.append(but("A−", () => size(1 / 1.1), "", "Letra menor"), but("A+", () => size(1.1), "", "Letra maior"), bold, mid, make("span", "gr"), but("cancelar", () => txEnd(0)), ok); light();
  box.append(...(was ? [] : [see]), area, note, faces, row); note.hidden = true; for (const n of ["pointerdown", "touchstart", "touchmove", "wheel"]) box.addEventListener(n, (e) => e.stopPropagation(), { passive: true });
  $("ivp").append(box); faces.querySelector('[aria-pressed="true"]')?.scrollIntoView({ block: "nearest", inline: "center" });
  if (!was) { const w = bb[2] - bb[0], h = bb[3] - bb[1], s = Math.min(2 * 640 / w, 2 * 96 / h, 2), all = pens; see.width = Math.round(w * s); see.height = Math.round(h * s); const g = see.getContext("2d"); g.setTransform(s, 0, 0, s, -bb[0] * s, -bb[1] * s); for (const k of all) inkStroke(g, k, 1); }
  const place = () => { if (TX !== me) return; const v = visualViewport, up = v ? Math.max(0, innerHeight - v.height - v.offsetTop) : 0; box.style.bottom = up + "px"; IV.ph = box.offsetHeight + up; const s = IV.s, T = (ivTop(i) + bb[1] - IV.y) * s, B = T + (bb[3] - bb[1]) * s, room = IV.h - IV.ph; if (T < 8 || B > room - 8) { IV.y = ivTop(i) + bb[1] - Math.max(8, (room - (B - T)) / 2) / s; ivClamp(); ivCam(); } };
  me.off = () => { visualViewport?.removeEventListener("resize", place); visualViewport?.removeEventListener("scroll", place); box.remove(); IV.ph = 0; }; visualViewport?.addEventListener("resize", place); visualViewport?.addEventListener("scroll", place); place(); ivReq();
  inkFonts([me.k]).then(() => { if (TX === me && me.src) txSet(); });
  if (was) return;
  note.hidden = false; note.textContent = mem("cad.leitor", 0) ? "Lendo a sua letra…" : "Preparando a leitura. Só na primeira vez neste aparelho, cerca de 20 MB…"; place();
  try {
    const [t] = await Promise.all([H.read(lines, api.words()), inkFonts([me.k])]); try { localStorage.setItem("cad.leitor", "1"); } catch { /* private */ }
    if (TX !== me) return; if (!me.typed && t) { me.src = area.value = t; ok.disabled = false; txSet(); } note.textContent = t ? "Confira com o que você escreveu e corrija aqui, se precisar." : "Não consegui ler. Escreva o texto aqui.";
  } catch (e) { console.warn(e); if (TX === me) note.textContent = "O leitor não abriu" + (navigator.onLine ? "" : " sem internet") + ". Escreva o texto aqui."; }
  place();
}
function txEnd(use) {
  const me = TX; if (!me) return; TX = null; me.off(); const now = IK.pages[me.i], k = now.at(-1), good = use && k === me.k && k.tx;
  if (!good) IK.pages[me.i] = me.pg0; else { IK.undo.push({ i: me.i, pgs: [me.pg0, now.slice()] }); IK.redo = []; try { localStorage.setItem("cad.inktx", JSON.stringify({ f: k.f, b: k.b })); } catch { /* private */ } inkSave(); }
  ISEL = null; inkTbRef(); ivClamp(); ivReq();
}

// ---------------------------------------------------------------- the ink on a page of the notebook, as it lies there
export function drawInk(c, k, w = 1100) {
  c.width = w; c.height = Math.round((w * IH) / IW);
  const g = c.getContext("2d"), all = k.map(inkDec).filter(Boolean); g.setTransform(w / IW, 0, 0, w / IW, 0, 0);
  inkHL(g, all.filter((x) => x.t === "h"), [0, 0, c.width, c.height]);
  for (const x of all) if (x.t !== "h") inkStroke(g, x, 1);
  later(c, all, () => drawInk(c, k, w));
}

// Only the part from (x, y), w by h in the page's own units, at s dots to the unit: the screen's own sharpness, however close the page is.
export function drawInkPart(c, k, x, y, w, h, s) {
  c.width = Math.round(w * s); c.height = Math.round(h * s);
  const g = c.getContext("2d"), all = k.map(inkDec).filter(Boolean).filter((q) => { const b = inkBBox(q); return b[2] > x && b[0] < x + w && b[3] > y && b[1] < y + h; });
  g.setTransform(s, 0, 0, s, -x * s, -y * s); inkHL(g, all.filter((q) => q.t === "h"), [0, 0, c.width, c.height]);
  for (const q of all) if (q.t !== "h") inkStroke(g, q, 1);
  later(c, all, () => drawInkPart(c, k, x, y, w, h, s));
}

// ---------------------------------------------------------------- the page brought close, to write on
// What is typed and stuck on the page lies under the ink, as a copy that moves with the camera.
const U = 1000 / 34.495, box = $("ink");
let api = null, at = 0, leaf = null;
export const initInk = (a) => { api = a; };
export const inking = () => !!IK.pages;
function under(id, x, y, s) { const e = document.getElementById(id); if (e) e.style.transform = `translate(${x}px, ${y}px) scale(${s})`; }
function inkSave() { if (IK.pages) api.save(at, IK.pages[0].map(encOf)); }
function inkOpen(k) { ISEL = null; IK.zr = null; IK.undo = []; IK.redo = []; IK.pop = ""; IK.pages = [k.map(inkDec).filter(Boolean)]; const pg = IK.pages, miss = pg[0].filter((q) => q.t === "t" && !txHave(q)); if (miss.length) inkFonts(miss).then(() => { if (IK.pages === pg) { ivReq(); if (IK.zw) izPaint(); } }); }
const eye = new ResizeObserver(() => { const v = $("ivp"); if (v && IK.pages && !IKD && (v.clientWidth !== IV.w || Math.max(200, v.clientHeight) !== IV.h)) ivLayout(); });      // the tools may take one line more or less: the page is laid out again, or the pen would write beside its tip
function build() {
  const top = make("div", "itop"), done = make("button", "idone", "pronto"), nav = make("div", "inav"), tb = make("div", "itb"), v = make("div", "ivp" + (IK.zw ? " zw" : ""));
  const go = (d) => { const b = make("button", "", d < 0 ? "‹" : "›"); b.type = "button"; b.setAttribute("aria-label", d < 0 ? "Página anterior" : "Próxima página"); b.disabled = !api.has(at + d); b.onclick = () => step(d); return b; };
  done.type = "button"; done.onclick = closeInk; tb.id = "itb"; tb.innerHTML = inkTb(); v.id = "ivp";
  nav.append(go(-1), make("span", "", "pág. " + (at + 1)), go(1)); top.append(done, tb, nav);
  v.innerHTML = '<div class="ivu"><div id="ivl" class="leafp"></div></div><canvas id="ivc"></canvas><canvas id="ivo"></canvas><div class="ivst" id="nst">' + inkHint() + "</div>" + (IK.zw ? izHtml() : "");
  box.replaceChildren(top, v);
  for (const e of box.querySelectorAll(".leafp")) { const c = leaf.cloneNode(true); c.querySelectorAll(".ink, .flag").forEach((x) => x.remove()); c.querySelectorAll("[contenteditable]").forEach((x) => x.removeAttribute("contenteditable")); c.inert = true; e.dataset.rule = api.rule(); e.style.setProperty("--U", U + "px"); e.style.setProperty("--u", U + "px"); e.style.setProperty("--hand", api.hand()); e.append(c); }
  { const k = leaf.classList.contains("large") ? 0.74 : 1; ILS = 66.7 * k; ILO = 42.9 * k; }      // the lines of a large sheet lie closer
  HROW = null; inkBind(); eye.disconnect(); eye.observe(v);
}
function step(d) { if (IKD || !api.has(at + d)) return; txEnd(1); at += d; leaf = api.leaf(at); inkOpen(api.read(at)); IV.id = ""; IK.id = at; build(); }
export function openInk(i) {
  if (IK.pages) return;
  at = i; leaf = api.leaf(i); inkOpen(api.read(i)); IV.id = ""; IK.id = i; IK.zw = 0; IV.z = 1;
  ui.modal++; box.hidden = false; build(); document.body.classList.add("inking"); api.opened(true);
}
export function closeInk() {
  if (!IK.pages) return;
  txEnd(1); IKD = null; ISEL = null; cancelAnimationFrame(IVI); IK.pages = null; box.hidden = true; box.replaceChildren(); ui.modal--; document.body.classList.remove("inking"); api.opened(false, at);
}
export function freshInk(i, k) { if (IK.pages && i === at && !IKD && !same(k, (TX ? TX.pg0 : IK.pages[0]).map(encOf))) { txEnd(0); inkOpen(k); inkTbRef(); ivReq(); } }        // written on another device meanwhile
export const same = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
addEventListener("keydown", (e) => {
  if (!IK.pages) return;
  if (TX && (e.key === "Escape" || e.key.startsWith("Arrow") || e.target.closest?.(".itx"))) { e.stopImmediatePropagation(); if (e.key === "Escape") txEnd(0); return; }
  const mod = e.metaKey || e.ctrlKey, k = e.key.toLowerCase();
  if (k === "escape") { e.stopImmediatePropagation(); closeInk(); }
  else if (mod && (k === "z" || k === "y")) { e.preventDefault(); e.stopImmediatePropagation(); box.querySelector(k === "y" || e.shiftKey ? '[data-ik="r"]' : '[data-ik="u"]')?.click(); }
  else if (!mod && (k === "arrowleft" || k === "arrowright")) { e.stopImmediatePropagation(); step(k === "arrowleft" ? -1 : 1); }
}, true);
