// The final machine reuses the three physical rings and mascot from the intro.
import {clamp,ease,mix,out,tau,inks,local,shape,disc,label,gradient,metalRing,duck,wordmark} from './signal-art.mjs';
import {box,glow,ray,star,beam,LAB_KIT} from './lab-art.mjs';
import {alpha,sparks,splash,streak,jaws} from './flight-art.mjs';

const ink='#07142c',milk='#fffde4',mint='#53ffd0',gold=inks[2],ice=inks[0];
const step=(p,a,b)=>ease((p-a)/(b-a));
const arc=p=>Math.sin(Math.PI*clamp(p));
const pop=p=>out(p)+.12*arc(p*1.3);
const gilt=c=>gradient(c,-80,92,'#fffeb0','#ffb11e','#fff497','#c25b08','#ffca3e');

function shower(c,x,y,r,t) {
  if(t<=0 || t>=1) return;
  for(let i=0;i<48;i++) {
    const a=i*2.399, v=(.44+i%9*.08)*r;
    const d=v*out(t*1.23);
    const color=inks[i%3];
    local(c,x+Math.cos(a)*d,y+Math.sin(a)*d+r*t*(t-.37),1-step(t,.69,1),a+t*7,()=>{
      if(i%5===0) star(c,0,0,6+i%9);
      else if(i%3===0) {
        shape(c,'M-10 9Q-13 -11 11 -14Q12 -7 7 -4L11 -5Q10 7 -10 9Z',gold,ink);
        ray(c,-12,12,6,-8,milk,1.3);
      } else {
        c.scale(Math.cos(i+t*14),1);
        box(c,-3,-7,6,14,1,color);
      }
    });
  }
}

// Stamp artwork is shared by the flying seal and the settled report.
export function seal(c,tier,progress=1) {
  const color={gold,silver:'#c2ebff',verified:mint,attempt:'#ffad55'}[tier];
  for(const side of [-1,1]) {
    local(c,0,0,1,0,()=>{
      c.scale(side,1);
      shape(c,'M12 24L37 31L51 76L30 67L15 83L5 45Z','#18538e',ink,4);
      ray(c,24,43,31,60,ice,3);
    });
  }
  disc(c,0,0,61,gradient(c,-64,64,milk,color,ink,color),ink,5);
  disc(c,0,0,52,ink,milk,2);
  disc(c,0,0,44,'#102848',color,2);
  for(let j=0;j<24;j++) {
    const a=j*tau/24;
    disc(c,Math.sin(a)*48,Math.cos(a)*48,1.45,color);
  }
  if(tier==='attempt') {
    shape(c,'M20 -12A24 24 0 1 0 23 10M20 -30V-10H0',null,color,9);
  } else {
    c.save();
    c.lineCap='round';
    c.setLineDash([90*progress,120]);
    shape(c,'M-25 0L-7 17L27 -20',null,color,13);
    shape(c,'M-25 -3L-7 14L27 -23',null,milk,3);
    c.restore();
  }
  star(c,42,-41,13);
}

function wing(c,side,t) {
  local(c,side*100,0,1,-side*.2*arc(t),()=>{
    c.scale(side,1);
    for(let i=3;i>=0;i--) {
      local(c,0,42-i*19,1,.21-i*.19*step(t,.05,.85),()=>{
        const len=120+i*28;
        c.scale(len/180,1);
        shape(c,'M-14 -7L180 -16Q164 29 129 32L8 40Z',gilt(c),ink,6);
        shape(c,'M12 0L162 -8L147 4L9 14Z',milk);
        shape(c,'M31 24L135 11L119 22Z','#c47014');
      });
    }
  });
}

function champion(c,t) {
  local(c,0,-5,1,0,()=>{
    for(const side of [-1,1]) wing(c,side,(t-.27)*5);
    disc(c,0,0,150,gilt(c),ink,9);
    disc(c,0,0,138,gradient(c,-136,130,'#04a8ad','#165182','#05152b'),milk,3);
    for(let i=0;i<36;i++) local(c,0,0,1,i*tau/36,()=>{
      shape(c,'M0 0L-7 -136H7Z','#93ffff26');
    });
    const jump=arc((t-.43)*4);
    local(c,0,38-35*jump,1.72+.08*jump,.09*Math.sin(t*24),()=>{
      duck(c,{turn:.48*Math.sin(t*12),flap:1+.68*Math.sin(t*45),foot:jump,
        blink:arc((t-.74)*25),tilt:-.14+.13*Math.sin(t*29)});
    });
    const crown=pop((t-.42)*7);
    if(crown>0) local(c,-14,-106-31*jump-85*(1-crown),crown,-.12,()=>{
      shape(c,'M-47 8L-60 -42L-22 -20L0 -57L24 -20L60 -42L47 8Z',gilt(c),ink,6);
      box(c,-49,1,98,16,6,gold,ink,4);
      for(const side of [-1,0,1]) {
        disc(c,side*58,side?-42:-57,8,gold,ink,3);
        disc(c,side*31,8,5,inks[side+1],ink,2);
      }
      star(c,0,-57,18*arc((t-.53)*5));
    });
  });
  const unfurl=pop((t-.4)*6);
  if(unfurl>0) local(c,0,124,1,0,()=>{
    c.scale(unfurl,1);
    for(const side of [-1,1]) local(c,0,0,1,0,()=>{
      c.scale(side,1);
      shape(c,'M179 -28L332 -12L298 29L313 72L184 48Z','#e35925',ink,8);
      shape(c,'M184 48L254 58L248 5Z','#7e301e',ink,5);
    });
    shape(c,'M-258 -48Q0 -79 258 -48L254 58Q0 28 -254 58Z',gilt(c),ink,9);
    shape(c,'M-249 -40Q0 -68 249 -40L245 45Q0 17 -245 45Z','#081932',milk,3);
    label(c,'DAILY SET COMPLETE',0,-9,43,milk,460);
    for(let j=-1;j<=1;j++) {
      const x=j*53;
      disc(c,x,44,18,ink,gold,4);
      disc(c,x,44,11,inks[j+1]);
      star(c,x-4,40,8);
    }
  });
}

export function finalePainter(w,h,origins,dock) {
  const rings=inks.map((_,i)=>metalRing(i));
  const z=Math.min(w/680,h/620,1.36);
  return (c,p)=>{
    const open=step(p,.04,.26),close=step(p,.81,.99);
    const x=mix(w/2,dock.x,close),y=mix(h*.51,dock.y,close);
    alpha(c,open*(1-close),()=>{
      c.fillStyle=gradient(c,0,h,'#070e2c','#103969','#070928');
      c.fillRect(0,0,w,h);
      local(c,w/2,h*.51,1,p*.28,()=>{
        for(let i=0;i<40;i++) {
          c.rotate(tau/40);
          shape(c,'M0 0L-100 -2100H100Z',i%2?'#17beff13':'#48e8ff08');
          const d=60+((i*.347+p*1.1)%1)**2*Math.hypot(w,h)*.65;
          ray(c,0,-d,0,-d-30,inks[i%3],2);
          if(i%3===0) star(c,0,-d,9);
        }
      });
      glow(c,w/2,h*.5,420*z,ice);
    });
    for(let j=0;j<3;j++) {
      const a=origins[j], u=step(p,j*.027,.23+j*.027);
      alpha(c,1-step(p,.22,.33),()=>{
        const mid=mix(a.x,w/2,.56);
        streak(c,[[a.x,a.y],[mid,a.y],[mid,h*.51],[w/2,h*.51]],u,inks[j]);
      });
    }
    alpha(c,1-step(p,.94,1),()=>{
      local(c,x,y,z*(1-close*.88),-.18*close,()=>{
        for(let j=0;j<3;j++) {
          const u=step(p,.08+j*.04,.32+j*.03);
          const r=(245-38*j)*u;
          local(c,0,0,1,(j===1?-1:1)*(u*3+p*1.2),()=>{
            c.drawImage(rings[j],-r,-r,2*r,2*r);
          });
        }
        for(let i=0;i<3;i++) sparks(c,0,0,(p-.24-i*.026)*3,344,inks[i]);
        shower(c,0,0,396,(p-.39)*1.9);
        const k=pop((p-.28)*6);
        if(k>0) local(c,0,0,k,0,()=>champion(c,p));
        if(p>.48) local(c,0,267,.41,0,()=>wordmark(c,step(p,.48,.68)));
        if(h>w*1.35) alpha(c,step(p,.55,.68),()=>{
          box(c,-138,-323,276,42,21,'#07142ce6',ice,2.5);
          label(c,'3 / 3   VERIFIED',0,-302,26,milk);
          for(let j=-1;j<=1;j++) star(c,j*52,-357,j?13:24,inks[j+1]);
        });
      });
    });
  };
}

export function charge(c,starts,locks,t,proxy) {
  // When the hub restores a lower card on a phone, carry the lights with it.
  if(proxy) alpha(c,1-step(t,.82,1),()=>{
    const {x,y}=locks[1];
    box(c,x-75,y-26,150,52,26,ink,ice,2);
    locks.forEach((pt,j)=>{
      const lit=proxy[j] && (t>.53 || !starts.some(a=>a.index===j));
      disc(c,pt.x,pt.y,16,lit?mint:'#1a3754',lit?milk:'#7394b4',2);
      label(c,lit?'\u2713':String(j+1),pt.x,pt.y,17,lit?ink:milk);
    });
  });
  starts.forEach(({x,y,index},i)=>{
    const u=clamp((t-i*.08)*1.52), end=locks[index];
    alpha(c,1-step(t,.74,1),()=>{
      const mid=y+(end.y-y)*.53;
      streak(c,[[x,y],[x,mid],[end.x,mid],[end.x,end.y]],u,inks[index]);
      sparks(c,end.x,end.y,(t-.52-i*.06)*3,82,inks[index]);
    });
  });
}

function paired(c,targets,t,par) {
  targets.forEach(({x,y,width},i)=>{
    const u=clamp((t-.068*i)*1.14);
    const hop=arc(u*1.34), z=Math.max(.34,Math.min(width/118,.48));
    const side=i?-1:1;
    const splashY=y+Math.min(8,width*.16);
    splash(c,x,splashY,z,u*1.5);
    local(c,x,y-hop*Math.min(24,width*.55),z*(.54+hop*.53),side*hop*.14,()=>{
      c.scale(-side,1-.16*arc(u*6));
      duck(c,{teal:i===1,turn:.9,flap:hop*1.6+Math.sin(u*22)*.46,foot:hop,blink:arc(u*8)});
    });
    if(par && t>.7) {
      splash(c,x,splashY,z,(t-.7)*3.4);
      star(c,x,y-Math.min(28,width*.62),13*arc((t-.7)*3.4),gold);
    }
  });
  if(targets.length===2) {
    const [a,b]=targets;
    for(const target of targets) streak(c,[[target.x,target.y],[(a.x+b.x)/2,(a.y+b.y)/2]],step(t,.6,.9),ice);
  }
}

function powered(c,{paths,drone,receivers},t) {
  for(const points of paths) {
    if(points.length<2) continue;
    streak(c,points,step(t,0,.65),ice,11);
    for(let j=1;j<points.length;j++) {
      const [x,y]=points[j];
      sparks(c,x,y,(step(t,0,.65)-j/(points.length-1))*2.6,52,gold);
      if(j===points.length-1) glow(c,x,y,62*step(t,.55,.8),mint);
    }
  }
  for(const {x,y,width} of receivers) {
    const u=step(t,.3,.8);
    disc(c,x,y,width*.45*u,'#ffcd3755',gold,3);
    star(c,x,y,18*arc(u));
  }
  if(!drone) return;
  const k=pop((t-.34)*3);
  const x=Math.max(60,Math.min(innerWidth-60,drone.x));
  local(c,x,drone.y-47*k,k*.72,Math.sin(t*13)*.19,()=>{
    for(const side of [-1,1]) {
      glow(c,side*65,38,28,ice);
      box(c,side*65-10,-18,20,42,5,gold,ink,4);
    }
    box(c,-56,-32,112,66,26,gradient(c,-32,32,'#b7efff','#254573','#091735'),ink,5);
    box(c,-46,-23,92,44,20,ink,ice,2);
    shape(c,'M-32 2Q-22 -18 -12 2M12 2Q22 -18 32 2M-6 7Q0 14 6 7',null,ice,5);
  });
}

function vault(c,wheel,t) {
  if(!wheel) return;
  local(c,wheel.x,wheel.y,wheel.width/300,0,()=>{
    const open=step(t,.3,.76);
    glow(c,0,0,184,gold);
    disc(c,0,0,89,ink,gold,6);
    for(let i=0;i<12;i++) {
      local(c,0,0,1,i*tau/12,()=>{
        const slide=step(t,i*.025,.23+i*.025);
        box(c,-10,-164+26*slide,20,39,5,gilt(c),ink,4);
        star(c,0,-121,15*arc((t-i*.025)*4));
      });
      local(c,0,0,1,i*tau/12+open*.58,()=>{
        c.translate(0,-open*86);
        shape(c,'M0 0L-48 -72L6 -84L30 -49Z',gradient(c,-80,0,'#be7533','#342641'),gold,1.7);
      });
    }
    if(open) {
      disc(c,0,0,82*open,ink,gold,5);
      label(c,'Q',0,-6,108*open,gold);
      star(c,41,-45,32*open);
    }
    // A hinged press makes contact just as the check is struck.
    if(t>.49) {
      const strike=step(t,.49,.78)-step(t,.8,1);
      local(c,119,-110,strike,1.2*(1-strike),()=>{
        shape(c,'M0 -21L21 0L-101 122L-137 87Z',gilt(c),ink,5);
        ray(c,0,0,-113,102,ink,8);
        disc(c,0,0,23,ink,gold,4);
        disc(c,0,0,9,gold);
        disc(c,-119,110,53,ink,gold,8);
        shape(c,'M-145 110L-128 127L-94 91',null,gold,13);
      });
    }
  });
}

export const VICTORY_KIT = Object.freeze({
  ...LAB_KIT, clamp, ease, mix, out, inks, metalRing, wordmark,
  alpha, sparks, splash, streak, jaws, step, arc, pop, gilt, seal,
});

// Coordinates for the board are measured once, then follow document scroll.
// The report destination can move as the results panel unfurls.
export function victory(c,s,p,end) {
  const {board:b,tier}=s;
  const t=clamp(p/.68);
  const fade=1-step(p,.57,.73);
  alpha(c,fade,()=>{
    const x=b.x-b.width/2,y=b.y-b.height/2;
    const scan=y+b.height*step(p,.01,.48);
    alpha(c,arc(p/.52),()=>{
      const g=c.createLinearGradient(0,scan-112,0,scan);
      g.addColorStop(0,s.wheel?'#ffd34800':'#34ffc000');
      g.addColorStop(1,s.wheel?'#ffd34866':'#40ffce66');
      c.fillStyle=g;
      c.fillRect(x,Math.max(y,scan-112),b.width,Math.min(scan-y,112));
      if(s.wheel) {
        const radius=b.width/2;
        const reach=Math.sqrt(Math.max(0,radius**2-(scan-b.y)**2));
        beam(c,b.x-reach,scan,b.x+reach,scan,gold);
      } else {
        beam(c,x,scan,x+b.width,scan,mint);
        const pad=s.ducks.length?-28:10, padH=s.ducks.length?-24:10;
        jaws(c,b.x,b.y,b.width+pad,b.height+padH,mint,.2*(1-step(p,.02,.32)));
      }
    });
    if(typeof s.customArt?.victoryScene==='function') s.customArt.victoryScene(c,s,t,VICTORY_KIT);
    if(s.ducks.length) paired(c,s.ducks,t,tier==='gold'||tier==='silver');
    if(s.paths.length) powered(c,s,t);
    if(s.wheel) vault(c,s.wheel,t);
  });
  const fly=step(p,.68,.95);
  const x=mix(b.x,end.x,fly), y=mix(b.y,end.y,fly)-arc(fly)*32;
  const k=pop((p-.51)*7);
  if(k>0) {
    alpha(c,1-step(p,.93,1),()=>{
      local(c,x,y,k*mix(1.09,end.width/160,fly),-.14*(1-fly),()=>seal(c,tier,step(p,.52,.66)));
    });
    shower(c,b.x,b.y,Math.min(b.width*.53,240),(p-.57)*2.4);
    sparks(c,end.x,end.y,(p-.9)*10,73,gold);
  }
}
