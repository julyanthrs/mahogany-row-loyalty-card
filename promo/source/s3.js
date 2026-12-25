// Scene 5: the stamp card, filled by a rally with the wall.
import {THREE,C,at,G,M,ball,paddle,trophy,puff,rr,RoundedBoxGeometry,logo,svgs} from '/parts.js';
import * as E from '/engine.js';import {LOOK} from '/courtside.js';import {NEW} from '/s2.js';
const {stage,actor,settle,idle,join,hop,swing,keys,seg,ss,out,inn,io,back,spring,ring,cl,mix,rnd,turn,words,paint,screenMat}=E;
export const PLOP=[19,19.5,20,20.5,21,22,22.25,22.5,22.75,23];
export default()=>{
 const st=stage({center:[0,2.2,0],radius:6,bg:'#f0b48e',ground:0,shade:.4}),card=G();st.s.add(card);
 const box=(w,h,d,r,c,z,o)=>{const m=M(puff(rr(w,h,r),d,.09),c,o);m.position.z=z;return m};
 card.add(box(4.0,4.05,.3,.5,C.wood,-.42),box(3.6,3.65,.2,.4,C.dark,-.14,{lump:.03}),at(box(3.3,2.42,.08,.2,C.cream,.1,{lump:.015}),0,-.42,.06),at(box(3.16,2.28,.08,.16,C.sage,.14,{lump:.02}),0,-.42,.1));
 const lg=logo(svgs.logo);lg.scale.setScalar(.215);at(lg,-.78,1.3,.12);card.add(lg);
 const pill=box(1.0,.44,.06,.21,C.lime,.0);at(pill,1.13,1.24,.12);card.add(pill);const pt=paint(400,176,()=>{}),pp=new THREE.Mesh(new THREE.PlaneGeometry(1,.44),screenMat(pt.t));at(pp,1.13,1.24,.31);card.add(pp);let shown=-1;const num=n=>{if(n===shown)return;shown=n;const x=pt.x;x.clearRect(0,0,400,176);x.fillStyle='#14261b';x.font='800 92px J';x.textAlign='center';x.textBaseline='middle';x.fillText(n+' of 10',200,92);pt.t.needsUpdate=true};
 // the net across the middle
 for(const s of[-1,1])card.add(at(M(new THREE.CapsuleGeometry(.075,.3,8,20),C.cream),s*1.72,-.42,.36));for(let i=0;i<4;i++)card.add(at(M(new RoundedBoxGeometry(3.4,.03,.03,2,.012),C.deep),0,-.54+i*.07,.36));for(let i=0;i<=34;i++)card.add(at(M(new RoundedBoxGeometry(.022,.22,.022,2,.01),C.deep),-1.68+i*.0988,-.44,.36));card.add(at(M(new RoundedBoxGeometry(3.44,.07,.07,4,.03),C.cream),0,-.3,.36));
 const SL=[...Array(10)].map((_,i)=>[-1.24+(i%5)*.62,i<5?.18:-1.02]);SL.forEach(([x,y],i)=>{const rw=i%5===4;const w=M(new THREE.CylinderGeometry(.262,.262,.05,48),rw?'#4f2415':'#2c472d',{lump:.02});w.rotation.x=Math.PI/2;at(w,x,y,.262);const r=M(new THREE.TorusGeometry(.268,rw?.03:.022,12,60),rw?C.lime:'#5b7d52');at(r,x,y,.28);card.add(w,r)});
 settle(card);card.traverse(m=>{});
 const mini=[paddle(C.dark,C.cream,svgs.m),trophy()].map((o,i)=>{const g=G(settle(o));card.add(g);return g});
 const balls=PLOP.map(()=>{const b=settle(ball(.235));st.s.add(b);return b});
 const cast=[LOOK[0],NEW,LOOK[1]].map((l,i)=>actor(l,{seed:i+31}));cast.forEach(a=>st.s.add(a.root));const CX=[-1.18,.0,1.14],CZ=[2.1,2.5,2.1];
 const conf=[...Array(46)].map((_,i)=>{const m=settle(M(i%3?new THREE.SphereGeometry(.07+.04*rnd(i),14,10):new RoundedBoxGeometry(.15,.09,.05,3,.02),[C.lime,'#e9c25c',C.cream,'#8db4c4',C.sage][i%5]));st.s.add(m);return m});
 const w1=words('Every visit|earns a *stamp.*',{t0:18.25,t1:20.75,size:140,y:290,accent:'#a63c12'}),w2=words('5 stamps:|free *paddle* *rental*',{t0:21.05,t1:22.75,size:140,y:290,accent:'#a63c12'}),w3=words('10 stamps:|*free* *court* *hour!*',{t0:23.05,t1:25.8,size:140,y:290,accent:'#a63c12'});
 st.place=t=>{
  const big=t>23?ring(t-23,3,6)*.06:0,cin=spring(t-17.95,1.5,5.5);st.view([.04,2.84+big*Math.sin(t*60),0],Math.PI/2+.13*Math.sin((t-18)*.55)-.1,mix(.1,.16,ss(seg(t,18,25))),mix(15.6,14.4,ss(seg(t,18,24.5))),30);
  let kn=0,cnt=0;PLOP.forEach(p=>{if(t>p){cnt++;kn+=ring(t-p,3.4,8)}});num(cnt);card.position.set(0,mix(-3,2.62,cin)+.03*Math.sin(t*1.6),0);card.rotation.set(-.07-.035*kn,.05*Math.sin(t*.9),.012*kn);card.updateMatrixWorld(true);
  balls.forEach((b,i)=>{const p=PLOP[i],d=i<5?.42:.3,k=seg(t,p-d,p),[sx,sy]=SL[i],who=i%3,h=hits(who);const to=new THREE.Vector3(sx,sy,.42).applyMatrix4(card.matrixWorld);b.visible=t>p-d;if(!b.visible)return;if(k<1){const q=mix(h,[to.x,to.y,to.z],k);q[1]+=2.2*k*(1-k);q[2]+=1.1*k*(1-k);b.position.set(...q);b.rotation.set(-t*9,t*4,0);b.scale.setScalar(1)}else{const u=t-p,s=.3*Math.exp(-9*u)*Math.cos(u*26);b.position.copy(to);b.scale.set(1+s*.6,1+s*.6,1-s);b.rotation.set(-p*9+card.rotation.x,p*4,0);if(i%5===4){const g=inn(seg(u,.02,.16));b.scale.multiplyScalar(Math.max(.001,1-g))}}});
  // rewards jump out of the card
  mini.forEach((m,i)=>{const p=[21,23][i],[sx,sy]=SL[i?9:4],u=t-p-.08,bs=i?.155:.125;if(u<0){m.position.set(sx,sy+(i?-.02:.05),.3);m.scale.setScalar(bs);m.rotation.set(0,0,i?0:-.42);return}const o=back(seg(u,0,.5),1.6),hold=i?9:1.35,b=ss(seg(u,hold,hold+.4)),k=o*(1-b);m.position.set(mix(sx,0,k),mix(sy,i?-.3:-.1,k),mix(.3,2.2,k)+.0);m.scale.setScalar(mix(bs,i?.7:.6,k));m.rotation.set(0,(i?.5*Math.sin(u*1.9):out(seg(u,0,1.1))*Math.PI*2)*(i?1:1-b),mix(i?0:-.42,i?.04*Math.sin(u*5):-.25,k))});
  cast.forEach((a,i)=>{let p=idle(t,i+31),q={x:CX[i],y:0,z:CZ[i],ry:Math.PI+[-.35,0,.35][i]*-1};PLOP.forEach((pl,n)=>{if(n%3!==i)return;const h=pl-(n<5?.42:.3),s=swing(t,h);p=join(p,{r:s.r,lean:s.lean,sq:s.sq});q.ry+=s.tw*.5;const j=hop(seg(t,h-.12,h+.22),.16);q.y+=j.y;p.sq+=j.sq*.6});
   for(const[c,n]of[[21.1,1],[23.1,5]])for(let m=0;m<n;m++){const j=hop(seg(t,c+m*.5+i*.07,c+m*.5+.42+i*.07),.5);q.y+=j.y;p.sq+=j.sq}const cheer=Math.max(ss(seg(t,21.05,21.2))*(1-ss(seg(t,21.6,21.75))),ss(seg(t,23.05,23.2)));p.l=[p.l[0],p.l[1],p.l[2]-1.4*cheer];p.head[0]-=.22;const face=ss(seg(t,23.5+i*.1,23.8+i*.1));q.ry=turn(q.ry,[.3,0,-.3][i],face);p.head[0]+=.22*face;a.pose({...p,...q})});
  conf.forEach((m,i)=>{const v=t-23.05;m.visible=v>0&&v<2.9;if(!m.visible)return;const a=i/46*6.283,r=(1+2.1*rnd(i+50))*(1-Math.exp(-2.4*v));m.position.set(Math.cos(a)*r*.95,Math.max(.08,2.4+(3+3.4*rnd(i+7))*v-3.3*v*v),1.6+Math.sin(a)*r*.6);m.rotation.set(v*7+i,v*5,i);m.scale.setScalar(Math.max(.001,1-ss(seg(v,2.4,2.9))))});
  st.glow=.5;st.sat=1.05};
 const hits=w=>[CX[w]+(w===0?-.35:-.45),1.15,CZ[w]-.65];
 st.over=t=>{w1(t);w2(t);w3(t)};
 return[{from:18,st}]}
