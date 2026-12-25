// Scene 6: quiet mornings, one offer, four full courts.
import {THREE,C,at,G,M,ball,court,gift,tree} from '/parts.js';
import * as E from '/engine.js';import {LOOK,SP,FACE,handAt,flight} from '/courtside.js';import {NEW} from '/s2.js';import {device,load} from '/device.js';
const {stage,actor,settle,idle,join,hop,hops,swing,keys,seg,ss,out,inn,io,back,spring,ring,cl,mix,rnd,turn,bubble,words}=E;
export const CROWD=[LOOK[0],'sky.hoodie.cream.beanie.clay.round.sky',LOOK[2],'blush.dress.wood.flowers.cream.none.wood',NEW,LOOK[1],'sage.island.clay.sunhat.butter.shades.clay','cream.overalls.sky.bow.blush.none.blush','lime.track.dark.visor.cream.shades.cream','clay.polo.cream.cap.cream.none.cream','cream.varsity.wood.headband.lime.round.lime','wood.stripes.butter.bucket.butter.none.butter',LOOK[3],'sky.sweater.wood.ears.cream.hearts.wood','butter.barong.cream.none.wood.round.wood','blush.vest.dark.crown.lime.none.lime'];
export default async()=>{
 await load('quiet','offer');
 const A=stage({center:[0,2.3,0],radius:6,bg:'#cfdde2',ground:0,shade:.36}),T1=28,T2=28.95;const ph=device({show:[[0,'quiet'],[T1+.1,'offer','up']],taps:[[T1,38,447,210,54],[T2,149,738,196,54]]});A.s.add(ph.g);const tb=settle(ball(.2));A.s.add(tb);
 const sleepy=actor('clay.polo.cream.cap.cream.none.cream',{seed:41});A.s.add(sleepy.root);const zs=[0,1,2].map(i=>{const g=bubble('z',{w:.5,h:.5,size:110,bg:'#f3e4d5'});A.s.add(g);return g});
 const a1=words('It finds your|*quiet* *hours.*',{t0:26.25,t1:28.95,size:146,y:270,accent:'#c9511f'});
 A.place=t=>{const p=ss(seg(t,26.2,28));A.view([.12,mix(3.12,3.18,p),0],Math.PI/2+mix(.14,-.03,p),mix(.14,.08,p),mix(14.6,13.3,p),30);
  const u=spring(t-26,1.7,5.5);ph.g.position.set(-.1,mix(-3,2.62,u)+.03*Math.sin(t*1.7),0);ph.g.rotation.set(0,-.04+.03*Math.sin(t*1.2),(1-u)*.2);ph.draw(t);
  const wake=ss(seg(t,T2-.02,T2+.12)),q=idle(t,41);sleepy.pose({...q,sq:mix(-.1+.05*Math.sin(t*3),q.sq,wake)+hop(seg(t,T2,T2+.4),.4).sq,x:.98,y:hop(seg(t,T2,T2+.4),.4).y,z:1.25,ry:-.25,s:1.0,lean:[.05*(1-wake),-.1*(1-wake)],head:[.42*(1-wake)-.1*wake,0,-.22*(1-wake)],blink:1-wake});
  zs.forEach((g,i)=>{const k=((t*.62+i/3)%1),s=Math.sin(k*Math.PI)*(1-wake)*.62;g.visible=s>.02;g.position.set(1.12+.34*k+.1*Math.sin(k*9),1.6+1.25*k,1.4);g.scale.setScalar(Math.max(.001,s));g.quaternion.copy(A.cam.quaternion)});
  const s1=ph.spot(143,474,.42),s2=ph.spot(247,765,.42),aw=[s1[0]-3.2,s1[1]+2.6,s1[2]+3];let pos=aw,k;tb.visible=t>T1-.55&&t<T2+.5;if(t<T1){k=seg(t,T1-.55,T1);pos=mix(aw,s1,inn(k)*.4+k*.6);pos[1]+=1.2*k*(1-k)}else if(t<T2){k=(t-T1)/(T2-T1);const h=5*k*(1-k);pos=mix(s1,s2,k);pos[1]+=h*.7;pos[2]+=h*.75}else{k=(t-T2)/.5;pos=[s2[0]+2.6*k,s2[1]+3.4*k,s2[2]+2*k]}tb.position.set(...pos);tb.rotation.set(t*6,t*4,t*5)};
 A.over=t=>a1(t);
 // ---- four courts
 const D=stage({center:[0,.3,0],radius:13.2,bg:'#cfdde2',map:2048,shade:.38}),dx=5.0,dz=3.05,CT=[[-dx,-dz],[-dx,dz],[dx,-dz],[dx,dz]];CT.forEach(([x,z])=>{const c=settle(court());at(c,x,0,z);D.s.add(c)});
 const tr=[[11,-5.2],[11.6,-1.7],[11.2,1.9],[11.6,5.3],[-1,-7.4],[4,-7.3],[9,-7.1],[3,7.4],[8.4,7.2]].map(([x,z],i)=>{const t=settle(tree(1.7,i%2?C.sage:'#587a50'));t.scale.setScalar(1.35);at(t,x,-.85,z);D.s.add(t);return t});
 const g=settle(gift());g.scale.setScalar(1.25);D.s.add(g);const X2=bubble('2x|stamps',{w:2.4,h:1.6,size:150,bg:C.lime});D.s.add(X2);
 const P=CROWD.map((l,i)=>{const a=actor(l,{seed:i+51});D.s.add(a.root);const c=[2,0,3,1][i>>2],s=i%4,[cx,cz]=CT[c],to=[cx+SP[s][0],cz+SP[s][1]],side=cz<0?-1:1,from=[to[0]+(rnd(i)-.5)*3-2,side*(11+rnd(i+5)*2)],n=6,land=30.75+(i>>2)*.5+s*.11,pts=[...Array(n+1)].map((_,k)=>mix(from,to,k/n));return{a,c,s,to,pts,land,t0:land-n*.27}});
 const bs=CT.map(([cx,cz],c)=>{const b=settle(ball(.21));D.s.add(b);const o=[0,2,1,3][c]*.13,H=SP.map((p,i)=>{const h=handAt(p,FACE[i]);return[h[0]+cx,h[1],h[2]+cz]}),ord=c%2?[0,3,1,2]:[1,2,0,3],h=[...Array(10)].map((_,i)=>[31.35+[1,0,1.5,.5][c]*.5+o+i*.55,ord[i%4]]);return{b,c,h,H}});
 const conf=[...Array(40)].map((_,i)=>{const m=settle(M(new THREE.SphereGeometry(.13+.08*rnd(i),14,10),[C.lime,'#e9c25c',C.cream,'#e2a59b',C.sage][i%5]));D.s.add(m);return m});
 const cold=new THREE.Color('#cfdde2'),warm=new THREE.Color('#f9dfbb');const d1=words('Then *fills* *them.*',{t0:30.0,t1:33.75,size:150,y:330});
 D.place=t=>{const L=29.55,u=t-L,sh=u>0?.12*Math.exp(-6*u):0,k=ss(seg(t,29.2,33.6));D.view([mix(-.4,1.0,k),2.4+sh*Math.sin(t*80),-.25*k],.12+.12*k,mix(.92,.76,k),mix(41,48.5,k),30);const w=ss(seg(t,29.7,31.2));D.bg.lerpColors(cold,warm,w);D.sat=mix(.72,1.08,w);D.key=mix(2.0,3,w);D.glow=.45*w;
  const fall=u<0?u*u*60:0,q=u>0?-.4*Math.exp(-8*u)*Math.cos(u*22):.12,bye=inn(seg(t,30.5,30.85));g.visible=u>-.6&&bye<1;const gs=1.25*(1-bye);g.position.set(0,.05+fall,0);g.scale.set(gs/Math.sqrt(1+q),gs*(1+q),gs/Math.sqrt(1+q));g.rotation.y=.6+u*.8;const xs=spring(t-L-.2,2,6.5)*(1-inn(seg(t,31.05,31.3)));X2.visible=xs>.01;X2.scale.setScalar(Math.max(.001,xs*1.55));X2.position.set(.3,3.9+.12*Math.sin(t*4),0);X2.quaternion.copy(D.cam.quaternion);
  conf.forEach((m,i)=>{const v=t-L-.12;m.visible=v>0&&v<1.7;if(!m.visible)return;const a=i/40*6.283,r=(2+5*rnd(i+50))*(1-Math.exp(-2.2*v));m.position.set(Math.cos(a)*r,1+(5+5*rnd(i+7))*v-6.4*v*v,Math.sin(a)*r);m.scale.setScalar(Math.max(.001,1.1*(1-ss(seg(v,1.1,1.7)))))});
  tr.forEach((r,i)=>r.rotation.z=.02*Math.sin(t*1.4+i)+(u>0?.06*ring(u,2.2,3):0));
  P.forEach(({a,c,s,to,pts,land,t0},i)=>{const h=hops(t,t0,pts,.27,.7),ld=t-land;let p=idle(t,i+51),q={x:h.x,z:h.z,y:h.y+(Math.abs(h.z)<CTZ?.1:-.85),ry:ld<0?h.ry:turn(h.ry,FACE[s],ss(seg(ld,0,.2))),s:1.3};p.sq+=h.sq+(ld>0?-.25*Math.exp(-8*ld)*Math.cos(ld*22):0);const bb=bs[c];for(const[ht,w]of bb.h)if(w===s){const m=swing(t,ht);p=join(p,{r:m.r,lean:m.lean,sq:m.sq});q.ry+=m.tw*.5}if(ld>.3)q.y+=.07*Math.abs(Math.sin(t*9+i*1.4));a.pose({...p,...q,show:t>t0-.1})});
  bs.forEach(({b,h,H})=>{b.visible=t>h[0][0]-.2;const o=t<h[0][0]?[H[h[0][1]][0],H[h[0][1]][1]+1.2*(h[0][0]-t)/.2,H[h[0][1]][2]]:flight(t,h.map(([a,w])=>[a,H[w]]),1.6);b.position.set(...o);b.rotation.set(t*7,t*3,-t*9)})};
 const CTZ=5.65;D.over=t=>d1(t);
 return[{from:26,st:A,note:1},{from:29.3,st:D}]}
