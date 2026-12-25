// Scenes 1 to 4: one court, one missing player, one phone.
import {THREE,C,at,G,court,tree,ball,M,RoundedBoxGeometry} from '/parts.js';
import * as E from '/engine.js';
const {stage,actor,settle,idle,join,hop,hops,swing,keys,seg,ss,out,inn,io,back,spring,ring,cl,mix,rnd,turn,bubble,words}=E;
export const LOOK=['lime.none.wood.headband.wood.none.wood','cream.none.sage.headband.sage.none.sage','wood.none.lime.headband.lime.none.lime','sage.none.cream.headband.cream.none.cream'];
export const SP=[[-2.7,-.95],[-2.45,.95],[2.6,-.95],[2.75,.95]],FACE=[Math.PI/2-.2,Math.PI/2+.2,-Math.PI/2+.2,-Math.PI/2-.2];
export const setting=(st)=>{const c=settle(court());st.s.add(c);const trees=[[6.1,-2.2,2.3],[6.7,.3,2.6],[6,2.7,2.1],[2.8,-3.9,2.4],[-.4,-4.1,2.1],[3.4,4.1,2]].map(([x,z,h],i)=>{const t=settle(tree(1.7,i%2?C.sage:'#587a50'));t.scale.setScalar(h/1.9);at(t,x,-.85,z);st.s.add(t);return t});return{c,trees}};
export const sway=(trees,t,kick=0)=>trees.forEach((r,i)=>{r.rotation.z=.018*Math.sin(t*1.3+i*1.7)+kick*.09*(i%2?1:-1);r.scale.y=r.scale.x*(1+kick*.07)});
export const handAt=(p,face)=>[p[0]+.72*Math.sin(face)+.42*Math.cos(face),1.02,p[1]+.72*Math.cos(face)-.42*Math.sin(face)];
// The ball flies hand to hand. hits: [time, spot]
export const flight=(t,hits,arc=1.35)=>{for(let i=1;i<hits.length;i++)if(t<hits[i][0]||i===hits.length-1){const a=hits[i-1],b=hits[i],k=cl((t-a[0])/(b[0]-a[0]),-.4,1),p=mix(a[1],b[1],k);p[1]+=4*arc*k*(1-k);return p}};
