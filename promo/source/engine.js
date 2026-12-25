import {THREE,C,M,at,G,puff,tm,halton,player,ball,paddle,DYE,CLOTHES,HATS,EYES,svgs,loadMarks,clay,RoundedBoxGeometry,SVGLoader,rr,mark} from '/parts.js';
export const W=1080,H=1920;
export const cl=(v,a=0,b=1)=>Math.min(b,Math.max(a,v)),mix=(a,b,k)=>Array.isArray(a)?a.map((v,i)=>v+(b[i]-v)*k):a+(b-a)*k;
export const seg=(t,a,b)=>cl((t-a)/(b-a)),ss=k=>k*k*(3-2*k),sss=k=>k*k*k*(k*(6*k-15)+10),out=k=>1-(1-k)**3,inn=k=>k**3,io=k=>k<.5?4*k**3:1-(-2*k+2)**3/2;
export const back=(k,s=1.9)=>k<=0?0:1+(s+1)*(k-1)**3+s*(k-1)**2;
export const spring=(t,f=2.6,d=6)=>t<=0?0:1-Math.exp(-d*t)*(Math.cos(2*Math.PI*f*t)+d/(2*Math.PI*f)*Math.sin(2*Math.PI*f*t));
export const ring=(t,f=3,d=5)=>t<=0?0:Math.exp(-d*t)*Math.sin(2*Math.PI*f*t); // a wobble that dies out
export const keys=(t,k,e=io)=>{if(t<=k[0][0])return k[0][1];for(let i=1;i<k.length;i++)if(t<k[i][0])return mix(k[i-1][1],k[i][1],(k[i][2]||e)((t-k[i-1][0])/(k[i][0]-k[i-1][0])));return k.at(-1)[1]};
export const rnd=s=>{const x=Math.sin(s*127.1+311.7)*43758.5453;return x-Math.floor(x)};

export const canvas=document.createElement('canvas');canvas.width=W;canvas.height=H;document.body.append(canvas);const ctx=canvas.getContext('2d',{alpha:false});
const gl=new THREE.WebGLRenderer({antialias:false,alpha:false,preserveDrawingBuffer:true,powerPreference:'high-performance'});gl.shadowMap.enabled=true;gl.shadowMap.type=THREE.PCFShadowMap;gl.toneMapping=THREE.NoToneMapping;gl.outputColorSpace=THREE.LinearSRGBColorSpace;gl.shadowMap.autoUpdate=true;
export const maxAniso=gl.capabilities.getMaxAnisotropy();
const qs=new THREE.Scene(),oc=new THREE.OrthographicCamera(-1,1,1,-1,0,1),vs='varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}';
const add=new THREE.ShaderMaterial({uniforms:{t:{value:null},k:{value:1}},vertexShader:vs,fragmentShader:'uniform sampler2D t;uniform float k;varying vec2 v;void main(){gl_FragColor=texture2D(t,v)*k;}',blending:THREE.CustomBlending,blendSrc:THREE.OneFactor,blendDst:THREE.OneFactor,blendSrcAlpha:THREE.OneFactor,blendDstAlpha:THREE.OneFactor,depthTest:false,depthWrite:false,transparent:true});
const fin=new THREE.ShaderMaterial({uniforms:{t:{value:null},glow:{value:0},f:{value:0},sat:{value:1}},vertexShader:vs,depthTest:false,depthWrite:false,fragmentShader:`uniform sampler2D t;uniform float glow,f,sat;varying vec2 v;
 float n(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
 void main(){vec3 c=texture2D(t,v).rgb;vec2 q=(v-vec2(.5,.55))*vec2(1.,1.25);float r=dot(q,q);c*=1.06-.2*r;c+=glow*.18*exp(-r*7.);
 float l=dot(c,vec3(.2126,.7152,.0722));c=mix(vec3(l)*vec3(.93,.98,1.07),c,sat);
 c*=.98;c=mix(c,.7+.3*(1.-exp(-(c-.7)/.3)),step(.7,c));c=mix(12.92*c,1.055*pow(max(c,0.),vec3(1./2.4))-.055,step(.0031308,c));c+=(n(gl_FragCoord.xy+f)-.5)*.012;gl_FragColor=vec4(c,1.);}`});
const quad=new THREE.Mesh(new THREE.PlaneGeometry(2,2),add);qs.add(quad);
let rt,acc,rw=0;const size=k=>{const w=Math.round(W*k),h=Math.round(H*k);if(rw===w)return;rw=w;rt?.dispose();acc?.dispose();rt=new THREE.WebGLRenderTarget(w,h,{type:THREE.HalfFloatType});acc=new THREE.WebGLRenderTarget(w,h,{type:THREE.HalfFloatType,minFilter:THREE.LinearFilter,magFilter:THREE.LinearFilter});gl.setSize(w,h,false)};
const sun=()=>{const l=new THREE.DirectionalLight('#fff',1);l.castShadow=true;l.shadow.bias=-.0006;l.shadow.radius=window.SOFT??3;return l};
// A stage: its own scene, ground, lights and camera. place(t) poses everything for one moment.
export function stage({center=[0,.6,0],radius=7,bg='#f7e4cf',ground=-.85,shade=.42,map=1536,key=2.95,amb=.9}={}){
 const s=new THREE.Scene(),cam=new THREE.PerspectiveCamera(30,W/H,.5,120),k=sun(),y=sun(),h=new THREE.HemisphereLight('#fff6e8','#b79c84',amb);k.color.set('#fff0d8');k.intensity=key;y.color.set('#eaf3ff');y.intensity=1.45;s.add(k,k.target,y,y.target,h);
 const g=new THREE.Mesh(new THREE.PlaneGeometry(200,200),new THREE.ShadowMaterial({color:'#3a1f10',opacity:shade}));g.rotation.x=-Math.PI/2;g.position.y=ground;g.receiveShadow=true;if(shade)s.add(g);
 const st={s,cam,k,y,g,h,key,bg:new THREE.Color(bg),center:new THREE.Vector3(...center),radius,map,glow:0,sat:1,keydir:[-.62,1.05,.72],place(){},over(){},
  view(look,az,el,d,fov=30,roll=0){cam.fov=fov;cam.position.set(look[0]-d*Math.cos(el)*Math.cos(az),look[1]+d*Math.sin(el),look[2]+d*Math.cos(el)*Math.sin(az));cam.up.set(0,1,0);cam.lookAt(...look);if(roll)cam.rotateZ(roll);cam.updateProjectionMatrix();cam.updateMatrixWorld()},
  light(){const r=st.radius;for(const l of[k,y]){l.shadow.mapSize.set(st.map,st.map);const c=l.shadow.camera;c.left=c.bottom=-r;c.right=c.top=r;c.near=.1;c.far=r*4;l.shadow.normalBias=r*.005;c.updateProjectionMatrix();l.target.position.copy(st.center)}}};
 st.light();return st}
const v3=new THREE.Vector3(),b1=new THREE.Vector3(),b2=new THREE.Vector3();
export function shootStage(st,t,{N=12,k=1,shutter=1/110}={}){size(k);const w=rw,h=Math.round(H*k);
 gl.setRenderTarget(acc);gl.setClearColor(0,0);gl.clear();st.light();
 // light directions follow the camera a little, like the app's pictures
 for(let i=1;i<=N;i++){st.place(t+((i-.5)/N-.5)*shutter);const a=halton(i,2),b=halton(i,3),e=halton(i,5),f=halton(i,7);
  b1.setFromMatrixColumn(st.cam.matrixWorld,0);b2.subVectors(st.cam.position,st.center).setY(0).normalize();const kd=st.keydir;
  v3.set(0,kd[1]+(b-.5)*.5,0).addScaledVector(b1,kd[0]+(a-.5)*.75).addScaledVector(b2,kd[2]+(e-.5)*.75).normalize();st.k.position.copy(st.center).addScaledVector(v3,st.radius*2);st.k.intensity=st.key;
  const ph=e*Math.PI*2,yy=Math.sqrt(a)*.97+.03,q=Math.sqrt(1-Math.min(1,yy*yy));v3.set(Math.cos(ph)*q,yy,Math.sin(ph)*q).addScaledVector(b2,.35).normalize();st.y.position.copy(st.center).addScaledVector(v3,st.radius*2);
  st.cam.setViewOffset(w,h,b-.5,f-.5,w,h);gl.setRenderTarget(rt);gl.setClearColor(st.bg,1);gl.clear();gl.render(st.s,st.cam);
  add.uniforms.t.value=rt.texture;add.uniforms.k.value=1/N;quad.material=add;gl.setRenderTarget(acc);gl.autoClear=false;gl.render(qs,oc);gl.autoClear=true}
 st.cam.clearViewOffset();fin.uniforms.t.value=acc.texture;fin.uniforms.glow.value=st.glow;fin.uniforms.sat.value=st.sat;fin.uniforms.f.value=(t*60)%97;quad.material=fin;gl.setRenderTarget(null);gl.render(qs,oc);
 ctx.imageSmoothingQuality='high';ctx.drawImage(gl.domElement,0,0,W,H)}
export const project=(st,x,y,z)=>{v3.set(x,y,z).project(st.cam);return[(v3.x+1)*W/2,(1-v3.y)*H/2]};

// Clay lumps stay put on each piece: remember where it sat when it was made.
let salt=0;export function settle(root){root.updateMatrixWorld(true);const inv=root.matrixWorld.clone().invert(),o=new THREE.Matrix4().makeTranslation(++salt*3.7%50,0,salt*5.3%50);root.traverse(m=>{if(m.isMesh&&m.material.userData.rest)m.material.userData.rest.copy(o).multiply(inv).multiply(m.matrixWorld)});return root}
// ---- Characters: the app's own players, with their pieces hung on joints so they can move.
const HEAD=[0,.9,0],AR=[.243,.731,.08],AL=[-.27,.634,.04];
export function actor(look,o={}){const [body,clothes,cd,hat,hd,glasses,pad]=look.split('.');const col=c=>DYE[c]||c;
 const src=player(col(body),col(hd),0),[b,h,band,e1,e2,arm,arm2,p0]=src.children.slice();const p=pad===hd?p0:(()=>{const q=paddle(col(pad),C.cream);q.scale.setScalar(.21);q.rotation.set(-.15,0,-.5);return at(q,.68,1.08,.34)})();
 const j=(piv)=>{const g=G();g.position.set(...piv);return g},root=G(),sq=G(),tor=G(),head=j(HEAD),r=j(AR),l=j(AL);root.add(sq);sq.add(tor);tor.add(head,r,l);
 const hang=(j,...ms)=>ms.forEach(m=>{m.position.sub(j.position);j.add(m)});tor.add(b);hang(head,h,e1,e2,...(hat==='headband'?[band]:hat==='none'?[]:HATS[hat](col(hd))));if(glasses!=='none')hang(head,...EYES[glasses]());
 hang(r,arm,p);hang(l,arm2);if(clothes!=='none')for(const m of CLOTHES[clothes](col(cd))){if(Math.abs(m.position.x-.36)<1e-6)hang(r,m);else if(Math.abs(m.position.x+.34)<1e-6)hang(l,m);else tor.add(m)}
 if(o.noPaddle)r.remove(p);settle(root);const a={root,sq,tor,head,r,l,p,e:[e1,e2],seed:o.seed??salt,
  // everything about a pose in one call; anything left out rests
  pose({x=0,y=0,z=0,ry=0,s=1,sq:q=0,lean=[0,0],head:hh=[0,0,0],r:rr=[0,0,0],l:ll=[0,0,0],blink=0,show=true}={}){root.visible=show&&s>.002;root.position.set(x,y,z);root.rotation.y=ry;root.scale.setScalar(Math.max(s,.001));const k=1+q;sq.scale.set(1/Math.sqrt(k),k,1/Math.sqrt(k));tor.rotation.set(lean[0],0,lean[1]);head.rotation.set(...hh);r.rotation.set(...rr);l.rotation.set(...ll);a.e.forEach(e=>e.scale.set(1,1-.88*blink,1))}};return a}
export const blink=(t,s)=>{const p=2.3+rnd(s)*1.6,u=(t+rnd(s+9)*p)%p;return u<.14?Math.sin(u/.14*Math.PI):0};
// Idle life: breathing, small sways, blinks.
export const idle=(t,s)=>({sq:.018*Math.sin(t*4.2+s*2.1),lean:[.02*Math.sin(t*2.1+s),.035*Math.sin(t*1.7+s*3)],head:[.04*Math.sin(t*1.9+s*1.3),.1*Math.sin(t*1.1+s*2.7),.04*Math.sin(t*1.5+s)],r:[.06*Math.sin(t*2.3+s),0,.05*Math.sin(t*2+s*1.7)],l:[0,0,.08*Math.sin(t*2.2+s*.7)],blink:blink(t,s)});
export const join=(a,b)=>{const o={...a};for(const k in b)o[k]=Array.isArray(b[k])&&a[k]?a[k].map((v,i)=>v+b[k][i]):(k==='sq'||k==='y'||k==='lean')&&a[k]!=null?a[k]+b[k]:b[k];return o};
// One hop: k 0..1. Squash, stretch up, land with a squash.
export const hop=(k,h=.5)=>{if(k<=0||k>=1)return{y:0,sq:0,k:cl(k)};const a=.18,b=.86;if(k<a){const u=Math.sin(k/a*Math.PI/2);return{y:0,sq:-.2*u,k:0}}if(k<b){const u=(k-a)/(b-a);return{y:4*h*u*(1-u),sq:.2*Math.sin(cl(u*1.15)*Math.PI)*(1-u)-.2*(1-cl(u*7)),k:u}}const u=(k-b)/(1-b);return{y:0,sq:-.2*Math.sin(u*Math.PI)*(1-u*.4),k:1}};
export const hops=(t,t0,pts,d=.36,h=.45)=>{const n=pts.length-1,u=(t-t0)/d,i=cl(Math.floor(u),0,n-1),q=hop(cl(u-i),h),a=pts[i],b=pts[i+1];return{x:mix(a[0],b[0],q.k),z:mix(a[1],b[1],q.k),y:q.y,sq:u<0||u>=n?0:q.sq,ry:Math.atan2(b[0]-a[0],b[1]-a[1]),moving:u>=0&&u<n}};
export const turn=(a,b,k)=>{let d=(b-a)%(Math.PI*2);if(d>Math.PI)d-=Math.PI*2;if(d<-Math.PI)d+=Math.PI*2;return a+d*k};
export const swing=(t,h)=>{const u=t-h;if(u<-.32||u>.5)return{r:[0,0,0],lean:[0,0],sq:0,tw:0};const k=u<-.1?-ss(seg(u,-.32,-.1)):u<.1?mix(-1,1.15,ss(seg(u,-.1,.1))):1.15*(1-ss(seg(u,.1,.5)));return{r:[-.25*Math.abs(k),-1.05*k,.1*k],lean:[.1*k,0],sq:.05*Math.max(0,k),tw:.45*k}};

// ---- Clay lettering
let L;const GL={};export async function start(fonts=true){await loadMarks();L=await(await fetch('/letters.json')).json();await Promise.all(['800 60px J','700 60px J','600 60px J','500 60px J','60px Pa'].map(f=>document.fonts.load(f)))}
const R=200;// letter size the sprites are made at
const letterStage=()=>{const s=new THREE.Scene(),c=new THREE.OrthographicCamera(-1,1,1,-1,.1,20);return{s,c}};
function glyph(ch,color){const key=ch+color;if(GL[key])return GL[key];const g=L.g[ch];if(!g)throw Error('no letter '+ch);
 const sh=new SVGLoader().parse(g.svg).paths.flatMap(p=>SVGLoader.createShapes(p));const geo=new THREE.ExtrudeGeometry(sh,{depth:26,bevelEnabled:true,bevelThickness:26,bevelSize:13,bevelOffset:-6,bevelSegments:10,curveSegments:14});geo.scale(1/500,-1/500,1/500);geo.translate(-.1,1.1,0);for(const n of['position','normal']){const q=geo.attributes[n];for(let i=0;i<q.count;i+=3)for(let c=0;c<3;c++){const u=q.array[(i+1)*3+c];q.array[(i+1)*3+c]=q.array[(i+2)*3+c];q.array[(i+2)*3+c]=u}}
 const m=M(geo,color,{lump:.012,freq:9});m.material.side=THREE.DoubleSide;const {s,c}=letterStage();s.add(m);settle(m);const w=g.w+.4,h=1.7;c.left=-w/2;c.right=w/2;c.top=h/2;c.bottom=-h/2;c.position.set(g.w/2-.32,.36-.4,5);c.lookAt(g.w/2,.36,0);c.updateProjectionMatrix();c.updateMatrixWorld();
 const pw=Math.round(w*R),ph=Math.round(h*R),t1=new THREE.WebGLRenderTarget(pw,ph,{type:THREE.HalfFloatType}),t2=new THREE.WebGLRenderTarget(pw,ph,{type:THREE.FloatType}),k=sun(),y=sun(),am=new THREE.HemisphereLight('#fff6e8','#b79c84',1.15);for(const l of[k,y]){l.shadow.mapSize.set(512,512);const q=l.shadow.camera;q.left=q.bottom=-1.2;q.right=q.top=1.2;q.near=.1;q.far=8;l.shadow.normalBias=.008;l.target.position.set(g.w/2,.36,0);s.add(l,l.target)}s.add(am);k.color.set('#fff0d8');k.intensity=2.7;y.color.set('#eaf3ff');y.intensity=1.4;
 gl.setRenderTarget(t2);gl.setClearColor(0,0);gl.clear();const N=40;for(let i=1;i<=N;i++){const a=halton(i,2),b=halton(i,3),e=halton(i,5),f=halton(i,7);k.position.set(g.w/2-1.7+(a-.5)*2,.36+3+(b-.5)*1.4,2.6+(e-.5)*2);const ph2=e*6.283,q=Math.sqrt(a);y.position.set(g.w/2+Math.cos(ph2)*q*3,.36+Math.sin(ph2)*q*3+.6,3);
  c.setViewOffset(pw,ph,b-.5,f-.5,pw,ph);gl.setRenderTarget(t1);gl.setClearColor(0,0);gl.clear();gl.render(s,c);add.uniforms.t.value=t1.texture;add.uniforms.k.value=1/N;quad.material=add;gl.setRenderTarget(t2);gl.autoClear=false;gl.render(qs,oc);gl.autoClear=true}
 const px=new Float32Array(pw*ph*4);gl.readRenderTargetPixels(t2,0,0,pw,ph,px);t1.dispose();t2.dispose();geo.dispose();const cv=document.createElement('canvas');cv.width=pw;cv.height=ph;const x=cv.getContext('2d'),im=x.createImageData(pw,ph);
 for(let j=0;j<ph;j++)for(let i=0;i<pw;i++){const S=((ph-1-j)*pw+i)*4,T=(j*pw+i)*4,A=Math.min(1,px[S+3]);if(A>.002){for(let n=0;n<3;n++)im.data[T+n]=tm(px[S+n]/A);im.data[T+3]=A*255}}x.putImageData(im,0,0);
 return GL[key]={cv,w:g.w,cw:w,ch:h}}
// A headline. Words in *stars* take the accent color. Lines are split with |.
export function words(str,{size=118,y=330,color='#17402a',accent='#e0662f',t0=0,t1=1e9,step=.022,x=W/2,lead=1.08,shadow=.3}={}){let hot=false,n=0;const lines=str.split('|').map(l=>{const o=[];let w=0,prev='';for(const ch of l){if(ch==='*'){hot=!hot;continue}if(ch===' '){w+=.24;prev='';n++;continue}const g=glyph(ch,hot?accent:color);w+=(L.kern[prev+ch]||0);o.push({g,x:w,i:n++,ch});w+=g.w-.012;prev=ch}return{o,w}});const wide=Math.max(...lines.map(l=>l.w))*size;const k=Math.min(1,(W-96)/wide),s=size*k;
 return t=>{if(t<t0-.05||t>t1+.5)return;ctx.save();lines.forEach((l,j)=>{for(const c of l.o){const u=t-t0-c.i*step,v=t-t1-c.i*step*.35;if(u<=0)continue;const a=spring(u,2.3,8.5),e=v>0?inn(cl(v/.26)):0;if(e>=1)continue;const sc=a*(1-e),px=x+(c.x-l.w/2+c.g.w/2)*s,py=y+j*s*lead+(1-cl(u/.22))*46-e*70+Math.sin(t*2.1+c.i*.5)*1.6;
   ctx.setTransform(1,0,0,1,px,py-.36*s);ctx.rotate((1-a)*-.5*(rnd(c.i+3)-.3)+e*.4*(rnd(c.i)-.5));ctx.scale(sc*(1+.12*ring(u,2.3,8)),sc*(1-.12*ring(u,2.3,8)));ctx.shadowColor=`rgba(58,31,16,${shadow})`;ctx.shadowBlur=s*.12;ctx.shadowOffsetY=s*.09;ctx.shadowOffsetX=s*.02;ctx.drawImage(c.g.cv,-c.g.cw*s/2,-c.g.ch*s/2,c.g.cw*s,c.g.ch*s)}});ctx.restore()}}
export {ctx,gl,THREE};
// Flat pictures inside the scene (phone screens, speech bubbles): shown in their true colors.
export function screenMat(tex){tex.colorSpace=THREE.SRGBColorSpace;tex.anisotropy=maxAniso;tex.generateMipmaps=true;tex.minFilter=THREE.LinearMipmapLinearFilter;return new THREE.ShaderMaterial({uniforms:{t:{value:tex},dim:{value:1}},transparent:true,vertexShader:'varying vec2 v;void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',fragmentShader:'uniform sampler2D t;uniform float dim;varying vec2 v;void main(){vec4 q=texture2D(t,v);vec3 c=min(q.rgb,.985)*dim;c=mix(c/.98,.7-.3*log(max(1.-(c/.98*.98-.7)/.3,.03)),step(.7,c));gl_FragColor=vec4(c,q.a);}'})}
export function paint(w,h,draw){const c=document.createElement('canvas');c.width=w;c.height=h;draw(c.getContext('2d'),w,h);const t=new THREE.CanvasTexture(c);return{c,x:c.getContext('2d'),t}}
export function bubble(text,{w=2.3,h=.78,bg=C.cream,ink='#14261b',size=88,tail=-1,icon}={}){const g=G(),sh=rr(w,h,h*.42),b=M(puff(sh,.05,.09),bg);const tl=M(new THREE.SphereGeometry(.12,30,20),bg);tl.scale.set(1.1,1.5,.7);tl.rotation.z=tail*-.5;at(tl,tail*w*.22,-h*.56,.05);const p=paint(Math.round(w*400),Math.round(h*400),(x,W,H)=>{x.fillStyle=ink;x.font=`800 ${size*1.6}px J`;x.textBaseline='middle';x.textAlign='center';const L=text.split('|');L.forEach((l,i)=>x.fillText(l,W/2+(icon?100:0),H/2+(i-(L.length-1)/2)*size*1.75))});
 const pl=new THREE.Mesh(new THREE.PlaneGeometry(w,h),screenMat(p.t));pl.position.z=.16;g.add(b,tl,pl);if(icon){icon.position.set(-w/2+.42,0,.25);g.add(icon)}settle(g);return g}

export function spriteBall(px){const {s,c}=letterStage(),b=ball(1);s.add(b);settle(b);c.left=c.bottom=-1.02;c.right=c.top=1.02;c.position.set(0,0,5);c.lookAt(0,0,0);c.updateProjectionMatrix();c.updateMatrixWorld();const k=new THREE.DirectionalLight('#fff0d8',2.6),h=new THREE.HemisphereLight('#fff6e8','#a98d6a',1.7);k.position.set(-2,3,3);s.add(k,h);const t1=new THREE.WebGLRenderTarget(px,px,{type:THREE.HalfFloatType}),t2=new THREE.WebGLRenderTarget(px,px,{type:THREE.FloatType});gl.setRenderTarget(t2);gl.setClearColor(0,0);gl.clear();for(let i=1;i<=8;i++){c.setViewOffset(px,px,halton(i,2)-.5,halton(i,3)-.5,px,px);gl.setRenderTarget(t1);gl.setClearColor(0,0);gl.clear();gl.render(s,c);add.uniforms.t.value=t1.texture;add.uniforms.k.value=1/8;quad.material=add;gl.setRenderTarget(t2);gl.autoClear=false;gl.render(qs,oc);gl.autoClear=true}
 const q=new Float32Array(px*px*4);gl.readRenderTargetPixels(t2,0,0,px,px,q);t1.dispose();t2.dispose();const cv=document.createElement('canvas');cv.width=cv.height=px;const x=cv.getContext('2d'),im=x.createImageData(px,px);for(let j=0;j<px;j++)for(let i=0;i<px;i++){const S=((px-1-j)*px+i)*4,T=(j*px+i)*4,A=Math.min(1,q[S+3]);if(A>.002){for(let n=0;n<3;n++)im.data[T+n]=tm(q[S+n]/A);im.data[T+3]=A*255}}x.putImageData(im,0,0);return cv}
