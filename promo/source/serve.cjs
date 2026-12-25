// Serves the film page. The clay models come straight from the project's art/scene.js, so the players are the very same ones.
const http=require('http'),fs=require('fs'),path=require('path');
const P=path.join(__dirname,'../..').replaceAll('\\','/'),NM=path.join(P,'art/node_modules');
const parts=()=>{let s=fs.readFileSync(P+'/art/scene.js','utf8').replace(/\r/g,'');const cut=(a,b,to='')=>{const i=s.indexOf(a),j=s.indexOf(b,i);if(i<0||j<0)throw Error('cut '+a);s=s.slice(0,i)+to+s.slice(j)};
 const rep=(a,b)=>{if(!s.includes(a))throw Error('rep '+a);s=s.replace(a,()=>b)};
 // the lumps in the clay stick to each piece while it moves
 rep('s.vertexShader=s.vertexShader.replace',"s.uniforms.uRest={value:m.userData.rest};s.uniforms.uLF={value:new THREE.Vector2(lump,freq)};\n    s.vertexShader=s.vertexShader.replace");
 rep('m.emissive=new THREE.Color(color)','m.userData.rest=new THREE.Matrix4();m.emissive=new THREE.Color(color)');rep('varying vec3 vOP;\').replace','varying vec3 vOP;varying float vSc;uniform mat4 uRest;\').replace');rep('vOP=(modelMatrix*vec4(position,1.)).xyz','vSc=min(1.,length(modelMatrix[0].xyz)/length(uRest[0].xyz));vOP=(uRest*vec4(position,1.)).xyz');
 rep("varying vec3 vOP;'+NOISE","varying vec3 vOP;varying float vSc;uniform vec2 uLF;'+NOISE");rep('float h=${lump.toFixed(4)}*(gn(vOP*${freq.toFixed(2)})+.28*gn(vOP*${(freq*3.7).toFixed(2)})+.05*gn(vOP*${(freq*14).toFixed(2)}));','float h=uLF.x*vSc*(gn(vOP*uLF.y)+.28*gn(vOP*uLF.y*3.7));');
 rep('new THREE.SphereGeometry(r,300,200)','new THREE.SphereGeometry(r,...(window.BALL||[96,64]))');
 cut('const ISO=','const halton');cut('async function gather','// ---- Wardrobe',"const svgs={};export const loadMarks=async()=>{svgs.logo=await(await fetch('/art/logo.svg')).text();svgs.m=await(await fetch('/art/m.svg')).text()};\n");
 s=s.slice(0,s.indexOf('const bare='));
 return s+'\nexport{THREE,C,M,at,G,lathe,shapes,puff,rr,mark,trophy,gift,bell,calendar,tree,player,court,logo,svgs,halton,tm,EYES,other,RoundedBoxGeometry,SVGLoader,L,W};'};
const T={'.js':'text/javascript','.svg':'image/svg+xml','.html':'text/html','.json':'application/json','.woff2':'font/woff2','.webp':'image/webp','.png':'image/png'};
const page='<!doctype html><style>@font-face{font-family:J;src:url(/f/j.woff2);font-weight:200 800}@font-face{font-family:Pa;src:url(/f/p.woff2)}body{margin:0;background:#333}canvas{height:100vh}</style><script type=importmap>{"imports":{"three":"/nm/three/build/three.module.js","three/addons/":"/nm/three/examples/jsm/"}}</script><script type=module src=/film.js></script>';
module.exports=(onFrame)=>new Promise(ok=>{const srv=http.createServer((q,r)=>{const u=decodeURIComponent(q.url.split('?')[0]);
 if(q.method==='POST'){const b=[];q.on('data',d=>b.push(d));q.on('end',async()=>{await onFrame(Buffer.concat(b),q.url);r.end('ok')});return}
 if(u==='/')return r.setHeader('content-type','text/html'),r.end(page);if(u==='/parts.js')return r.setHeader('content-type','text/javascript'),r.end(parts());
 const f=u==='/f/j.woff2'?P+'/node_modules/@fontsource-variable/plus-jakarta-sans/files/plus-jakarta-sans-latin-wght-normal.woff2':u==='/f/p.woff2'?P+'/node_modules/@fontsource/pacifico/files/pacifico-latin-400-normal.woff2':u.startsWith('/nm/')?path.join(NM,u.slice(4)):u.startsWith('/art/')?P+u:u.startsWith('/pub/')?P+'/public/art/'+u.slice(5):path.join(__dirname,path.normalize(u));
 fs.readFile(f,(e,b)=>{if(e){r.statusCode=404;return r.end()}r.setHeader('content-type',T[path.extname(f)]||'application/octet-stream');r.end(b)})}).listen(0,'127.0.0.1',()=>ok(srv))});
