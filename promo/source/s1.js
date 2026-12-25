import {THREE,C,at,G,M,ball} from '/parts.js';
import * as E from '/engine.js';import {LOOK,SP,FACE,setting,sway,handAt,flight} from '/courtside.js';
const {stage,actor,settle,idle,join,hop,hops,swing,keys,seg,ss,out,inn,io,back,spring,ring,cl,mix,rnd,turn,bubble,words}=E;
export default()=>{
 const st=stage({center:[.6,.5,0],radius:7.4,bg:'#f7e2ca'}),{trees}=setting(st),A=LOOK.map((l,i)=>actor(l,{seed:i+1}));A.forEach(a=>st.s.add(a.root));
 const b=settle(ball(.17));st.s.add(b);const H=SP.map((p,i)=>handAt(p,FACE[i]));
 const POP=2.25,hits=[[-.35,H[0]],[.25,H[2]],[.85,H[1]],[1.45,H[3]],[2.05,H[0]],[2.75,H[3]]];const sw=[[.25,2],[.85,1],[1.45,3],[2.05,0]];
 const say=bubble('Sorry, can’t|make it!',{w:2.1,h:.9,size:78});st.s.add(say);
 const bits=[...Array(16)].map((_,i)=>{const m=settle(M(new THREE.SphereGeometry(.09+.09*rnd(i),20,14),i%4?C.sage:C.cream));st.s.add(m);return m});
 const l1=words('It only takes|*one* *player*',{t0:-.3,t1:2.55,size:138,y:330}),l2=words('to cancel the|*whole* *game.*',{t0:2.8,t1:4.6,size:138,y:330});
 st.place=t=>{
  const near=keys(t,[[0,0],[1.1,0],[2.0,1],[2.9,1],[4.2,.35]]);
  st.view(mix([.2,1.75,-.15],[2.4,1.95,.35],near),.36+.1*Math.sin(t*.3)+near*.1,mix(.56,.34,near),mix(20.5,12,near),30);
  sway(trees,t);
  A.forEach((a,i)=>{let p=idle(t,i+1);const f=FACE[i];let ry=f;for(const[h,w]of sw)if(w===i){const s=swing(t,h);p=join(p,{r:s.r,lean:s.lean,sq:s.sq});ry+=s.tw*.5}
   const jog=(t<2.1?1:0)*.05*Math.abs(Math.sin(t*9+i*1.4));let q={x:SP[i][0],y:.1+jog,z:SP[i][1],ry};
   if(i===3){const u=t-POP,inh=ss(seg(t,POP-.28,POP-.02));q.s=u>0?0:1+.22*inh+.03*inh*Math.sin(t*90);p.sq-=.12*inh;p.head=[-.18*ss(seg(t,1.6,1.8)),.2*ss(seg(t,1.6,1.8)),.22*ss(seg(t,1.6,1.8))]}
   else{const look=back(cl((t-POP-.05-i*.06)/.3),1.2)*(t>POP?1:0),sad=ss(seg(t,3.05+i*.12,3.6+i*.12));const to=Math.atan2(SP[3][0]-SP[i][0],SP[3][1]-SP[i][1]);q.ry=turn(ry,to,look*(i===2?.75:.55));const j=hop(seg(t,POP+.05+i*.05,POP+.5+i*.05),.3);q.y+=j.y;p.sq+=j.sq-.13*sad;p.head=[p.head[0]+.42*sad,p.head[1]*(1-sad)+sad*.12*Math.sin(t*3.5+i),p.head[2]];p.r[0]+=.5*sad;p.l[2]-=.25*sad}
   a.pose({...p,...q})});
  // the ball sails through the empty spot, bounces and rolls away
  let bp;if(t<2.75)bp=flight(t,hits);else{const u=t-2.75,v=(H[3][0]-H[0][0])/.7,g=11.5;let y=H[3][1],vy=-5.2,x=H[3][0],T=u,n=0;while(n<5){const land=(vy+Math.sqrt(vy*vy+2*g*(y-.27)))/g;if(T<land){y=y+vy*T-g*T*T/2;break}T-=land;y=.27;vy=-(vy-g*land)*.55;n++}if(n>=5)y=.27;x+=v*.32*(1-Math.exp(-1.6*u))/1.6*1.4;bp=[x,y,H[3][2]+.3*u]}
  b.position.set(...bp);b.rotation.set(t*7,t*3,-t*9);
  const s=spring(t-1.5,2.4,8),e=inn(seg(t,POP-.08,POP+.1));say.visible=t>1.5&&e<1;say.scale.setScalar(Math.max(.001,s*(1-e)*.92));say.position.set(SP[3][0]-.3,2.08+.03*Math.sin(t*5),SP[3][1]-.35);say.quaternion.copy(st.cam.quaternion);
  bits.forEach((m,i)=>{const u=t-POP;m.visible=u>0&&u<.95;if(!m.visible)return;const a=i/16*6.283+rnd(i),r=1.5+1.3*rnd(i+5);m.position.set(SP[3][0]+Math.cos(a)*r*(1-Math.exp(-3*u))*.55,Math.max(.2,.75+(1.6+2.4*rnd(i+8))*u-6.5*u*u),SP[3][1]+Math.sin(a)*r*(1-Math.exp(-3*u))*.55);m.scale.setScalar(cl(1.3*(1-u/.95)))});
  st.sat=1-.35*ss(seg(t,2.9,4.2));st.glow=.35};
 st.over=t=>{l1(t);l2(t)};
 return[{from:0,st}]}
