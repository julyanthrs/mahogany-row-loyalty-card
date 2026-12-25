// A clay phone or tablet that plays the app's real screens.
import {THREE,C,M,at,G,puff,rr,clay} from '/parts.js';import * as E from '/engine.js';
const {seg,cl,mix,out,io,ss,back,paint,screenMat,settle}=E;
const pics={};export const load=async(...n)=>Promise.all(n.map(async k=>{if(pics[k])return;const i=new Image;i.src='/shots/'+k+'.png';await i.decode();pics[k]=await createImageBitmap(i)}));
// show: [[time, picture, how]] how = fade | up (a sheet) | push. taps: [[time, x, y, w, h]] in screen points.
export function device({w=2.1,h=4.545,pw=390,ph=844,res=2.5,rad=.3,body=C.deep,rim=C.wood,show,taps=[]}){
 const g=G(),b=M(puff(rr(w+.16,h+.16,rad+.06),.14,.1),body,{lump:.02}),r=M(puff(rr(w+.3,h+.3,rad+.12),.1,.12),rim,{lump:.04});r.position.z=-.08;const X=pw*res,Y=ph*res;
 const p=paint(X,Y,()=>{}),pl=new THREE.Mesh(new THREE.PlaneGeometry(w,h),screenMat(p.t));pl.position.z=.262;g.add(r,b,pl);settle(g);let last=-9;
 const draw=t=>{if(Math.abs(t-last)<1/150)return;last=t;const x=p.x;x.setTransform(1,0,0,1,0,0);x.clearRect(0,0,X,Y);x.save();x.beginPath();x.roundRect(0,0,X,Y,rad/w*X*.92);x.clip();
  let cur=show[0][1];for(const[s,n,how]of show){if(t<s)break;const k=out(seg(t,s,s+.42));if(s===show[0][0]||k>=1){cur=n;continue}
   if(how==='push'){x.drawImage(pics[cur],-X*.3*k,0,X,Y);x.drawImage(pics[n],X*(1-k),0,X,Y)}else if(how==='up'){x.drawImage(pics[cur],0,0,X,Y);x.globalAlpha=k;x.drawImage(pics[n],0,(1-k)*Y*.12,X,Y);x.globalAlpha=1}else{x.drawImage(pics[cur],0,0,X,Y);x.globalAlpha=k;x.drawImage(pics[n],0,0,X,Y);x.globalAlpha=1}cur=null;break}
  if(cur)x.drawImage(pics[cur],0,0,X,Y);
  for(const[s,a,c,W,H]of taps){const u=t-s;if(u<-.02||u>.55)continue;const cx=(a+W/2)*res,cy=(c+H/2)*res,k=seg(u,0,.55);
   if(u<.2){const q=1-.06*Math.sin(cl(u/.2)*Math.PI),src=x.getImageData((a-3)*res|0,(c-3)*res|0,(W+6)*res|0,(H+6)*res|0);const o=paint.tmp??=document.createElement('canvas');o.width=src.width;o.height=src.height;o.getContext('2d').putImageData(src,0,0);x.save();x.translate(cx,cy);x.scale(q,q);x.drawImage(o,-src.width/2,-src.height/2);x.restore()}
   x.strokeStyle=`rgba(255,255,255,${.85*(1-k)})`;x.lineWidth=(9*(1-k)+2)*res/1.6;x.beginPath();x.arc(cx,cy,(12+88*out(k))*res,0,7);x.stroke()}
  x.restore();p.t.needsUpdate=true};
 // where a point on the screen is in the world
 const spot=(a,c,z=.3)=>{pl.updateWorldMatrix(true,false);const v=new THREE.Vector3((a/pw-.5)*w,(.5-c/ph)*h,z-.262).applyMatrix4(pl.matrixWorld);return[v.x,v.y,v.z]};
 return{g,draw,spot,screen:pl}}
