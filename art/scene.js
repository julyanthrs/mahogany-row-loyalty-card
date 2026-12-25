import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { SVGLoader } from 'three/addons/loaders/SVGLoader.js';
const C={dark:'#1c3a29',deep:'#12281b',sage:'#6d8f63',cream:'#f3e4d5',wood:'#7a432b',lime:'#bdd743',limed:'#8fa62c',eye:'#1b2018'};
const NOISE=`
vec3 h3(vec3 p){p=vec3(dot(p,vec3(127.1,311.7,74.7)),dot(p,vec3(269.5,183.3,246.1)),dot(p,vec3(113.5,271.9,124.6)));return -1.+2.*fract(sin(p)*43758.5453);}
float gn(vec3 p){vec3 i=floor(p),f=fract(p),u=f*f*(3.-2.*f);return mix(mix(mix(dot(h3(i),f),dot(h3(i+vec3(1,0,0)),f-vec3(1,0,0)),u.x),mix(dot(h3(i+vec3(0,1,0)),f-vec3(0,1,0)),dot(h3(i+vec3(1,1,0)),f-vec3(1,1,0)),u.x),u.y),mix(mix(dot(h3(i+vec3(0,0,1)),f-vec3(0,0,1)),dot(h3(i+vec3(1,0,1)),f-vec3(1,0,1)),u.x),mix(dot(h3(i+vec3(0,1,1)),f-vec3(0,1,1)),dot(h3(i+vec3(1,1,1)),f-vec3(1,1,1)),u.x),u.y),u.z);}`;
export function clay(color,{lump=.05,freq=2.6,vc=false}={}){
  const m=new THREE.MeshPhysicalMaterial({color,roughness:.58,clearcoat:.22,clearcoatRoughness:.45,sheen:new THREE.Color(color).getHSL({}).l<.12?.06:.3,sheenRoughness:.6,sheenColor:new THREE.Color(color).lerp(new THREE.Color('#fff'),.5),vertexColors:vc});
  m.emissive=new THREE.Color(color);m.emissiveIntensity=.07;
  m.onBeforeCompile=s=>{
    s.vertexShader=s.vertexShader.replace('#include <common>','#include <common>\nvarying vec3 vOP;').replace('#include <begin_vertex>','#include <begin_vertex>\nvOP=(modelMatrix*vec4(position,1.)).xyz;');
    s.fragmentShader=s.fragmentShader.replace('#include <common>','#include <common>\nvarying vec3 vOP;'+NOISE)
     .replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
      {float h=${lump.toFixed(4)}*(gn(vOP*${freq.toFixed(2)})+.28*gn(vOP*${(freq*3.7).toFixed(2)})+.05*gn(vOP*${(freq*14).toFixed(2)}));
      vec3 dx=dFdx(-vViewPosition),dy=dFdy(-vViewPosition);vec3 r1=cross(dy,normal),r2=cross(normal,dx);float det=dot(dx,r1);
      vec3 g=sign(det)*(dFdx(h)*r1+dFdy(h)*r2);normal=normalize(abs(det)*normal-g);}`);
  };return m;}
const M=(g,c,o)=>{const m=new THREE.Mesh(g,typeof c==='string'?clay(c,o):c);m.castShadow=m.receiveShadow=true;return m};
const at=(o,x,y,z)=>{o.position.set(x,y,z);return o};
const G=(...c)=>{const g=new THREE.Group();if(c.length)g.add(...c);return g};
const lathe=(pts,n=72)=>{const c=new THREE.CatmullRomCurve3(pts.map(p=>new THREE.Vector3(p[0],p[1],0)),false,'centripetal');return new THREE.LatheGeometry(c.getPoints(90).map(p=>new THREE.Vector2(Math.max(0,p.x),p.y)),n)};

export function ball(r=1){
  const geo=new THREE.SphereGeometry(r,300,200),p=geo.attributes.position,v=new THREE.Vector3(),col=new Float32Array(p.count*3);
  const holes=[],n=26,ga=Math.PI*(3-Math.sqrt(5));for(let i=0;i<n;i++){const y=1-2*(i+.5)/n,q=Math.sqrt(1-y*y);holes.push(new THREE.Vector3(Math.cos(i*ga)*q,y,Math.sin(i*ga)*q))}
  const a=new THREE.Color(C.lime),b=new THREE.Color('#4c5f16'),t=new THREE.Color(),R=.175;
  for(let i=0;i<p.count;i++){v.fromBufferAttribute(p,i).normalize();let d=9;for(const h of holes)d=Math.min(d,v.angleTo(h));
    const k=1-THREE.MathUtils.smoothstep(d,R*.72,R*1.08),lip=Math.exp(-(((d-R*1.22)/.05)**2))*.018;v.multiplyScalar(r*(1-.17*k+lip));p.setXYZ(i,v.x,v.y,v.z);t.copy(a).lerp(b,k*.9);col.set([t.r,t.g,t.b],i*3)}
  geo.setAttribute('color',new THREE.BufferAttribute(col,3));geo.computeVertexNormals();
  const m=clay('#ffffff',{lump:.02,freq:3,vc:true});m.emissive.set(C.lime);m.emissiveIntensity=.05;const o=M(geo,m);o.rotation.set(.35,.5,.2);return o}
const shapes=(svg)=>new SVGLoader().parse(svg).paths.flatMap(p=>p.toShapes());
const puff=(sh,d,b,seg=14)=>new THREE.ExtrudeGeometry(sh,{depth:d,bevelEnabled:true,bevelThickness:b,bevelSize:b*.72,bevelOffset:-b*.5,bevelSegments:seg,curveSegments:18});
function rr(w,h,r){const s=new THREE.Shape(),x=-w/2,y=-h/2;s.moveTo(x+r,y);s.lineTo(x+w-r,y);s.quadraticCurveTo(x+w,y,x+w,y+r);s.lineTo(x+w,y+h-r);s.quadraticCurveTo(x+w,y+h,x+w-r,y+h);s.lineTo(x+r,y+h);s.quadraticCurveTo(x,y+h,x,y+h-r);s.lineTo(x,y+r);s.quadraticCurveTo(x,y,x+r,y);return s}
function mark(svg,size,color,d=.16){const g=puff(shapes(svg),18,14,8);g.computeBoundingBox();const b=g.boundingBox,w=b.max.x-b.min.x;g.translate(-(b.min.x+b.max.x)/2,-(b.min.y+b.max.y)/2,0);const m=M(g,color,{lump:.01});const k=size/w;m.scale.set(k,-k,k*d*6);m.material.side=THREE.DoubleSide;return m}
export function paddle(face,rim,svg){
  const s=new THREE.Shape();s.moveTo(-.22,-1);s.bezierCurveTo(-.5,-.85,-.98,-.7,-1,.1);s.bezierCurveTo(-1,1.15,-.7,1.4,0,1.4);s.bezierCurveTo(.7,1.4,1,1.15,1,.1);s.bezierCurveTo(.98,-.7,.5,-.85,.22,-1);s.closePath();
  const outer=M(puff(s,.1,.13),rim),inner=M(puff(s,.2,.13),face);inner.scale.set(.86,.86,1);at(inner,0,.03,-.05);
  const grip=M(new THREE.CapsuleGeometry(.2,.9,12,32),C.deep);at(grip,0,-1.45,.05);const cap=M(new THREE.SphereGeometry(.27,40,30),rim);cap.scale.y=.6;at(cap,0,-2.05,.05);
  const rings=[0,1,2].map(i=>{const t=M(new THREE.TorusGeometry(.2,.035,12,40),C.sage);t.rotation.x=1.45;return at(t,0,-1.2-i*.24,.05)});
  const g=G(outer,inner,grip,cap,...rings);if(svg){const m=mark(svg,1.02,C.cream,.035);m.position.set(0,.22,.31);g.add(m)}return g}
function trophy(){
  const cup=M(lathe([[0,-.1],[.35,-.02],[.72,.35],[.86,.95],[.95,1.2],[.9,1.29],[.78,1.2],[.68,.9],[.4,.45],[0,.35]]),C.wood);
  const stem=M(lathe([[0,-.75],[.4,-.74],[.42,-.62],[.18,-.45],[.14,-.2],[.24,0],[0,.05]]),C.wood);
  const base=M(new RoundedBoxGeometry(1.25,.42,1.25,8,.16),C.cream);at(base,0,-.95,0);
  const h=[-1,1].map(s=>{const t=M(new THREE.TorusGeometry(.36,.1,20,60,Math.PI*1.25),C.wood);t.rotation.z=s>0?-Math.PI*.62:Math.PI*.37;return at(t,s*.86,.72,0)});
  const st=new THREE.Shape();for(let i=0;i<10;i++){const a=i*Math.PI/5+Math.PI/2,r=i%2?.17:.34;st[i?'lineTo':'moveTo'](Math.cos(a)*r,Math.sin(a)*r)}st.closePath();
  const star=M(puff(st,.05,.08),C.lime);star.rotation.x=-.12;at(star,0,.72,.78);
  const b=ball(.52);at(b,0,1.42,0);return G(cup,stem,base,...h,star,b)}
function gift(){const b=M(new RoundedBoxGeometry(1.7,1.25,1.7,10,.22),C.sage),l=M(new RoundedBoxGeometry(1.95,.45,1.95,10,.18),C.lime);at(l,0,.78,0);
  const r1=M(new RoundedBoxGeometry(.38,1.3,1.78,6,.08),C.cream),r2=M(new RoundedBoxGeometry(.38,.5,2.03,6,.1),C.cream);at(r2,0,.79,0);
  const lp=[-1,1].map(s=>{const t=M(new THREE.TorusGeometry(.3,.12,20,50),C.cream);t.scale.set(1.25,.85,1);t.rotation.z=s*.5;return at(t,s*.36,1.25,0)});const k=M(new THREE.SphereGeometry(.18,30,24),C.cream);at(k,0,1.1,0);return G(b,l,r1,r2,...lp,k)}
function bell(){const b=M(lathe([[0,1.15],[.35,1.08],[.62,.7],[.7,.1],[.85,-.45],[1.08,-.72],[1.02,-.88],[.6,-.86],[0,-.8]].reverse()),C.lime),c=M(new THREE.SphereGeometry(.3,40,30),C.wood),t=M(new THREE.TorusGeometry(.2,.09,16,40),C.wood);at(c,0,-.98,0);at(t,0,1.28,0);const g=G(b,c,t);g.rotation.z=-.22;return g}
function calendar(){const b=M(new RoundedBoxGeometry(2.2,2.1,.5,10,.24),C.cream),h=M(new RoundedBoxGeometry(2.24,.62,.58,10,.24),C.dark);at(h,0,.78,0);const g=G(b,h);[-.55,.55].forEach(x=>{const r=M(new THREE.CapsuleGeometry(.1,.38,8,24),C.wood);g.add(at(r,x,1.12,.1))});
  for(let y=0;y<3;y++)for(let x=0;x<4;x++){const on=x===2&&y===1;const d=M(new RoundedBoxGeometry(.3,.28,.16,6,.08),on?C.lime:C.sage);if(on)d.scale.setScalar(1.3);g.add(at(d,-.69+x*.46,.18-y*.42,.27))}return g}
function newcard(){const g=G(M(new RoundedBoxGeometry(2.7,1.75,.3,10,.15),C.cream));const band=M(new RoundedBoxGeometry(2.74,.5,.34,10,.15),C.dark);g.add(at(band,0,.62,0));
  for(let y=0;y<2;y++)for(let x=0;x<4;x++){const on=y*4+x<3,d=M(new THREE.SphereGeometry(.2,40,30),on?C.lime:'#d3b79f');d.scale.z=on?.62:.3;g.add(at(d,-.93+x*.52,.06-y*.5,.16))}
  const a=M(new RoundedBoxGeometry(1.02,.36,.36,8,.16),C.lime),b=M(new RoundedBoxGeometry(.36,1.02,.36,8,.16),C.lime),p=G(a,b);at(p,1.18,-.72,.38);g.add(p);g.rotation.z=.1;return g}
function key(){const r=M(new THREE.TorusGeometry(.56,.23,30,80),C.lime),s=M(new RoundedBoxGeometry(.34,1.75,.34,10,.16),C.lime),a=M(new RoundedBoxGeometry(.62,.3,.32,8,.13),C.lime),b=M(new RoundedBoxGeometry(.48,.3,.32,8,.13),C.lime),t=M(new THREE.TorusGeometry(.3,.09,20,50),C.wood);
  at(r,0,.85,0);at(s,0,-.5,0);at(a,.32,-1.18,0);at(b,.26,-.72,0);at(t,-.34,1.42,.1);t.rotation.y=.8;const g=G(r,s,a,b,t);g.rotation.z=-.62;return g}
function clipboard(){const b=M(new RoundedBoxGeometry(1.95,2.45,.28,10,.14),C.wood),p=M(new RoundedBoxGeometry(1.6,2,.2,10,.09),C.cream),c=M(new RoundedBoxGeometry(.86,.36,.34,10,.15),C.dark);at(p,0,-.1,.12);at(c,0,1.16,.16);const g=G(b,p,c);
  [.5,-.08,-.66].forEach((y,i)=>{const d=M(new THREE.SphereGeometry(.16,36,26),i<2?C.lime:'#d3b79f');d.scale.z=.55;g.add(at(d,-.5,y,.24),at(M(new RoundedBoxGeometry(i===1?.62:.8,.17,.14,8,.07),C.sage),i===1?.13:.22,y,.23))});g.rotation.z=-.1;return g}
function tablet(){const b=M(new RoundedBoxGeometry(2.6,1.9,.3,10,.15),C.dark),s=M(new RoundedBoxGeometry(2.14,1.46,.16,10,.07),C.sage),st=M(new RoundedBoxGeometry(1.5,.3,.95,10,.13),C.wood);at(s,0,0,.12);at(st,0,-1.02,-.1);const o=ball(.46);at(o,0,.04,.34);return G(b,s,st,o)}
const BUTTER='#efc55a',CLAY='#d9825a';
function sun(n=10,half=false,c=BUTTER,r=CLAY){const g=G(M(new THREE.SphereGeometry(.82,72,54),c));g.children[0].scale.z=.72;for(let i=0;i<n;i++){const a=i/n*Math.PI*2;if(half&&Math.sin(a)<-.1)continue;const k=M(new THREE.CapsuleGeometry(.17,.2,10,28),r);at(k,Math.cos(a)*1.12,Math.sin(a)*1.12,0);k.rotation.z=a-Math.PI/2;g.add(k)}return g}
function sunrise(){const s=sun(12,true);at(s,0,-.1,-.3);const h=M(new THREE.SphereGeometry(1.5,80,60),C.sage);h.scale.set(.92,.5,.6);at(h,0,-.92,.35);return G(s,h)}
function moon(){const sh=new THREE.Shape();sh.absarc(0,0,1.12,.883,Math.PI*2-.883,false);sh.absarc(.55,0,.88,Math.PI*2-1.387,1.387,true);
  const m=M(new THREE.ExtrudeGeometry(sh,{depth:.2,bevelEnabled:true,bevelThickness:.2,bevelSize:.16,bevelOffset:-.1,bevelSegments:14,curveSegments:60}),'#f3dc9c');
  const st=new THREE.Shape();for(let i=0;i<10;i++){const a=Math.PI/2+i*Math.PI/5,q=i%2?.2:.4;st[i?'lineTo':'moveTo'](Math.cos(a)*q,Math.sin(a)*q)}
  const k=M(new THREE.ExtrudeGeometry(st,{depth:.1,bevelEnabled:true,bevelThickness:.12,bevelSize:.1,bevelSegments:10}),C.lime);[1,-1].forEach(y=>m.add(at(M(new THREE.SphereGeometry(.17,36,28),'#f3dc9c'),.68,y*.86,.1)));m.rotation.z=.35;at(m,-.1,0,-.1);at(k,.68,.3,0);return G(m,k)}
function tree(h=1.5,c=C.sage){const t=M(lathe([[0,0],[.2,0],[.13,h*.4],[.12,h*.8],[0,h*.85]],36),C.wood);const g=G(t);[[0,h,0,.6],[.38,h*.82,.1,.42],[-.36,h*.86,-.08,.44],[.05,h*.95,.34,.4],[.05,h*1.35,-.05,.42]].forEach(([x,y,z,r])=>g.add(at(M(new THREE.SphereGeometry(r,40,30),c,{lump:.09,freq:3}),x,y,z)));return g}
function player(body,band,ry){
  const b=M(lathe([[0,0],[.3,.02],[.36,.2],[.32,.55],[.22,.82],[0,.92]],48),body),h=M(new THREE.SphereGeometry(.27,48,36),body);at(h,0,1.1,0);
  const t=M(new THREE.TorusGeometry(.255,.052,14,50),band);t.rotation.x=1.4;at(t,0,1.2,0);
  const eyes=[-.1,.1].map(x=>at(M(new THREE.SphereGeometry(.036,16,12),C.eye),x,1.1,.258));
  const arm=M(new THREE.CapsuleGeometry(.085,.3,8,20),body);arm.rotation.set(-.7,0,.9);at(arm,.36,.66,.14);const arm2=M(new THREE.CapsuleGeometry(.085,.22,8,20),body);arm2.rotation.z=-.7;at(arm2,-.34,.55,.04);
  const p=paddle(band,C.cream);p.scale.setScalar(.21);p.rotation.set(-.15,0,-.5);at(p,.68,1.08,.34);
  const g=G(b,h,t,...eyes,arm,arm2,p);g.rotation.y=ry;return g}
const L=7.6,W=3.7;
const SPOTS=[[-2.7,-.95,1],[-2.45,.95,1],[2.6,-.95,-1],[2.75,.95,-1]];
const KIT=[[C.lime,C.wood],[C.cream,C.sage],[C.wood,C.lime],[C.sage,C.cream]];
function court(){
  const base=M(new RoundedBoxGeometry(L+1.5,.7,W+1.5,12,.32),C.wood),turf=M(new RoundedBoxGeometry(L+1.2,.3,W+1.2,10,.14),C.dark,{lump:.025}),play=M(new RoundedBoxGeometry(L,.16,W,8,.07),C.sage,{lump:.025});at(base,0,-.5,0);at(turf,0,-.13,0);at(play,0,.02,0);
  const g=G(base,turf,play),ln=(w,d,x,z)=>g.add(at(M(new RoundedBoxGeometry(w,.06,d,4,.028),C.cream,{lump:.01}),x,.105,z)),t=.085;
  ln(L-.1,t,0,W/2-.09);ln(L-.1,t,0,-W/2+.09);ln(t,W-.1,L/2-.09,0);ln(t,W-.1,-L/2+.09,0);[-1,1].forEach(s=>{ln(t,W-.1,s*1.25,0);ln(L/2-1.25,t,s*(1.25+L/2)/2,0)});
  const net=G();[-1,1].forEach(s=>net.add(at(M(new THREE.CapsuleGeometry(.09,.7,8,24),C.cream),0,.45,s*(W/2+.22))));
  net.add(at(M(new RoundedBoxGeometry(.13,.13,W+.44,6,.06),C.cream),0,.78,0));for(let i=0;i<=16;i++)net.add(at(M(new THREE.CapsuleGeometry(.022,.56,4,8),C.deep),0,.42,-W/2-.1+i*(W+.2)/16));for(let i=0;i<4;i++)net.add(at(M(new RoundedBoxGeometry(.045,.045,W+.4,2,.02),C.deep),0,.2+i*.15,0));
  g.add(net);return g}
const pl=i=>{const [x,z,d]=SPOTS[i],p=player(...KIT[i],d*Math.PI/2+(z>0?-d*.2:d*.2));return at(p,x,.1,z)};
const crescent=(a,c1,c2,b,d2,d1)=>{const s=new THREE.Shape();s.moveTo(...a);s.bezierCurveTo(...c1,...c2,...b);s.bezierCurveTo(...d2,...d1,...a);return s};
function logo(svg){const g=new THREE.ExtrudeGeometry(shapes(svg),{depth:12,bevelEnabled:true,bevelThickness:24,bevelSize:11,bevelOffset:-5,bevelSegments:16,curveSegments:20}),m=M(g,C.cream,{lump:3,freq:.018});m.material.side=THREE.DoubleSide;
  const lm=(s)=>{const x=M(puff(s,10,9,8),C.lime,{lump:2,freq:.018});x.material.side=THREE.DoubleSide;return x};
  const s1=lm(crescent([540,250],[720,120],[960,60],[1270,140],[1020,100],[760,150])),s2=lm(crescent([840,186],[960,138],[1120,140],[1275,204],[1120,172],[980,168]));
  const w=G(m,s1,s2);w.scale.set(1,-1,1);const b=ball(112);at(b,1412,-146,30);const o=G(w,b);o.scale.setScalar(.005);o.position.set(-900*.005,495*.005,0);return G(o)}
function icon(svg){const s=M(new RoundedBoxGeometry(6,6,1,8,.3),C.dark,{lump:.015}),m=mark(svg,2.9,C.cream,.05);at(m,-.05,-.12,.5);const b=ball(.52);at(b,1.35,1.42,.85);const c=crescent([-1.75,.75],[-1,1.7],[0,1.85],[.7,1.62],[0,1.6],[-1,1.35]);const l=M(puff(c,.06,.09),C.lime);at(l,0,0,.5);return G(s,m,b,l)}
const ISO={pos:[-6.6,8.4,12.6],look:[0,.35,0],fov:26};
const svgs={};
export const defs={
 ball:{s:[512,512],cam:{pos:[0,0,8],look:[0,0,0],fov:15.6},o:()=>ball()},
 paddle:{s:[512,512],cam:{pos:[1.6,.6,9.6],look:[0,-.38,0],fov:25},o:()=>{const p=paddle(C.dark,C.cream,svgs.m);p.rotation.z=-.42;return p}},
 trophy:{s:[512,512],cam:{pos:[1.2,1.8,9],look:[0,.4,0],fov:21.5},o:trophy},
 gift:{s:[512,512],cam:{pos:[3.2,3,7.5],look:[0,.38,0],fov:22},o:gift},
 bell:{s:[384,384],cam:{pos:[.6,.5,9],look:[0,.12,0],fov:19.5},o:bell},
 calendar:{s:[384,384],cam:{pos:[-2.6,1.4,8.4],look:[0,.08,0],fov:19.5},o:calendar},
 newcard:{s:[384,384],cam:{pos:[1.8,1.2,8.8],look:[.2,-.08,0],fov:22},o:newcard},
 key:{s:[384,384],cam:{pos:[1,.6,9],look:[0,.24,0],fov:23},o:key},
 clipboard:{s:[384,384],cam:{pos:[1.8,.9,8.8],look:[0,.02,0],fov:19},o:clipboard},
 tablet:{s:[384,384],cam:{pos:[1.8,1.2,8.8],look:[0,-.06,0],fov:19.5},o:tablet},
 sunrise:{s:[384,384],cam:{pos:[1.2,.9,8.8],look:[.02,-.18,0],fov:21},o:sunrise},
 sun:{s:[384,384],cam:{pos:[1.2,.9,8.8],look:[0,0,0],fov:19.5},o:()=>sun()},
 moon:{s:[384,384],cam:{pos:[1.2,.9,8.8],look:[0,0,0],fov:18},o:moon},
 tree:{s:[384,512],cam:{pos:[0,1.6,9],look:[0,1.05,0],fov:16.5},o:()=>tree()},
 logo:{key:3,amb:1.7,s:[1500,820],cam:{pos:[-.9,-.9,22],look:[0,0,0],fov:13.6},o:()=>logo(svgs.logo)},
 icon:{s:[512,512],cam:{pos:[0,0,12],look:[0,0,0],fov:22.6},amb:1.3,bg:'#1c3a29',o:()=>icon(svgs.m)},
 hero:{s:[1200,1000],cam:{...ISO,pos:[-6.6,8.2,13.2],look:[0,.55,0],fov:29},track:true,o:()=>{const g=G(court(),pl(0),pl(1),pl(2),pl(3));[-3.5,-1.75,0,1.75,3.5].forEach((x,i)=>g.add(at(tree(1.45+(i%2)*.3,i%2?C.sage:'#587a50'),x,-.05,-2.62)));return g}},
 court:{track:true,s:[960,680],cam:ISO,o:court},
 ...Object.fromEntries([0,1,2,3].flatMap(i=>[
  ['p'+(i+1),{s:[960,680],cam:ISO,hold:court,o:()=>{const sh=new THREE.Mesh(new THREE.CircleGeometry(.62,48),new THREE.ShaderMaterial({transparent:true,depthWrite:false,vertexShader:'varying vec2 v;void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',fragmentShader:'varying vec2 v;void main(){float d=length(v-.5)*2.;float a=.5*smoothstep(1.,.25,d);gl_FragColor=vec4(vec3(.03,.06,.03)*a,a);}',blending:THREE.CustomBlending,blendSrc:THREE.OneFactor,blendDst:THREE.OneMinusSrcAlphaFactor}));sh.rotation.x=-Math.PI/2;at(sh,SPOTS[i][0]+.08,.15,SPOTS[i][1]);return G(sh,pl(i))}}],
  ['p'+(i+1)+'h',{s:[420,460],cam:{pos:[.5,1.9,8],look:[.2,.8,0],fov:15},o:()=>player(...KIT[i],.22)}]]))
};
const renderer=new THREE.WebGLRenderer({antialias:false,alpha:true,preserveDrawingBuffer:true});renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFShadowMap;renderer.toneMapping=THREE.NoToneMapping;
const halton=(i,b)=>{let f=1,r=0;while(i>0){f/=b;r+=f*(i%b);i=Math.floor(i/b)}return r};
const tm=v=>{v=v*.98;v=v<.7?v:.7+.3*(1-Math.exp(-(v-.7)/.3));return 255*(v<=.0031308?12.92*v:1.055*v**(1/2.4)-.055)};
async function gather(d,scene,cam,sp,w,h,N){
  const mk=()=>{const l=new THREE.DirectionalLight('#fff',1);l.castShadow=true;l.shadow.mapSize.set(1024,1024);const c=l.shadow.camera,r=sp.radius*1.04;c.left=c.bottom=-r;c.right=c.top=r;c.near=.1;c.far=r*4;l.shadow.bias=-.0006;l.shadow.normalBias=r*.006;scene.add(l,l.target);l.target.position.copy(sp.center);return l};
  const key=mk(),sky=mk(),amb=new THREE.HemisphereLight('#fff6e8','#b79c84',d.amb||.8);scene.add(amb);
  const right=new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld,0),up=new THREE.Vector3(0,1,0),fwd=new THREE.Vector3().subVectors(cam.position,new THREE.Vector3(...d.cam.look)).setY(0).normalize();
  const rt=new THREE.WebGLRenderTarget(w,h,{type:THREE.HalfFloatType}),acc=new THREE.WebGLRenderTarget(w,h,{type:THREE.FloatType});
  const quad=new THREE.Mesh(new THREE.PlaneGeometry(2,2),new THREE.ShaderMaterial({uniforms:{t:{value:null},k:{value:1/N}},vertexShader:'varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}',fragmentShader:'uniform sampler2D t;uniform float k;varying vec2 v;void main(){gl_FragColor=texture2D(t,v)*k;}',blending:THREE.CustomBlending,blendSrc:THREE.OneFactor,blendDst:THREE.OneFactor,blendSrcAlpha:THREE.OneFactor,blendDstAlpha:THREE.OneFactor,depthTest:false,depthWrite:false,transparent:true}));
  const qs=new THREE.Scene();qs.add(quad);const oc=new THREE.OrthographicCamera(-1,1,1,-1,0,1);
  renderer.setClearColor(0,0);renderer.setRenderTarget(acc);renderer.clear();
  const dir=(v,l,i)=>l.position.copy(sp.center).addScaledVector(v.normalize(),sp.radius*2);
  for(let i=1;i<=N;i++){const a=halton(i,2),b=halton(i,3),e=halton(i,5),f=halton(i,7);
    const kv=new THREE.Vector3().addScaledVector(right,-.62+(a-.5)*.75).addScaledVector(up,1.05+(b-.5)*.5).addScaledVector(fwd,.72+(e-.5)*.75);dir(kv,key);key.color.set('#fff0d8');key.intensity=d.key||2.5;
    const ph=e*Math.PI*2,y=Math.sqrt(a)*.97+.03,q=Math.sqrt(1-Math.min(1,y*y));dir(new THREE.Vector3(Math.cos(ph)*q,y,Math.sin(ph)*q).addScaledVector(fwd,.35),sky);sky.color.set('#eaf3ff');sky.intensity=1.45;
    cam.setViewOffset(w,h,b-.5,f-.5,w,h);renderer.setRenderTarget(rt);renderer.setClearColor(0,0);renderer.clear();renderer.render(scene,cam);
    quad.material.uniforms.t.value=rt.texture;renderer.setRenderTarget(acc);renderer.autoClear=false;renderer.render(qs,oc);renderer.autoClear=true;if(i%16===0)await new Promise(r=>setTimeout(r))}
  const px=new Float32Array(w*h*4);renderer.readRenderTargetPixels(acc,0,0,w,h,px);cam.clearViewOffset();rt.dispose();acc.dispose();scene.remove(key,key.target,sky,sky.target,amb);return px}
export async function render(name,N=96,k=1){
  if(!svgs.logo){svgs.logo=await(await fetch('logo.svg')).text();svgs.m=await(await fetch('m.svg')).text()}
  const d=defs[name],[w,h]=d.s.map(v=>Math.round(v*k)),scene=new THREE.Scene(),obj=d.o();scene.add(obj);
  let hold;if(d.hold){hold=d.hold();hold.traverse(m=>{if(m.isMesh){m.material=new THREE.MeshBasicMaterial({colorWrite:false});m.castShadow=false;m.renderOrder=-1}});scene.add(hold)}
  if(d.bg)scene.background=new THREE.Color(d.bg);
  const cam=new THREE.PerspectiveCamera(d.cam.fov,w/h,.1,100);cam.position.set(...d.cam.pos);cam.lookAt(...d.cam.look);cam.updateMatrixWorld();
  const box=new THREE.Box3().setFromObject(obj),sp=box.getBoundingSphere(new THREE.Sphere());
  const px=await gather(d,scene,cam,sp,w,h,N);
  const cv=document.createElement('canvas');cv.width=w;cv.height=h;const x=cv.getContext('2d'),im=x.createImageData(w,h);
  for(let j=0;j<h;j++)for(let i=0;i<w;i++){const s=((h-1-j)*w+i)*4,t=(j*w+i)*4,A=Math.min(1,px[s+3]);if(A>.002){im.data[t]=tm(px[s]/A);im.data[t+1]=tm(px[s+1]/A);im.data[t+2]=tm(px[s+2]/A);im.data[t+3]=A*255}}
  x.putImageData(im,0,0);cam.clearViewOffset();let track=null;
  if(d.track){const P=(X,Y,Z)=>{const v=new THREE.Vector3(X,Y,Z).project(cam);return[+((v.x+1)*50).toFixed(2),+((1-v.y)*50).toFixed(2)]};const A=[-2.1,1.25,-.3],B=[2.1,1.3,-.3];track={spots:SPOTS.map(([x,z])=>P(x,.13,z)),ball:[]};for(let i=0;i<=16;i++){const t=i/16,X=A[0]+(B[0]-A[0])*t,Y=A[1]+(B[1]-A[1])*t+4*1.15*t*(1-t),Z=-.3+t*.5;track.ball.push([...P(X,Y,Z),...P(X,.13,Z)])}}
  scene.traverse(o=>{o.geometry?.dispose();o.material?.dispose?.()});
  return{png:cv.toDataURL('image/png'),track}}
// ---- Wardrobe: every piece is its own see-through picture, laid over the same body, camera and light. ----
export const DYE={lime:C.lime,cream:C.cream,wood:C.wood,sage:C.sage,clay:'#c8714c',blush:'#e2a59b',sky:'#8db4c4',butter:'#e9c25c',dark:'#24493a'};
const other=c=>c===DYE.cream?DYE.dark:DYE.cream;
const girth=(()=>{const c=new THREE.CatmullRomCurve3([[0,0],[.3,.02],[.36,.2],[.32,.55],[.22,.82],[0,.92]].map(p=>new THREE.Vector3(...p,0)),false,'centripetal').getPoints(400).filter(p=>p.x>.05);return y=>c.reduce((a,p)=>Math.abs(p.y-y)<Math.abs(a.y-y)?p:a).x})();
// Cloth around the body from height a to b, `t` thick, flaring out by `f` at the hem.
const wrap=(a,b,c,t=.035,f=0)=>{const n=9,p=[[girth(a)-.03,a+.03],[girth(a)+f,a-.012]];for(let i=0;i<=n;i++){const y=a+(b-a)*i/n;p.push([girth(y)+t+f*(1-i/n)**2,y])}p.push([girth(b)-.02,b+.02]);return M(lathe(p,96),c)};
const ring=(y,c,t=.02,o=.035)=>{const m=M(new THREE.TorusGeometry(girth(y)+o,t,14,96),c);m.rotation.x=Math.PI/2;return at(m,0,y,0)};
const arms=o=>[o(),o()].map((m,i)=>{const g=G(m);if(i){g.rotation.z=-.7;return at(g,-.34,.55,.04)}g.rotation.set(-.7,0,.9);return at(g,.36,.66,.14)});
const sleeve=(c,to=.0,r=.118)=>arms(()=>M(lathe([[0,to],[.06,to],[r-.008,to-.012],[r+.008,to+.01],[r,.08],[r-.01,.15],[.07,.24],[0,.25]],40),c));
// Puts something flat on the front of the body, leaning with it.
const front=(m,x,y,o=.035)=>{const R=girth(y)+o;m.rotation.set(-Math.atan((girth(y-.05)-girth(y+.05))/.1),Math.asin(x/R),0,'YXZ');return at(m,x,y,Math.sqrt(R*R-x*x))};
const box=(w,h,d,c,r=.02)=>M(new RoundedBoxGeometry(w,h,d,6,Math.min(r,d*.48)),c);
const dot=(r,c)=>{const m=M(new THREE.SphereGeometry(r,24,18),c);m.scale.z=.6;return m};
const strap=(pts,r,c)=>M(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(p=>new THREE.Vector3(...p))),40,r,12),c);
export const CLOTHES={
 tee:c=>{const m=mark(svgs.m,.25,other(c),.03);return[wrap(.2,.82,c),...sleeve(c),ring(.8,other(c),.017,.03),G(front(m,0,.5,.04))]},
 stripes:c=>[wrap(.2,.82,c),...sleeve(c),...[.29,.42,.55,.68].map(y=>ring(y,other(c),.026,.024)),...arms(()=>{const t=M(new THREE.TorusGeometry(.112,.02,12,40),other(c));t.rotation.x=Math.PI/2;return at(t,0,.055,0)})],
 polo:c=>{const o=other(c);const flap=s=>{const h=new THREE.Shape();h.moveTo(0,0);h.lineTo(s*.17,.03);h.lineTo(s*.12,-.12);h.closePath();return front(M(puff(h,.012,.022,8),o),s*.03,.765,.03)};
  return[wrap(.2,.82,c),...sleeve(c),ring(.79,o,.03,.02),flap(1),flap(-1),front(box(.075,.2,.03,o),0,.62,.032),front(dot(.02,c),0,.66,.056),front(dot(.02,c),0,.585,.056),ring(.225,o,.018,.03)]},
 hoodie:c=>{const hood=M(new THREE.TorusGeometry(.225,.075,20,64),c);hood.rotation.x=1.25;hood.scale.set(1.12,1.12,1.25);at(hood,0,.845,-.02);const pk=new THREE.Shape();pk.moveTo(-.1,.1);pk.lineTo(.1,.1);pk.lineTo(.17,-.02);pk.lineTo(.17,-.09);pk.lineTo(-.17,-.09);pk.lineTo(-.17,-.02);pk.closePath();
  const cord=s=>[strap([[s*.07,.79,.31],[s*.085,.7,.335],[s*.08,.6,.375]],.014,other(c)),at(M(new THREE.SphereGeometry(.024,20,16),other(c)),s*.08,.59,.378)];
  return[wrap(.17,.82,c,.055),ring(.185,c,.032,.045),...sleeve(c,-.13,.128),hood,front(M(puff(pk,.02,.03,8),c),0,.36,.04),...cord(1),...cord(-1)]},
 dress:c=>{const n=14,g=new THREE.LatheGeometry(new THREE.CatmullRomCurve3([[.33,.3],[.44,.175],[.475,.17],[.475,.2],[.4,.36],[.345,.47],[.27,.5]].map(p=>new THREE.Vector3(...p,0))).getPoints(50).map(p=>new THREE.Vector2(p.x,p.y)),280),p=g.attributes.position;
  for(let i=0;i<p.count;i++){const x=p.getX(i),z=p.getZ(i),y=p.getY(i),k=1+.055*Math.cos(Math.atan2(z,x)*n)*THREE.MathUtils.smoothstep(.5-y,0,.3);p.setX(i,x*k);p.setZ(i,z*k)}g.computeVertexNormals();const sk=M(g,c);sk.material.side=THREE.DoubleSide;
  return[wrap(.44,.8,c),sk,ring(.49,other(c),.03,.03),ring(.79,other(c),.016,.028)]},
 overalls:c=>{const o=other(c),st=s=>strap([[s*.13,.63,.335],[s*.15,.74,.275],[s*.165,.82,.17],[s*.15,.845,.04],[s*.13,.78,-.2]],.03,c);
  return[wrap(.02,.42,c,.045),ring(.42,c,.026,.035),front(box(.34,.27,.05,c,.024),0,.53,.035),front(box(.17,.1,.03,c,.014),0,.5,.072),st(1),st(-1),front(dot(.034,o),.125,.625,.07),front(dot(.034,o),-.125,.625,.07)]},
 tank:c=>{const o=other(c),st=s=>strap([[s*.13,.66,.285],[s*.15,.76,.225],[s*.155,.83,.1],[s*.15,.83,-.04],[s*.13,.7,-.25]],.036,c);return[wrap(.2,.7,c),st(1),st(-1),ring(.69,o,.017,.03),ring(.225,o,.018,.03)]},
 jersey:c=>{const o=other(c),n=new THREE.Shape();[[-.085,.13],[.09,.13],[.09,.075],[.01,-.13],[-.055,-.13],[.02,.07],[-.085,.07]].forEach((q,i)=>n[i?'lineTo':'moveTo'](...q));n.closePath();
  return[wrap(.2,.82,c),...sleeve(c),front(M(puff(n,.012,.02,8),o),0,.49,.032),ring(.8,o,.022,.03),ring(.26,o,.018,.024),ring(.225,o,.012,.03),...arms(()=>{const t=M(new THREE.TorusGeometry(.115,.022,12,40),o);t.rotation.x=Math.PI/2;return at(t,0,.02,0)})]},
 varsity:c=>{const o=other(c),btn=[.68,.57,.46,.35].map(y=>front(dot(.024,o),.045,y,.045)),m=mark(svgs.m,.13,o,.03);
  return[wrap(.19,.82,c,.05),...sleeve(o,-.13,.126),ring(.205,o,.034,.036),ring(.795,o,.032,.026),...[.7,.59,.48,.37,.28].map(y=>front(box(.014,.13,.02,o,.007),0,y,.046)),...btn,G(front(m,-.13,.6,.052)),...arms(()=>{const t=M(new THREE.TorusGeometry(.105,.03,12,40),c);t.rotation.x=Math.PI/2;return at(t,0,-.12,0)})]},
 track:c=>{const o=other(c),col=ring(.8,c,.05,.03);col.scale.z=1.5;return[wrap(.02,.3,c,.04),wrap(.2,.82,c,.052),ring(.215,c,.028,.042),...sleeve(c,-.13,.124),col,...[.74,.65,.56,.47,.38,.29].map(y=>front(box(.026,.115,.022,o,.01),0,y,.05)),front(dot(.026,o),0,.755,.075),...arms(()=>G(...[.04,-.04].map(y=>{const t=M(new THREE.TorusGeometry(.12,.015,12,40),o);t.rotation.x=Math.PI/2;return at(t,0,y,0)}))),ring(.62,o,.014,.05),ring(.575,o,.014,.05)]},
 sweater:c=>{const o=other(c),zig=(y,h)=>{const n=16,pts=[];for(let i=0;i<n*2;i++){const a=i*Math.PI/n,Y=y+(i%2?h:-h),R=girth(Y)+.052;pts.push(new THREE.Vector3(Math.sin(a)*R,Y,Math.cos(a)*R))}return M(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts,true,'catmullrom',.15),420,.016,10,true),o)};
  const nk=M(new THREE.TorusGeometry(.2,.062,20,72),c);nk.rotation.x=Math.PI/2;nk.scale.z=1.35;at(nk,0,.845,0);return[wrap(.18,.82,c,.05),ring(.195,c,.034,.042),...sleeve(c,-.13,.13),nk,zig(.5,.05),ring(.61,o,.015,.05),ring(.39,o,.015,.05)]},
 vest:c=>{const o=other(c),n=5,p=[[girth(.2)-.03,.22]];for(let i=0;i<=60;i++){const y=.18+.62*i/60;p.push([girth(y)+.045+.042*Math.abs(Math.sin(i/60*Math.PI*n)),y])}p.push([.2,.82]);const g=new THREE.LatheGeometry(p.map(q=>new THREE.Vector2(...q)),110),m=M(g,c);m.material.side=THREE.DoubleSide;const col=M(new THREE.TorusGeometry(.215,.058,20,72),c);col.rotation.x=Math.PI/2;col.scale.z=1.5;at(col,0,.835,0);
  return[m,col,...[.75,.66,.57,.48,.39,.3,.23].map(y=>front(box(.034,.11,.03,o,.014),0,y,.082)),front(dot(.03,o),0,.79,.1)]},
 island:c=>{const o=other(c),fl=(x,y,k=1)=>{const g=G(...[0,1,2,3,4].map(i=>{const a=i*Math.PI*.4+x*9,d=dot(.028*k,o);return at(d,Math.sin(a)*.038*k,Math.cos(a)*.038*k,0)}),at(dot(.018*k,c),0,0,.012));return front(g,x,y,.056)};
  const flap=s=>{const h=new THREE.Shape();h.moveTo(0,-.05);h.lineTo(s*.19,.04);h.lineTo(s*.15,-.13);h.closePath();return front(M(puff(h,.012,.022,8),c),s*.025,.76,.034)};
  return[wrap(.19,.82,c,.04,.02),...sleeve(c,-.01,.128),flap(1),flap(-1),fl(-.17,.6),fl(.15,.52,1.15),fl(-.07,.4,1.1),fl(.19,.33),fl(-.24,.32,.9),fl(.03,.27,.85),fl(-.27,.49,.8),fl(.25,.65,.75)]},
 barong:c=>{const o=other(c),sew=(x,r)=>strap([.7,.6,.5,.4,.3].map(y=>{const R=girth(y)+.045;return[x,y,Math.sqrt(R*R-x*x)]}),r,o),dia=[.64,.54,.44,.34].flatMap(y=>[-1,1].map(s=>{const b=front(box(.044,.044,.02,o,.008),s*.085,y,.042);b.rotateZ(Math.PI/4);return b}));
  const nk=M(new THREE.TorusGeometry(.212,.04,18,72),c);nk.rotation.x=Math.PI/2;nk.scale.z=1.4;at(nk,0,.825,0);return[wrap(.14,.82,c,.045,.015),...sleeve(c,-.13,.122),nk,sew(.14,.011),sew(-.14,.011),sew(.032,.009),sew(-.032,.009),...dia,...[.71,.61,.51].map(y=>front(dot(.017,o),0,y,.05)),...arms(()=>{const t=M(new THREE.TorusGeometry(.112,.016,12,40),o);t.rotation.x=Math.PI/2;return at(t,0,-.09,0)})]}};
const dome=(c,r=.297,a=1.32)=>{const m=M(new THREE.SphereGeometry(r,64,40,0,Math.PI*2,0,a),c);m.material.side=THREE.DoubleSide;return m};
const peak=c=>{const s=new THREE.Shape();s.moveTo(-.28,-.02);s.bezierCurveTo(-.33,.22,-.2,.37,0,.37);s.bezierCurveTo(.2,.37,.33,.22,.28,-.02);s.bezierCurveTo(.17,.1,-.17,.1,-.28,-.02);const m=M(puff(s,.016,.028,10),c);m.rotation.x=Math.PI/2-.1;return at(m,0,.115,.14)};
const hat=(tilt,...o)=>{const g=G(...o);g.rotation.x=tilt;return[at(g,0,1.1,0)]};
export const HATS={
 headband:c=>{const t=M(new THREE.TorusGeometry(.255,.052,14,50),c);t.rotation.x=1.4;return[at(t,0,1.2,0)]},
 cap:c=>{const b=M(new THREE.SphereGeometry(.04,24,18),other(c));b.scale.y=.6;const m=mark(svgs.m,.17,other(c),.03);m.rotation.x=-.42;return hat(-.1,dome(c),peak(c),at(b,0,.3,0),at(m,0,.185,.243))},
 visor:c=>{const w=M(new THREE.CylinderGeometry(.262,.288,.1,64,1,true),c);w.material.side=THREE.DoubleSide;const e=(y,r)=>{const t=M(new THREE.TorusGeometry(r,.018,14,64),c);t.rotation.x=Math.PI/2;return at(t,0,y,0)};return hat(-.1,at(w,0,.13,0),e(.178,.262),e(.082,.288),peak(c),at((()=>{const t=M(new THREE.TorusGeometry(.279,.017,12,64),other(c));t.rotation.x=Math.PI/2;return t})(),0,.13,0))},
 bucket:c=>{const m=M(lathe([[.28,.065],[.415,-.008],[.435,.0],[.42,.02],[.29,.1],[.262,.15],[.225,.285],[.17,.32],[0,.325]],80),c);m.material.side=THREE.DoubleSide;const t=M(new THREE.TorusGeometry(.272,.024,14,64),other(c));t.rotation.x=Math.PI/2;return hat(-.13,at(m,0,.05,0),at(t,0,.175,0))},
 beanie:c=>{const g=new THREE.SphereGeometry(.31,160,40,0,Math.PI*2,0,1.3),p=g.attributes.position;for(let i=0;i<p.count;i++){const x=p.getX(i),z=p.getZ(i),k=1+.022*Math.cos(Math.atan2(z,x)*22);p.setX(i,x*k);p.setZ(i,z*k);p.setY(i,p.getY(i)*1.12)}g.computeVertexNormals();const d=M(g,c);d.material.side=THREE.DoubleSide;const f=M(new THREE.TorusGeometry(.268,.058,20,72),c);f.rotation.x=Math.PI/2;f.scale.z=1.25;return hat(-.14,d,at(f,0,.12,0),at(M(new THREE.SphereGeometry(.095,40,30),other(c),{lump:.12,freq:9}),0,.4,0))},
 bow:c=>{const l=s=>{const m=M(new THREE.SphereGeometry(.14,40,30),c);m.scale.set(1,.72,.5);m.rotation.z=s*.38;return at(m,s*.135,.02,0)};const g=G(l(1),l(-1),M(new THREE.SphereGeometry(.058,30,20),other(c)));g.rotation.set(-.3,-.1,.3);at(g,-.13,1.4,.07);return[g]},
 crown:c=>{const n=6,g=new THREE.CylinderGeometry(.262,.236,.2,240,20,true),p=g.attributes.position;for(let i=0;i<p.count;i++){const k=(p.getY(i)+.1)/.2,a=Math.atan2(p.getZ(i),p.getX(i))+Math.PI/2;p.setY(i,-.1+k*(.09+.17*(1-Math.abs(Math.sin(a*n/2)))))}g.computeVertexNormals();const m=M(g,c);m.material.side=THREE.DoubleSide;
  const edge=[...Array(241)].map((_,i)=>{const a=i*Math.PI/120,y=.09+.17*(1-Math.abs(Math.sin((a+Math.PI/2)*n/2)));return new THREE.Vector3(Math.cos(a)*.26,y-.1,Math.sin(a)*.26)}),lip=M(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(edge.slice(0,-1),true),480,.016,10,true),c);
  const e=M(new THREE.TorusGeometry(.238,.04,16,64),c);e.rotation.x=Math.PI/2;const gem=[-.6,0,.6].map(a=>{const d=dot(.034,other(c));d.rotation.y=a;return at(d,Math.sin(a)*.272,.17,Math.cos(a)*.272)});
  const tips=[...Array(n)].map((_,i)=>{const a=i*Math.PI/3-Math.PI/2;return at(M(new THREE.SphereGeometry(.042,24,18),other(c)),Math.cos(a)*.262,.42,Math.sin(a)*.262)});return hat(-.1,at(m,0,.25,0),at(lip,0,.25,0),at(e,0,.17,0),...gem,...tips)},
 sunhat:c=>{const m=M(lathe([[.27,.075],[.5,-.005],[.56,.0],[.565,.022],[.5,.04],[.3,.105],[.272,.16],[.25,.27],[.17,.335],[0,.345]],96),c,{lump:.04});m.material.side=THREE.DoubleSide;const t=M(new THREE.TorusGeometry(.283,.034,16,72),other(c));t.rotation.x=Math.PI/2;t.scale.z=1.2;return hat(-.24,at(m,0,.07,0),at(t,0,.185,0))},
 flowers:c=>{const o=other(c),r=M(new THREE.TorusGeometry(.262,.026,14,72),DYE.sage);r.rotation.x=Math.PI/2;const fl=[-2.4,-1.7,-1.05,-.52,0,.52,1.05,1.7,2.4,3.14].map((a,i)=>{const k=i%2?.8:1.08,g=G(...[0,1,2,3,4].map(j=>{const b=j*Math.PI*.4,d=dot(.043*k,i%2?o:c);return at(d,Math.sin(b)*.052*k,Math.cos(b)*.052*k,0)}),at(dot(.032*k,i%2?c:o),0,0,.026));g.rotation.set(-.3,a,0,'YXZ');return at(g,Math.sin(a)*.285,.01,Math.cos(a)*.285)});return hat(-.16,at(r,0,.15,0),at(G(...fl),0,.155,0))},
 ears:c=>{const b=M(new THREE.TorusGeometry(.276,.03,14,60,Math.PI),c),ear=s=>{const e=M(new THREE.SphereGeometry(.1,40,30),c);e.scale.set(.8,2.1,.5);const i=M(new THREE.SphereGeometry(.07,36,26),other(c));i.scale.set(.7,2.1,.4);const g=G(at(e,0,.17,0),at(i,0,.16,.032));g.rotation.set(-.06,0,-s*.24);return at(g,s*.12,.24,0)};return hat(0,b,ear(1),ear(-1))}};
const EYES={
 round:()=>{const c=DYE.dark,r=[-.105,.105].map(x=>at(M(new THREE.TorusGeometry(.08,.016,14,48),c),x,1.1,.285));return[...r,strap([[-.03,1.115,.29],[0,1.125,.297],[.03,1.115,.29]],.014,c),strap([[.183,1.11,.27],[.25,1.12,.16],[.28,1.12,.02]],.014,c),strap([[-.183,1.11,.27],[-.25,1.12,.16],[-.28,1.12,.02]],.014,c)]},
 shades:()=>{const c='#1d2a22',r=[-.105,.105].map(x=>{const s=new THREE.Shape(),k=x>0?1:-1;s.moveTo(-.085,.05);s.lineTo(.085,.05);s.bezierCurveTo(.09,-.03,.05,-.075,0,-.075);s.bezierCurveTo(-.05,-.075,-.09,-.03,-.085,.05);const m=M(puff(s,.01,.018,8),c,{lump:.004});m.material.roughness=.25;m.material.clearcoat=.8;m.rotation.y=k*.28;return at(m,x,1.105,.27)});return[...r,strap([[-.04,1.14,.29],[0,1.145,.3],[.04,1.14,.29]],.016,c),strap([[.18,1.14,.26],[.25,1.14,.16],[.28,1.13,.02]],.015,c),strap([[-.18,1.14,.26],[-.25,1.14,.16],[-.28,1.13,.02]],.015,c)]},
 hearts:()=>{const c='#c4553f',r=[-.108,.108].map(x=>{const s=new THREE.Shape();s.moveTo(0,-.085);s.bezierCurveTo(-.13,.0,-.1,.09,-.045,.085);s.bezierCurveTo(-.015,.082,0,.06,0,.045);s.bezierCurveTo(0,.06,.015,.082,.045,.085);s.bezierCurveTo(.1,.09,.13,0,0,-.085);const m=M(puff(s,.01,.02,8),c,{lump:.004});m.material.roughness=.25;m.material.clearcoat=.8;m.rotation.y=x>0?.28:-.28;return at(m,x,1.105,.275)});return[...r,strap([[-.04,1.13,.295],[0,1.135,.303],[.04,1.13,.295]],.015,c),strap([[.18,1.13,.26],[.25,1.13,.16],[.28,1.13,.02]],.014,c),strap([[-.18,1.13,.26],[-.25,1.13,.16],[-.28,1.13,.02]],.014,c)]},
 goggles:()=>{const f=DYE.cream,l='#e0913a',b=M(new THREE.TorusGeometry(.272,.032,14,72),DYE.dark);b.rotation.x=Math.PI/2;b.scale.z=1.5;at(b,0,1.11,0);const s=rr(.4,.17,.08),fr=M(puff(s,.03,.03,8),f),gl=M(puff(rr(.33,.105,.05),.03,.024,8),l,{lump:.003});gl.material.roughness=.2;gl.material.clearcoat=.9;return[b,at(fr,0,1.105,.24),at(gl,0,1.105,.272)]}};
const PIECES={...CLOTHES,...HATS,...EYES,paddle:c=>{const p=paddle(c,C.cream);p.scale.setScalar(.21);p.rotation.set(-.15,0,-.5);return[at(p,.68,1.08,.34)]}};
const bare=c=>{const g=player(c,C.wood,0);g.children.splice(-1);g.children.splice(2,1);return g};
const picture=(w,h,f)=>{const cv=document.createElement('canvas');cv.width=w;cv.height=h;const x=cv.getContext('2d'),im=x.createImageData(w,h);for(let j=0;j<h;j++)for(let i=0;i<w;i++)f(((h-1-j)*w+i)*4,(j*w+i)*4,im.data);x.putImageData(im,0,0);
  const o=document.createElement('canvas');o.width=260;o.height=284;const y=o.getContext('2d');y.imageSmoothingQuality='high';y.drawImage(cv,0,0,260,284);return o.toDataURL('image/webp',.9)};
export async function wear(piece,dyes,N=96){
  svgs.m??=await(await fetch('m.svg')).text();const d=defs.p1h,[w,h]=d.s,cam=new THREE.PerspectiveCamera(d.cam.fov,w/h,.1,100);cam.position.set(...d.cam.pos);cam.lookAt(...d.cam.look);cam.updateMatrixWorld();
  const sp=new THREE.Box3().setFromObject(player(C.lime,C.wood,.22)).getBoundingSphere(new THREE.Sphere()),out={};
  const run=async(...o)=>{const s=new THREE.Scene(),g=G(...o);g.rotation.y=.22;s.add(g);const px=await gather(d,s,cam,sp,w,h,N);s.traverse(m=>{m.geometry?.dispose();m.material?.dispose?.()});return px};
  const each=(g,f)=>{g.traverse(m=>m.isMesh&&f(m));return g};
  if(piece==='body'){for(const n of dyes){const px=await run(bare(DYE[n]));out['body-'+n]=picture(w,h,(s,t,D)=>{const A=Math.min(1,px[s+3]);if(A>.002){for(let k=0;k<3;k++)D[t+k]=tm(px[s+k]/A);D[t+3]=A*255}})}return out}
  const lit=await run(bare(C.cream)),shaded=await run(bare(C.cream),each(G(...PIECES[piece](DYE.cream)),m=>{m.material=new THREE.MeshBasicMaterial({colorWrite:false,depthWrite:false})}));
  for(const n of dyes){const px=await run(each(bare(C.cream),m=>{m.material=new THREE.MeshBasicMaterial({colorWrite:false});m.renderOrder=-1}),G(...PIECES[piece](DYE[n]||C.cream)));
    out[EYES[piece]?piece:piece+'-'+n]=picture(w,h,(s,t,D)=>{const A=Math.min(1,px[s+3]);let q=0;if(lit[s+3]>.02){const a=tm(lit[s]/lit[s+3])+tm(lit[s+1]/lit[s+3]),b=tm(shaded[s]/lit[s+3])+tm(shaded[s+1]/lit[s+3]);q=Math.max(0,1-b/a)*Math.min(1,lit[s+3]);if(q<.012)q=0}
      const T=A+q*(1-A);if(T>.002){const dk=[24,20,12];for(let k=0;k<3;k++)D[t+k]=((A>.002?tm(px[s+k]/A)*A:0)+dk[k]*q*(1-A))/T;D[t+3]=T*255}})}
  return out}
// For colors from the wheel: the dyed part alone in plain grey, and its trim in a picture of its own. The app dyes the grey one.
const GREY='#b3b3b3';
export async function tint(piece,N=96){
  svgs.m??=await(await fetch('m.svg')).text();const d=defs.p1h,[w,h]=d.s,cam=new THREE.PerspectiveCamera(d.cam.fov,w/h,.1,100);cam.position.set(...d.cam.pos);cam.lookAt(...d.cam.look);cam.updateMatrixWorld();
  const sp=new THREE.Box3().setFromObject(player(C.lime,C.wood,.22)).getBoundingSphere(new THREE.Sphere()),out={},skin=piece==='body';
  const make=c=>skin?bare(c):G(...PIECES[piece](c)),isMain=(m,c)=>m.material.color.equals(new THREE.Color(c));
  const run=async(...o)=>{const s=new THREE.Scene(),g=G(...o);g.rotation.y=.22;s.add(g);const px=await gather(d,s,cam,sp,w,h,N);s.traverse(m=>{m.geometry?.dispose();m.material?.dispose?.()});return px};
  const each=(g,f)=>{const l=[];g.traverse(m=>m.isMesh&&l.push(m));l.forEach(f);return g},ghost=(m,depth)=>{m.material=new THREE.MeshBasicMaterial({colorWrite:false,depthWrite:depth,side:m.material.side});if(depth)m.renderOrder=-1};
  const body=()=>skin?G():each(bare(C.cream),m=>ghost(m,true));
  const lit=skin?null:await run(bare(C.cream)),shaded=skin?null:await run(bare(C.cream),each(make(DYE.cream),m=>ghost(m,false)));
  const main=await run(body(),each(make(GREY),m=>isMain(m,GREY)||ghost(m,false)));
  out[piece]=picture(w,h,(s,t,D)=>{const A=Math.min(1,main[s+3]);let q=0;if(lit&&lit[s+3]>.02){const a=tm(lit[s]/lit[s+3])+tm(lit[s+1]/lit[s+3]),b=tm(shaded[s]/lit[s+3])+tm(shaded[s+1]/lit[s+3]);q=Math.max(0,1-b/a)*Math.min(1,lit[s+3]);if(q<.012)q=0}
    const T=A+q*(1-A);if(T>.002){const dk=[24,20,12];for(let k=0;k<3;k++)D[t+k]=((A>.002?tm(main[s+k]/A)*A:0)+dk[k]*q*(1-A))/T;D[t+3]=T*255}});
  for(const [name,c] of skin||piece==='paddle'?[['trim',GREY]]:[['cream',GREY],['dark',DYE.cream]]){let n=0;const g=each(make(c),m=>isMain(m,c)?ghost(m,true):n++);if(!n)continue;
    const px=await run(body(),g);out[piece+'-'+name]=picture(w,h,(s,t,D)=>{const A=Math.min(1,px[s+3]);if(A>.002){for(let k=0;k<3;k++)D[t+k]=tm(px[s+k]/A);D[t+3]=A*255}})}
  return out}
window.tint=tint;window.wear=wear;window.render=render;window.ready=true;
