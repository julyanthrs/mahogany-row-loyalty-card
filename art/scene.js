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
export async function render(name,N=96,k=1){
  if(!svgs.logo){svgs.logo=await(await fetch('logo.svg')).text();svgs.m=await(await fetch('m.svg')).text()}
  const d=defs[name],[w,h]=d.s.map(v=>Math.round(v*k)),scene=new THREE.Scene(),obj=d.o();scene.add(obj);
  let hold;if(d.hold){hold=d.hold();hold.traverse(m=>{if(m.isMesh){m.material=new THREE.MeshBasicMaterial({colorWrite:false});m.castShadow=false;m.renderOrder=-1}});scene.add(hold)}
  if(d.bg)scene.background=new THREE.Color(d.bg);
  const cam=new THREE.PerspectiveCamera(d.cam.fov,w/h,.1,100);cam.position.set(...d.cam.pos);cam.lookAt(...d.cam.look);cam.updateMatrixWorld();
  const box=new THREE.Box3().setFromObject(obj),sp=box.getBoundingSphere(new THREE.Sphere());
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
  const px=new Float32Array(w*h*4);renderer.readRenderTargetPixels(acc,0,0,w,h,px);
  const cv=document.createElement('canvas');cv.width=w;cv.height=h;const x=cv.getContext('2d'),im=x.createImageData(w,h);
  const tm=v=>{v=v*.98;v=v<.7?v:.7+.3*(1-Math.exp(-(v-.7)/.3));return 255*(v<=.0031308?12.92*v:1.055*v**(1/2.4)-.055)};
  for(let j=0;j<h;j++)for(let i=0;i<w;i++){const s=((h-1-j)*w+i)*4,t=(j*w+i)*4,A=Math.min(1,px[s+3]);if(A>.002){im.data[t]=tm(px[s]/A);im.data[t+1]=tm(px[s+1]/A);im.data[t+2]=tm(px[s+2]/A);im.data[t+3]=A*255}}
  x.putImageData(im,0,0);cam.clearViewOffset();let track=null;
  if(d.track){const P=(X,Y,Z)=>{const v=new THREE.Vector3(X,Y,Z).project(cam);return[+((v.x+1)*50).toFixed(2),+((1-v.y)*50).toFixed(2)]};const A=[-2.1,1.25,-.3],B=[2.1,1.3,-.3];track={spots:SPOTS.map(([x,z])=>P(x,.13,z)),ball:[]};for(let i=0;i<=16;i++){const t=i/16,X=A[0]+(B[0]-A[0])*t,Y=A[1]+(B[1]-A[1])*t+4*1.15*t*(1-t),Z=-.3+t*.5;track.ball.push([...P(X,Y,Z),...P(X,.13,Z)])}}
  rt.dispose();acc.dispose();scene.traverse(o=>{o.geometry?.dispose();o.material?.dispose?.()});
  return{png:cv.toDataURL('image/png'),track}}
window.render=render;window.ready=true;
