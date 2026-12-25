const http=require('http'),fs=require('fs'),path=require('path'),{chromium}=require('playwright-core');
const [,,names,N='96',k='1',out='out']=process.argv;fs.mkdirSync(out,{recursive:true});
const T={'.js':'text/javascript','.svg':'image/svg+xml','.html':'text/html'};
const srv=http.createServer((q,r)=>{const u=q.url.split('?')[0];if(u==='/')return r.setHeader('content-type','text/html'),r.end('<script type=importmap>{"imports":{"three":"/node_modules/three/build/three.module.js","three/addons/":"/node_modules/three/examples/jsm/"}}</script><script type=module src=/scene.js></script>');
 fs.readFile(path.join(__dirname,path.normalize(u)),(e,b)=>{if(e){r.statusCode=404;return r.end()}r.setHeader('content-type',T[path.extname(u)]||'application/octet-stream');r.end(b)})}).listen(0,'127.0.0.1',async()=>{
 const b=await chromium.launch({channel:'msedge',args:['--enable-gpu','--use-angle=d3d11','--ignore-gpu-blocklist']});const p=await b.newPage();p.on('console',m=>/error|warn/.test(m.type())&&console.log(m.text().slice(0,300)));p.on('pageerror',e=>console.log('ERR',e.message));
 try{await p.goto(`http://127.0.0.1:${srv.address().port}/`);await p.waitForFunction('window.ready',null,{timeout:15000});
 console.log(await p.evaluate(()=>{const g=document.createElement('canvas').getContext('webgl2'),e=g.getExtension('WEBGL_debug_renderer_info');return g.getParameter(e.UNMASKED_RENDERER_WEBGL)}));
 if(names.startsWith('wear:')){ // node shoot.cjs wear:tee+cap 96 lime+wood outdir
  for(const n of names.slice(5).split('+')){const t=Date.now(),r=await p.evaluate(([n,d,N])=>wear(n,d,N),[n,k.split('+'),+N]);for(const f in r)fs.writeFileSync(`${out}/${f}.webp`,Buffer.from(r[f].split(',')[1],'base64'));console.log(n,Object.keys(r).length,Date.now()-t,'ms')}}
 else if(names.startsWith('tint:')){ // node shoot.cjs tint:tee+cap 96 1 outdir
  for(const n of names.slice(5).split('+')){const t=Date.now(),r=await p.evaluate(([n,N])=>tint(n,N),[n,+N]);for(const f in r)fs.writeFileSync(`${out}/${f}.webp`,Buffer.from(r[f].split(',')[1],'base64'));console.log(n,Object.keys(r).length,Date.now()-t,'ms')}}
 else for(const n of names.split(',')){const t=Date.now(),r=await p.evaluate(([n,N,k])=>render(n,N,k),[n,+N,+k]);fs.writeFileSync(`${out}/${n}.png`,Buffer.from(r.png.split(',')[1],'base64'));if(r.track)fs.writeFileSync(`${out}/${n}-track.json`,JSON.stringify(r.track));console.log(n,Date.now()-t,'ms')}}
 finally{await b.close();srv.close()}});
