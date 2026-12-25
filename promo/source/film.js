import * as E from '/engine.js';
const T0=performance.now();await E.start();
const mods=await Promise.all((new URLSearchParams(location.search).get('s')||'1,2,3,4,5').split(',').map(n=>`/s${n}.js`).map(f=>import(f)));
const cuts=(await Promise.all(mods.map(m=>m.default()))).flat();
// Between chapters a pickleball flies right past the lens.
const big=(()=>{window.BALL=[300,200];return E.spriteBall(1500)})();
const WIPES=[18,26,34,40],wipe=t=>{for(const c of WIPES){const u=(t-c)/.3;if(Math.abs(u)>=1)continue;const s=u<0?E.mix(.35,1.75,E.ss(1+u)):E.mix(1.75,1.5,u),x=540+(u<0?-1500*Math.abs(u)**1.7:1900*u**1.7),y=960+(u<0?900*Math.abs(u)**1.7:-1300*u**1.7),k=E.ctx,d=1500*s;k.save();k.translate(x,y);k.rotate(u*.5);k.shadowColor='rgba(30,18,8,.45)';k.shadowBlur=60;k.shadowOffsetY=30;k.drawImage(big,-d/2,-d/2,d,d);k.restore()}};
window.frame=(t,N,k)=>{const c=cuts.findLast(c=>t>=c.from)||cuts[0];E.shootStage(c.st,t,{N,k});c.st.place(t);c.st.over(t);if(c.note){const x=E.ctx;x.save();x.globalAlpha=.62;x.fillStyle='#14261b';x.font='600 26px J';x.textAlign='center';x.fillText('Sample data',540,1868);x.restore()}wipe(t)};;
window.blob=q=>new Promise(r=>E.canvas.toBlob(async b=>r(await b.arrayBuffer()),'image/jpeg',q));
window.send=async(t,N,k,i)=>{window.frame(t,N,k);const b=await new Promise(r=>E.canvas.toBlob(r,'image/jpeg',.96));await fetch('/frame?i='+i,{method:'POST',body:b})};
window.loaded=Math.round(performance.now()-T0);window.ready=true;
