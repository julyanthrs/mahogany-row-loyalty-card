// Music and sound effects, written note by note to fit the picture. No samples, so nothing to license.
const fs=require('fs'),SR=48000,DUR=48.6,n=Math.ceil(DUR*SR),L=new Float32Array(n),R=new Float32Array(n),SL=new Float32Array(n),SR_=new Float32Array(n);const TAU=Math.PI*2;
let sd=1;const rand=()=>{sd=(sd*16807)%2147483647;return sd/2147483647*2-1};const hz=m=>440*2**((m-69)/12);const N={C:0,D:2,E:4,F:5,G:7,A:9,B:11},note=s=>N[s[0]]+(s[1]==='#'?1:0)+12*(+s.at(-1)+1);
// add a sound: f(time, index) for d seconds; v volume, p pan -1..1, s how much echoing room
const put=(t,d,f,v=.5,p=0,s=.15)=>{const a=Math.round(t*SR),m=Math.round(d*SR),l=Math.cos((p+1)*Math.PI/4)*v*1.2,r=Math.sin((p+1)*Math.PI/4)*v*1.2;for(let i=0;i<m;i++){const j=a+i;if(j<0||j>=n)continue;const e=Math.min(1,(m-i)/(SR*.008)),x=f(i/SR,i)*e;L[j]+=x*l;R[j]+=x*r;SL[j]+=x*l*s;SR_[j]+=x*r*s}};
const bp=(f,q)=>{let a=0,b=0;return(x,fc=f)=>{const g=2*Math.sin(Math.PI*Math.min(fc,11000)/SR/1);const hp=x-b-a/q;a+=g*hp;b+=g*a;return a/q}},lp=(f)=>{let y=0;return(x,fc=f)=>{y+=(1-Math.exp(-TAU*fc/SR))*(x-y);return y}};
const phase=()=>{let p=0;return f=>{p+=f/SR;return p}};
const mar=(t,m,v=.3,p=0,s=.25)=>{const f=hz(m),k=(f/440)**.4;put(t,1.4,u=>(Math.sin(TAU*f*u)*Math.exp(-5.5*k*u)+.32*Math.sin(TAU*f*3.98*u)*Math.exp(-15*k*u)+.1*Math.sin(TAU*f*9.9*u)*Math.exp(-34*u))*Math.min(1,u*700),v,p,s)};
const piz=(t,m,v=.3,p=0)=>{const f=hz(m),q=lp(1800);put(t,.5,u=>{let x=0;for(let h=1;h<7;h++)x+=Math.sin(TAU*f*h*u)/h*Math.exp(-(7+3*h)*u);return q(x)*Math.min(1,u*400)},v,p,.3)};
const bass=(t,m,d=.4,v=.34)=>{const f=hz(m);put(t,d,u=>Math.tanh(1.7*(Math.sin(TAU*f*u)+.35*Math.sin(TAU*2*f*u)*Math.exp(-6*u)+.12*Math.sin(TAU*3*f*u)*Math.exp(-9*u)))*Math.min(1,u*250)*Math.exp(-2.4*u),v,0,.03)};
const kick=(t,v=.6)=>{const p=phase();put(t,.32,u=>Math.sin(TAU*p(46+110*Math.exp(-32*u)))*Math.exp(-9*u)+rand()*.12*Math.exp(-300*u),v,0,.02)};
const clap=(t,v=.26)=>{const f=bp(1500,1.3);put(t,.22,u=>{const e=u<.03?Math.exp(-160*(u%.0105)):Math.exp(-24*(u-.03));return f(rand())*e*2.1},v,.06,.35)};
const shk=(t,v=.07,p=.35)=>{let y=0;put(t,.07,u=>{const x=rand(),o=x-y;y=x;return o*Math.exp(-50*u)*Math.min(1,u*300)},v,p,.08)};
const pad=(t,d,ms,v=.05)=>ms.forEach((m,i)=>[-.07,.06].forEach((dt,k)=>{const f=hz(m+dt),q=lp(900),p=phase();put(t,d,u=>q(((p(f)%1)*2-1))*Math.min(1,u*2.5)*Math.min(1,(d-u)*3)*(1-.35*Math.exp(-((u%.5)*9))),v,k?.6:-.6,.35)}));
const bell=(t,m,v=.2,p=0)=>{const f=hz(m);put(t,1.8,u=>(Math.sin(TAU*f*u)*Math.exp(-3.2*u)+.45*Math.sin(TAU*f*2.76*u)*Math.exp(-6*u)+.2*Math.sin(TAU*f*5.4*u)*Math.exp(-11*u))*Math.min(1,u*900),v,p,.4)};
const pock=(t,v=.4,p=0,k=1)=>{const f=bp(1250*k,3);put(t,.12,u=>(Math.sin(TAU*(880*k)*u)*Math.exp(-55*u)+.6*Math.sin(TAU*(1420*k)*u)*Math.exp(-80*u)+f(rand())*Math.exp(-90*u)*1.2),v,p,.16)};
const bloop=(t,a=380,b=820,v=.28,p=0,d=.16)=>{const q=phase();put(t,d,u=>Math.sin(TAU*q(a+(b-a)*(u/d)**.6))*Math.sin(Math.PI*Math.min(1,u/d))**.6,v,p,.2)};
const whoosh=(t,d,a,b,v=.3,p0=-.5,p1=.5)=>{for(const side of[-1,1]){const f=bp(800,1.1);put(t,d,u=>{const k=u/d,pan=p0+(p1-p0)*k;return f(rand(),a*(b/a)**k)*Math.sin(Math.PI*k)**1.5*(side<0?1-pan:1+pan)*.9},v,side,.2)}};
const thud=(t,v=.8)=>{const p=phase(),q=lp(400);put(t,.7,u=>Math.sin(TAU*p(34+95*Math.exp(-15*u)))*Math.exp(-5.5*u)+q(rand())*1.6*Math.exp(-15*u),v,0,.15)};
const pat=(t,v=.12,p=0)=>{const q=phase();put(t,.09,u=>Math.sin(TAU*q(130+140*Math.exp(-60*u)))*Math.exp(-38*u),v,p,.1)};
const spark=(t,ms,v=.12,st=.06)=>ms.forEach((m,i)=>bell(t+i*st,m,v,(i%2?.5:-.5)));
const yay=(t,f0=520,v=.1,p=0,d=.34)=>{const q=phase(),a=bp(700,7),b=bp(2100,8);put(t,d,u=>{const k=u/d,f=f0*(.8+.55*Math.sin(Math.PI*Math.min(1,k*1.25))**1)*(1+.012*Math.sin(TAU*7*u)),x=(q(f)%1)*2-1;return(a(x,520+500*Math.sin(Math.PI*k))+.7*b(x,2300-500*Math.sin(Math.PI*k)))*Math.min(1,u*40)*Math.min(1,(d-u)*14)},v,p,.3)};
const cheer=(t,c=6,v=.07)=>{for(let i=0;i<c;i++)yay(t+Math.abs(rand())*.25,430+Math.abs(rand())*420,v,rand()*.8,.3+Math.abs(rand())*.2)};
const womp=(t,m,d,v=.16)=>{const f=hz(m),q=phase(),w=bp(700,2.2);put(t,d,u=>w((q(f*(1-.03*(u/d)))%1)*2-1,350+750*Math.abs(Math.sin(Math.PI*Math.min(1,u/.22))))*Math.min(1,u*30)*Math.min(1,(d-u)*9),v,0,.3)};
const poof=(t,v=.5)=>{const f=bp(1400,.8);bloop(t,900,160,v*.7,.1,.09);put(t,.3,u=>f(rand(),2400*Math.exp(-7*u)+300)*Math.exp(-13*u)*2,v,.1,.3)};
// ---- the tune
const CH=[['C3','E4','G4','C5'],['G2','D4','G4','B4'],['A2','E4','A4','C5'],['F2','F4','A4','C5']].map(c=>c.map(note)),TUNE=['E5 . G5 . A5 G5 . E5','D5 . E5 . G5 . . .','C5 . E5 . A5 . G5 E5','D5 . . D5 E5 . C5 .'],TUNE2=['G5 . E5 G5 . A5 . C6','B5 . G5 . D5 . G5 .','A5 . C6 . A5 G5 . E5','F5 . A5 . G5 . E5 D5'];
const bar=(t,i,{b=1,k=1,c=1,h=1,m=0,r=1,p=1,o=0,v=1}={})=>{const ch=CH[i%4];if(p)pad(t,2.02,ch.slice(1),.03*p);if(b)[0,.75,1,1.5].forEach((u,j)=>bass(t+u,ch[0]+(j===2?12:j===3?7:0),j===0?.6:.32,.3*b));if(k)[0,.5,1,1.5].forEach(u=>kick(t+u,.5*k));if(c)[.5,1.5].forEach(u=>clap(t+u,.22*c));if(h)for(let j=0;j<16;j++)shk(t+j*.125+(j%2?.012:0),(j%4===2?.075:.035)*h,.35);
 if(r)[0,.375,.75,1.125,1.5,1.75].forEach((u,j)=>mar(t+u,ch[1+(j*2)%3]+(j%3===2?12:0),.105*r*v,j%2?.4:-.4));if(m)(m===2?TUNE2:TUNE)[i%4].split(' ').forEach((s,j)=>{if(s!=='.'){mar(t+j*.25,note(s)+o,.23*v,.05);if(m===2)bell(t+j*.25,note(s)+12,.035,-.2)}})};
bar(0,0,{m:1,v:1.1});for(let j=0;j<16*2;j++){}
// ---- hook: happy, pop, womp
for(const[t,p]of[[.25,.3],[.85,-.2],[1.45,.4],[2.05,-.4]])pock(t,.42,p,1+p*.12);bloop(1.5,420,760,.24,.3);
const popAt=Math.round(2.25*SR);{// the music stops dead when the player pops
 const c=[L,R,SL,SR_];c.forEach(b=>{for(let i=Math.round(2.0*SR);i<n;i++)b[i]*=i<popAt?1:0})}
poof(2.25,.62);[2.876,3.512,3.862,4.05].forEach((t,i)=>pock(t,.3*.6**i,.4,.8));womp(3.0,55,.42);womp(3.45,54,.42);womp(3.9,53,.85,.18);
for(const[t,m]of[[4.75,'A3'],[5.25,'E4'],[5.75,'C4'],[6.25,'F3'],[6.75,'C4'],[7.25,'A3']])piz(t,note(m),.3,.1);pad(4.6,2.9,['A3','C4','E4'].map(note),.03);for(let i=0;i<3;i++)for(let k=1;k<=6;k++)pat(4.75+i*.22+k*.44,.13*(1-k*.12),[-.4,.1,.5][i]);
// ---- the phone lands
whoosh(7.35,.68,300,3000,.42,-.2,.1);thud(8,.95);poof(8.01,.28);spark(8.2,[72,76,79,84],.09);{const q=phase();put(8.05,.6,u=>Math.sin(TAU*q(150+45*Math.sin(TAU*9*u)*Math.exp(-4*u)))*Math.exp(-6*u),.16,0,.2)}
bar(8,0,{k:.7,c:0,h:.6,r:.8});bar(10,3,{k:.8,c:.6,h:.9,r:1});
const tap=t=>{pock(t,.42,0,1.25);bell(t+.02,84,.07);};tap(10.75);tap(11.75);whoosh(11.8,.45,600,4200,.2,-.3,.6);
// ---- the regulars, the leap, the landing
bar(12,2,{m:0});[[12.6,88],[12.85,91],[13.1,96]].forEach(([t,m],i)=>{bell(t,m,.17,(i-1)*.6);bell(t+.09,m,.09,(i-1)*.6)});bloop(13.88,380,980,.26,0);yay(13.9,620,.17,0,.36);bar(14,3,{k:.6,c:0,m:0});whoosh(14.22,.75,500,3600,.34,0,.3);{const q=phase();put(14.25,.5,u=>Math.sin(TAU*q(330+1500*u))*Math.exp(-3*u)*Math.min(1,u*60),.1,0,.3)}
thud(15,.55);poof(15.02,.3);cheer(15.08,7,.075);spark(15.05,[79,84,88,91],.09);for(const[t,p]of[[15.7,-.4],[16.25,.4],[16.8,-.1],[17.35,.3],[17.9,-.4]])pock(t,.36,p,1+p*.12);bar(16,0,{m:1});
// ---- wipes
for(const c of[18,26,34,40])whoosh(c-.32,.66,350,2600,.5,-.9,.9);
// ---- the stamp card: every ball is a note
const PL=[19,19.5,20,20.5,21,22,22.25,22.5,22.75,23],PN=['C5','D5','E5','G5','A5','C5','E5','G5','A5','C6'].map(note);bar(18,0,{m:0,r:.8});bar(20,2,{m:0,r:.6});bar(22,3,{m:0,r:.5,c:.8});bar(24,0,{m:2});PL.forEach((t,i)=>{pock(t-(i<5?.42:.3),.26,[-.5,0,.5][i%3],1.1);mar(t,PN[i],.46,(i%5-2)*.2);mar(t,PN[i]+12,.13,0);bloop(t,300,170,.22,(i%5-2)*.2,.08)});
spark(21.08,[81,84,88,93],.11);whoosh(21.1,.6,900,3000,.16,.4,-.2);yay(21.15,560,.12,0);thud(23,.5);['C4','E4','G4','C5','E5'].forEach(m=>{mar(23.02,note(m),.2);mar(23.27,note(m)+5,.16);mar(23.52,note(m)+7,.2)});spark(23.1,[84,88,91,96,100],.12,.07);cheer(23.1,9,.075);poof(23.04,.3);cheer(24.1,5,.05);
// ---- quiet hours: a lullaby
[['E5',26.4],['C5',26.9],['G4',27.4],['A4',27.9],['G4',28.4]].forEach(([m,t])=>{mar(t,note(m),.2,-.1,.5);bell(t,note(m)+12,.03,.3)});pad(26,3.4,['C4','E4','G4'].map(note),.032);for(const t of[26.5,27.5]){const f=bp(500,2.5);put(t,.75,u=>f(rand(),320+240*Math.sin(Math.PI*u/.75))*Math.sin(Math.PI*u/.75)*(.65+.35*Math.sin(TAU*27*u)),.2,.5,.1)}
tap(28);tap(28.95);yay(28.99,480,.12,.5,.24);whoosh(29.02,.52,3200,300,.3,0,0);thud(29.55,.85);poof(29.67,.4);bloop(29.77,300,900,.28,0,.2);spark(29.7,[79,84,88,91],.09);
bar(30,3,{m:0,k:.8,c:.7});for(let i=0;i<16;i++){const t=30.75+(i>>2)*.5+(i%4)*.11;mar(t,[60,64,67,69,72,76,79,81,84][Math.floor(i/2)]+(i%2?4:0),.13,(i%4-1.5)*.45);pat(t,.2,(i%4-1.5)*.4)}bar(32,0,{m:2});cheer(32.6,6,.05);for(let i=0;i<9;i++){pock(31.35+i*.29,.15,(i%4-1.5)*.5,.95+.1*(i%3))}
// ---- the tablet
bar(34,0,{m:1});bar(36,1,{m:1});bar(38,3,{m:1});[34.75,36.1,37.6].forEach((t,i)=>bloop(t,360+i*70,800+i*140,.24,[-.4,.4,-.4][i]));tap(35.25);mar(35.27,84,.2);whoosh(35.98,.4,700,2600,.17,.5,-.5);whoosh(37.48,.4,700,2600,.17,.5,-.5);
// ---- everybody
bar(40,0,{m:2,k:1.1,c:1.2});bar(42,1,{m:2,k:1.1,c:1.2});cheer(40.25,9,.07);cheer(42.2,6,.045);whoosh(43.25,.5,400,3000,.3,0,0);thud(43.75,.7);spark(43.8,[84,88,91,96],.1);bar(44,2,{m:2,k:1.1,c:1.2});bar(46,3,{m:0,k:0,c:0,h:.5,b:0,r:0,p:1});kick(46,.5);bass(46,note('F2'),.5);mar(46,note('A5'),.24);kick(46.5,.5);clap(46.5);bass(46.5,note('G2'),.5);mar(46.5,note('B5'),.24);
kick(47,.65);clap(47,.3);bass(47,note('C2'),1.3,.4);['C4','E4','G4','C5','E5','G5','C6'].forEach((m,i)=>mar(47+i*.018,note(m),.19,(i%3-1)*.4,.5));spark(47.05,[84,88,91,96],.08,.08);cheer(47.05,8,.06);
// ---- a small bright room, then a gentle limit
const room=(x,o,ds)=>{const y=new Float32Array(n);for(const[d,g]of ds){const D=Math.round((d+o)*SR/1000),b=new Float32Array(D);let k=0,z=0;for(let i=0;i<n;i++){const v=b[k];z+=.42*(v-z);b[k]=x[i]+z*g;k=(k+1)%D;y[i]+=v*.25}}for(const[d,g]of[[5.1,.7],[1.7,.7]]){const D=Math.round((d+o*.1)*SR/1000),b=new Float32Array(D);let k=0;for(let i=0;i<n;i++){const v=b[k],w=y[i]+v*g;b[k]=w;y[i]=v-w*g;k=(k+1)%D}}return y};
const combs=[[29.7,.8],[37.1,.78],[41.1,.76],[43.7,.75]],wl=room(SL,0,combs),wr=room(SR_,1.3,combs);let pk=0;for(let i=0;i<n;i++){L[i]+=wl[i]*.9;R[i]+=wr[i]*.9;const f=Math.min(1,(DUR-i/SR)/.5);L[i]=Math.tanh(L[i]*1.05)*f;R[i]=Math.tanh(R[i]*1.05)*f;pk=Math.max(pk,Math.abs(L[i]),Math.abs(R[i]))}
const buf=Buffer.alloc(44+n*4);buf.write('RIFF',0);buf.writeUInt32LE(36+n*4,4);buf.write('WAVEfmt ',8);buf.writeUInt32LE(16,16);buf.writeUInt16LE(1,20);buf.writeUInt16LE(2,22);buf.writeUInt32LE(SR,24);buf.writeUInt32LE(SR*4,28);buf.writeUInt16LE(4,32);buf.writeUInt16LE(16,34);buf.write('data',36);buf.writeUInt32LE(n*4,40);for(let i=0;i<n;i++){buf.writeInt16LE(Math.round(L[i]/pk*31000)||0,44+i*4);buf.writeInt16LE(Math.round(R[i]/pk*31000)||0,46+i*4)}fs.writeFileSync(__dirname+'/out/sound.wav',buf);
let bad=0;for(let i=0;i<n;i++)if(!isFinite(L[i]))bad++;console.log('peak before',pk.toFixed(2),'bad',bad);for(let s=0;s<48;s+=2){let e=0;for(let i=s*SR;i<(s+2)*SR;i++)e+=L[i]**2;process.stdout.write(s+':'+(10*Math.log10(e/2/SR+1e-9)).toFixed(0)+' ')}console.log();
