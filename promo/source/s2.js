import {THREE,C,at,G,M,ball,bell} from '/parts.js';
import * as E from '/engine.js';import {LOOK,SP,FACE,setting,sway,handAt,flight} from '/courtside.js';import {device,load} from '/device.js';
const {stage,actor,settle,idle,join,hop,hops,swing,keys,seg,ss,out,inn,io,back,spring,ring,cl,mix,rnd,turn,bubble,words}=E;
export const NEW='butter.jersey.dark.cap.dark.none.dark';
export default async()=>{
 await load('mine','ask','asked','filled');
 // ---- 2 and 3: everyone leaves, then the phone lands
 const A=stage({center:[0,1,0],radius:8,bg:'#f7e2ca'}),{trees,c:crt}=setting(A),P=[0,1,2].map(i=>actor(LOOK[i],{seed:i+1}));P.forEach(a=>A.s.add(a.root));const b=settle(ball(.17));A.s.add(b);
 const LAND=8,T1=10.75,T2=11.75;const ph=device({show:[[0,'mine'],[T1+.1,'ask','up'],[T2+.12,'asked','fade']],taps:[[T1,38,292,314,46],[T2,26,706,338,54]]});A.s.add(ph.g);
 const dust=[...Array(22)].map((_,i)=>{const m=settle(M(new THREE.SphereGeometry(.1+.12*rnd(i+40),18,12),i%3?C.cream:'#dcc3a6'));A.s.add(m);return m});const tb=settle(ball(.2));A.s.add(tb);
 const go=[[[-2.7,-.95],[-3.3,-1.8],[-4,-2.9],[-4.8,-4],[-5.8,-5],[-7,-6],[-8,-7]],[[-2.45,.95],[-3,1.9],[-3.7,3],[-4.4,4.1],[-5.4,5.2],[-6.6,6.2],[-7.6,7.4]],[[2.6,-.95],[2.2,-2.1],[1.3,-3.5],[.2,-5],[-1.1,-6.5],[-2.6,-8],[-4.2,-9.6]]];
 const a1=words('No game.|*No* *income.*',{t0:4.85,t1:7.55,size:150,y:330}),a2=words('Fixed in *two* *taps.*',{t0:8.55,t1:11.95,size:150,y:345});
 A.place=t=>{
  const push=ss(seg(t,8.9,10.4)),hit=t-LAND,sh=hit>0?.16*Math.exp(-6*hit):0;const az=.5+.05*(t-4.5)*(1-push)-.12*push;
  A.view([mix(.1,-.9,push)+sh*Math.sin(t*71),mix(1.55,3.12,push)+sh*Math.sin(t*83),mix(-.1,.0,push)],az,mix(mix(.72,.56,ss(seg(t,4.5,8))),.2,push),mix(21.5,13.1,push),30);
  const kick=hit>0?ring(hit,2.2,3.2):0;sway(trees,t,kick);crt.position.y=hit>0?-.16*ring(hit,3,7):0;
  P.forEach((a,i)=>{const h=hops(t,4.75+i*.22,go[i],.44,.3);let p=idle(t,i+1);p.sq+=h.sq-.1;p.head=[.4+(h.moving?.1*Math.sin(t*14):0),0,0];p.r[0]+=.45;a.pose({...p,x:h.x,z:h.z,y:h.y+.1-(Math.abs(h.z)>2.6||Math.abs(h.x)>4.55?.95:0)*1,ry:t<4.75+i*.22?FACE[i]:h.ry,show:t<8})});
  const rl=t-4.5,rx=2.4-4.3*(1-Math.exp(-.75*rl));b.position.set(hit>0?rx-hit*2.2:rx,.27+(hit>0?Math.max(0,3.2*hit-7*hit*hit):0),.35+.25*Math.sin(rl*.8));b.rotation.z=-rx/.17;b.visible=hit<.5;
  // the phone: falls, squashes, settles
  const f=LAND-t,fy=f>0?f*f*46+.0:0,q=hit>0?-.34*Math.exp(-7*hit)*Math.cos(hit*19):cl(f*1.2,0,.12);const face=Math.atan2(-Math.cos(.43),Math.sin(.43));
  ph.g.visible=f<.62;ph.g.position.set(-.9,2.52+fy+(hit>0?q*2.36:0)+.03*Math.sin(t*1.8)*cl(hit),0);ph.g.scale.set(1/Math.sqrt(1+q),1+q,1);ph.g.rotation.set(0,face+.05*Math.sin(t*1.1)*cl(hit),(hit>0?.1*ring(hit,1.6,4):.12*cl(f*3)));ph.draw(t);
  dust.forEach((m,i)=>{const u=hit;m.visible=u>0&&u<.9;if(!m.visible)return;const a=i/22*6.283,r=(1.5+1.6*rnd(i+3))*(1-Math.exp(-4*u));m.position.set(-.9+Math.cos(a)*r,.2+(1+1.6*rnd(i))*u-2.6*u*u*.9,Math.sin(a)*r);m.scale.setScalar(Math.max(.001,1.2*(1-u/.9)))});
  // the ball does the tapping
  const s1=ph.spot(195,315,.42),s2=ph.spot(195,733,.42);const away=[s1[0]-3,s1[1]+2.6,s1[2]+3.4];let k,p=away;tb.visible=t>T1-.6&&t<T2+.75;
  if(t<T1){k=seg(t,T1-.6,T1);p=mix(away,s1,inn(k)*.4+k*.6);p[1]+=1.2*k*(1-k)}else if(t<T2){k=(t-T1)/(T2-T1);p=mix(s1,s2,k);const n=[-Math.cos(.43),0,Math.sin(.43)],h=5.2*k*(1-k);p=[p[0]+n[0]*h*.7,p[1]+h*.75,p[2]+n[2]*h*.7]}else{k=(t-T2)/.75;p=mix(s2,[s2[0]-3.4,s2[1]-1.8,s2[2]-3.4],k);p[1]+=3*k*(1-k)}tb.position.set(...p);tb.rotation.set(t*6,t*4,t*5);
  const back1=ss(seg(t,8,8.35));A.sat=mix(mix(.62,.32,ss(seg(t,4.5,7.5))),1.06,back1);A.key=mix(2.2,2.95,back1);A.glow=.5*back1};
 A.over=t=>{a1(t);a2(t)};
 // ---- 4a: the regulars hear about it
 const Bs=stage({center:[0,1,0],radius:5,bg:'#dfe3b4',ground:0,shade:.4}),R=['sky.hoodie.cream.beanie.clay.round.sky',NEW,'blush.dress.wood.flowers.cream.none.wood'].map((l,i)=>actor(l,{seed:i+11}));R.forEach(a=>Bs.s.add(a.root));
 const bl=[0,1,2].map(i=>{const ic=bell();ic.scale.setScalar(.17);const g=bubble('1 spot open!',{w:2.05,h:.6,size:62,icon:ic,bg:C.cream,tail:i-1||-1});ic.position.x=-.74;Bs.s.add(g);return{g,ic}});const yes=bubble('I’m in!',{w:1.5,h:.66,size:88,bg:C.lime});Bs.s.add(yes);
 const RX=[-1.12,0,1.12],DING=[12.6,12.85,13.1],IN=13.85,JMP=14.25;const b1=words('Your regulars|*get* *the* *call.*',{t0:12.35,t1:14.45,size:140,y:330,accent:'#c9511f'});
 Bs.place=t=>{Bs.view([.1,1.86,0],Math.PI/2+.12*Math.sin((t-12)*.7)-.06,.16,mix(12.2,11.3,ss(seg(t,12.2,14.6))),30);
  R.forEach((a,i)=>{const d=t-DING[i],j=hop(seg(d,0,.42),.32),e=ss(seg(d,0,.18));let p=idle(t,i+11);p.sq+=j.sq;p.head=[p.head[0]-.28*e,p.head[1]*(1-e),p.head[2]+.1*e*Math.sin(t*6)];p.l=[0,0,-.9*Math.max(0,ring(d,1.5,2.4))-.1];let q={x:RX[i],y:j.y,z:i===1?.25:0,ry:[.18,0,-.18][i]};
   if(i===1&&t>IN-.05){const y1=hop(seg(t,IN,IN+.38),.5),u=t-JMP;p.sq+=y1.sq;q.y+=y1.y;p.r=[-1.2*ss(seg(t,IN,IN+.15)),0,-.3];if(u>-.2){p.sq+=u<0?-.28*Math.sin((u+.2)/.2*1.571):.22*Math.exp(-3*u);if(u>0){q.y+=10.5*u;q.z+=2.4*u;q.x+=.3*u;q.ry=u*13}}}
   if(i!==1&&t>JMP){p.head[1]=(i?-1:1)*.5*ss(seg(t,JMP,JMP+.2));p.head[0]=-.5*ss(seg(t,JMP,JMP+.25))}a.pose({...p,...q})});
  bl.forEach(({g,ic},i)=>{const d=t-DING[i],s=spring(d,2.4,8)*(1-inn(seg(t,i===1?IN-.12:14.2,i===1?IN+.05:14.4)));g.visible=s>.01;g.scale.setScalar(Math.max(.001,s*.68));g.position.set([-.88,.05,.92][i],2.02+[0,.6,0][i]+.03*Math.sin(t*4+i),.3);g.quaternion.copy(Bs.cam.quaternion);ic.rotation.z=-.22+.5*ring(d,5,2.6)});
  const s=spring(t-IN-.03,2.4,8)*(1-inn(seg(t,JMP+.02,JMP+.15)));yes.visible=s>.01;yes.scale.setScalar(Math.max(.001,s*.9));yes.position.set(.2,2.5,.4);yes.quaternion.copy(Bs.cam.quaternion);Bs.glow=.6};
 Bs.over=t=>b1(t);
 // ---- 4b: and the game is back on
 const D=stage({center:[.4,.6,0],radius:7.6,bg:'#f7e2ca'}),{trees:t2}=setting(D),Q=[LOOK[0],LOOK[1],LOOK[2],NEW].map((l,i)=>actor(l,{seed:i+21}));Q.forEach(a=>D.s.add(a.root));const db=settle(ball(.17));D.s.add(db);const HN=SP.map((p,i)=>handAt(p,FACE[i]));
 const DN=15,hits=[[15.7,HN[0]],[16.25,HN[3]],[16.8,HN[1]],[17.35,HN[2]],[17.9,HN[0]],[18.45,HN[3]]];const sw=[[15.7,0],[16.25,3],[16.8,1],[17.35,2],[17.9,0]];const conf=[...Array(26)].map((_,i)=>{const m=settle(M(new THREE.SphereGeometry(.06+.05*rnd(i+70),14,10),[C.lime,'#e9c25c','#e2a59b','#8db4c4',C.cream][i%5]));D.s.add(m);return m});
 const d1=words('Game *back* *on!*',{t0:15.1,t1:17.75,size:150,y:350});
 D.place=t=>{const w=ss(seg(t,15.5,17));const u=t-DN,sh=u>0?.09*Math.exp(-7*u):0;D.view(mix([2.3,1.75+sh*Math.sin(t*80),.3],[.2,1.75,-.15],w),.42+.05*(t-14.6),mix(.34,.54,w),mix(11.2,20.2,w),30);sway(t2,t,u>0?.5*ring(u,2.2,3.5):0);
  Q.forEach((a,i)=>{let p=idle(t,i+21),f=FACE[i],q={x:SP[i][0],y:.1,z:SP[i][1],ry:f};for(const[h,w]of sw)if(w===i){const s=swing(t,h);p=join(p,{r:s.r,lean:s.lean,sq:s.sq});q.ry+=s.tw*.5}
   if(i===3){if(u<0){q.y=.1+ -u*(9+ -u*10);q.ry=f+u*9;p.sq=.18;p.show=u>-.45;p.l=[0,0,-1.1];p.r=[-.6,0,-.2]}else p.sq+=-.36*Math.exp(-7*u)*Math.cos(u*20)}
   else{const k=ss(seg(t,14.6,14.7));const to=Math.atan2(SP[3][0]-SP[i][0],SP[3][1]-SP[i][1]),lk=(1-ss(seg(t,15.35,15.65)))*k;q.ry=turn(q.ry,to,lk*.8);for(const s of[0,.42]){const j=hop(seg(t,DN+.1+i*.06+s,DN+.52+i*.06+s),.42);q.y+=j.y;p.sq+=j.sq}const jo=ss(seg(t,DN,DN+.15))*(1-ss(seg(t,DN+.85,DN+1.1)));p.l=[0,0,-1.3*jo+p.l[2]];p.head=[p.head[0]-.2*jo,p.head[1],p.head[2]]}
   if(t>15.6){const jg=.06*Math.abs(Math.sin(t*9+i*1.4))*ss(seg(t,15.6,15.9));q.y+=jg}a.pose({...p,...q})});
  db.visible=t>15.45;const o=t<15.7?[HN[0][0],HN[0][1]+1.5*(1-seg(t,15.45,15.7)),HN[0][2]]:flight(t,hits);db.position.set(...o);db.rotation.set(t*7,t*3,-t*9);
  conf.forEach((m,i)=>{const v=t-DN-.02;m.visible=v>0&&v<1.5;if(!m.visible)return;const a=i/26*6.283,r=(1.2+2*rnd(i+90))*(1-Math.exp(-2.6*v));m.position.set(SP[3][0]+Math.cos(a)*r,.3+(4.2+2.6*rnd(i+4))*v-4.6*v*v,SP[3][1]+Math.sin(a)*r);m.scale.setScalar(Math.max(.001,1.3*(1-ss(seg(v,1,1.5)))))});D.glow=.5;D.sat=1.05};
 D.over=t=>d1(t);
 return[{from:4.6,st:A},{from:12.2,st:Bs},{from:14.55,st:D}]}
