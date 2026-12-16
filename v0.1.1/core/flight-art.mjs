// Navigation art lives in viewport coordinates. No board snapshots or engine
// data: the only targets are the visible frame, ducks, wheel and header emblem.
import { clamp, ease, out, mix, tau, disc, local, shape, label, gradient, duck, stamp } from './signal-art.mjs';
import { box, ray, glow, star, beam, brass, pond, getPuzzleArt, LAB_KIT } from './lab-art.mjs';

const navy='#061128';
const cyan='#42f2ff';
const rose='#ff4a93';
const gold='#ffca3c';
const pulse=u=>Math.sin(Math.PI*clamp(u));
const part=(p,a,b)=>ease((p-a)/(b-a));
const metal=(c,h)=>gradient(c,-h,h,'#9ed8f2','#355370','#0c1931','#395775','#102039');

export function alpha(c,amount,paint) {
  if(amount<=0) return;
  c.save();
  c.globalAlpha*=clamp(amount);
  paint();
  c.restore();
}

export function sparks(c,x,y,t,r,color) {
  if(t<=0 || t>=1) return;
  alpha(c,1-t,()=>{
    for(let i=0;i<16;i++) {
      const a=i*2.4;
      const dx=Math.cos(a), dy=Math.sin(a);
      const len=r*(.45+.55*(i%5)/4);
      const d=out(t)*len;
      const tail=d*(.52+.46*t);
      ray(c,x+tail*dx,y+tail*dy,x+d*dx,y+d*dy,i%4?color:'white',i%3+1);
    }
    star(c,x,y,28*pulse(t*2));
  });
}

// The four jaws of the socket travel independently of the artwork.
export function jaws(c,x,y,w,h,col,open) {
  const size=Math.min(1.25,w/280,h/106);
  for(const sx of [-1,1]) for(const sy of [-1,1]) {
    local(c,x+sx*(w/2+open*66),y+sy*(h/2+open*25),size,0,()=>{
      c.scale(-sx,-sy);
      shape(c,'M-9 18V-4L-3 -10H50L39 3H10L2 11V29L-9 38Z',metal(c,19),'#041329',2);
      shape(c,'M-6 20V-4H36',null,col,2);
      disc(c,1,2,3,'#14213b','#deefff');
      for(let j=0;j<3;j++) ray(c,14+7*j,-2,17+7*j,-7,navy,3);
    });
  }
}

function cartridge(c,art,x,y,w,col,release) {
  const h=w*.4;
  box(c,x-w/2-7,y-h/2-8,w+14,h+16,12,metal(c,h/2),navy,3);
  c.save();
  c.beginPath();
  c.roundRect(x-w/2,y-h/2,w,h,8);
  c.clip();
  c.drawImage(art,x-w/2,y-h/2,w,h);
  c.restore();
  jaws(c,x,y,w,h,col,release);
  for(const side of [-1,1]) {
    local(c,x+side*(w/2+6+release*34),y,1,0,()=>{
      box(c,-7,-23,14,46,4,navy,'#577d9e',2);
      for(let i=-2;i<=2;i++) ray(c,-3,i*7,3,i*7,col,3);
    });
  }
}

function curtain(c,w,h,p,color) {
  c.fillStyle=gradient(c,0,h,'#040c1f','#143659','#051026');
  c.fillRect(0,0,w,h);
  for(let i=0;i<36;i++) {
    const a=i*tau/36;
    const u=(p*1.3+i*.376)%1;
    const r=40+u*u*Math.hypot(w,h)*.58;
    const tip=r+u*100;
    const dx=Math.cos(a),dy=Math.sin(a);
    ray(c,w/2+dx*r,h/2+dy*r,w/2+dx*tip,h/2+dy*tip,i%3?'#397096':color,1.5);
  }
  for(let i=0;i<4;i++) disc(c,w/2,h/2,(i+p)*h*.24,null,'#56cfff34',2);
}

function relay(c,s,p) {
  const {w,h,source,art,color,icon,frame}=s;
  const take=part(p,0,.52), dock=part(p,.5,.98);
  const reveal=part(p,.46,.9);
  alpha(c,(s.lift?part(p,0,.09):1)*(1-reveal),()=>curtain(c,w,h,p,color));
  const size=mix(mix(source.width,Math.min(w*.77,h*.94),take),icon.width,dock);
  const x=mix(mix(source.x,w/2,take),icon.x,dock);
  const y=mix(mix(source.y,h*.5,take),icon.y,dock)-pulse(dock)*44;
  alpha(c,1-part(p,.76,.98),()=>{
    cartridge(c,art,x,y,size,color,part(p,.4,.75));
  });
  alpha(c,pulse((p-.43)/.57),()=>{
    jaws(c,frame.x,frame.y,frame.width,frame.height,color,(1-reveal)*.83);
  });
  sparks(c,icon.x,icon.y,(p-.83)/.17,40,color);
}

function eject(c,s,p) {
  const {w,h,art,color,frame,state}=s;
  const u=part(p,.18,.94), fold=part(p,0,.31);
  const size=mix(mix(Math.min(w*.96,s.departure.width),Math.min(w*.81,h*.91),fold),frame.width,u);
  const x=mix(mix(s.departure.x,w/2,fold),frame.x,u);
  const y=mix(mix(s.departure.y,h/2,fold),frame.y,u)-pulse(u)*Math.min(68,h*.085);
  alpha(c,1-part(p,.26,.85),()=>curtain(c,w,h,1-p,color));
  alpha(c,1-fold,()=>jaws(c,x,y,size,mix(s.departure.height,size*.4,fold),color,0));
  alpha(c,1-part(p,.84,1),()=>{
    local(c,x,y,1,pulse(u)*.065*Math.sign(frame.x-w/2),()=>{
      cartridge(c,art,0,0,size,color,1-u);
      if(state) {
        const badge=state==='solved'?'#5fffc0':'#ffd262';
        box(c,-68,-15,136,30,5,navy,badge,2);
        label(c,state==='solved'?'VERIFIED':state==='progress'?'IN PROGRESS':'ATTEMPTED',0,0,15,badge);
      }
    });
  });
  for(const side of [-1,1]) sparks(c,frame.x+side*frame.width*.45,frame.y,(p-.73)/.27,56,color);
}

export function splash(c,x,y,z,t) {
  if(t<=0 || t>=1) return;
  alpha(c,1-t,()=>{
    local(c,x,y,z,0,()=>{
      c.save();
      c.scale(1,.23);
      for(const r of [55,96,135]) disc(c,0,0,r*out(t),null,'#a0ffff',5);
      c.restore();
      for(let i=-6;i<=6;i++) {
        const dx=i*15*t;
        const dy=-(36+i*i%7*10)*pulse(t)+t*21;
        disc(c,dx,dy,2+(i+7)%5,'#59e8ff','white',1);
      }
    });
  });
}

function water(c,w,h,t) {
  const top=h*(.55+.56*part(t,.51,1));
  for(let i=0;i<3;i++) {
    const y=top+i*h*.085;
    c.beginPath();
    c.moveTo(0,h);
    for(let x=0;x<=w+9;x+=8) {
      c.lineTo(x,y+Math.sin(x*.013+t*9+i)*16+Math.sin(x*.024-t*8)*9);
    }
    c.lineTo(w,h);
    c.fillStyle=gradient(c,y-26,h,['#47e5dd','#049db7','#096493'][i],'#042f67');
    c.fill();
    c.strokeStyle=i?'#6ffdee88':'#daffff';
    c.lineWidth=3;
    c.stroke();
  }
  for(let i=0;i<64;i++) {
    const x=(i*137+90*t)%w,y=top+28+(i*31%300);
    ray(c,x,y,x+4+i%6*8,y,i%4?'#7bf4fc66':'#e1ffff',1+i%3);
  }
}

function ducks(c,s,p,landingOnly) {
  const {w,h,targets}=s;
  const z=Math.min(w/516,h/420,1.58);
  const waterline=h*.58;
  if(!landingOnly) {
    alpha(c,1-part(p,.44,.86),()=>{
      c.fillStyle='#12438b';
      c.fillRect(0,0,w,h);
      const fit=Math.max(w/360,h/180);
      local(c,w/2,h*.54,fit,0,()=>{
        c.translate(-180,-77);
        pond(c,p,true);
      });
      beam(c,w/2,0,w/2,h,cyan);
    });
    alpha(c,1-part(p,.7,1),()=>water(c,w,h,p));
  }
  for(const [i,side] of [-1,1].entries()) {
    const t=clamp((p-i*.052)/.94);
    const dest=targets[i];
    const take=landingOnly?0:.39;
    const flight=part(t,take,1);
    const apex=pulse(flight);
    const launchX=landingOnly?dest.x-side*34*z:w/2+side*Math.min(w*.23,h*.33)+z*55*(ease(t*2)-.5);
    const launchY=landingOnly?dest.y+58*z:waterline-43*z;
    const x=mix(launchX,dest.x,flight)-side*apex*z*31;
    const y=mix(launchY,dest.y,flight)-apex*(landingOnly?42*z:Math.min(h*.24,launchY*.56));
    const sc=mix(z*(landingOnly?.56:1.07),dest.width/104,flight);
    const squash=pulse((t-.23)/.22);
    const bob=landingOnly?0:Math.sin(t*tau*1.5)*z*7;
    if(!landingOnly) {
      splash(c,launchX,waterline,z,(t-.35)*2.7);
      alpha(c,.26*(1-part(t,.32,.55)),()=>{
        local(c,x,waterline+27*z,sc,0,()=>{
          c.scale(1,-.52);
          duck(c,{teal:i===1,turn:.9});
        });
      });
    }
    alpha(c,1-part(t,.82,1),()=>{
      local(c,x,y+bob,sc,side*(.17*apex-.1*squash),()=>{
        c.scale(1+squash*.16,1-squash*.22);
        duck(c,{teal:i===1,turn:.9-.76*apex,flap:apex*1.9+waveWing(t),foot:.52*apex,
          blink:pulse((t-.24)*10),tilt:-.22*apex});
      });
    });
    splash(c,dest.x,dest.y+dest.height*.26,Math.min(1,z),(t-.78)/.22);
  }
}
function waveWing(t) {
  return Math.sin(t*tau*3)*.37;
}

function reflect(c,x,y,angle,scale) {
  local(c,x,y,scale,angle,()=>{
    glow(c,0,0,60,cyan);
    box(c,-50,-12,100,24,6,gradient(c,-12,12,'#fff',cyan,'#2543b1'),navy,3);
    for(let j=0;j<2;j++) ray(c,-22+10*j,7,-10+10*j,-8,'white',3);
    for(const side of [-1,1]) box(c,side*47-6,-15,12,30,3,'#344475','#9ddcff');
  });
}
export function streak(c,points,t,color,tip=24) {
  for(let i=0;i<points.length-1;i++) {
    const v=clamp(t*(points.length-1)-i);
    if(!v) break;
    const [x,y]=points[i], [a,b]=points[i+1];
    const ex=mix(x,a,v), ey=mix(y,b,v);
    beam(c,x,y,ex,ey,color);
    if(v<1) {
      glow(c,ex,ey,42,color);
      star(c,ex,ey,tip);
    }
  }
}

function laser(c,s,p,landingOnly) {
  const {w,h,frame:f}=s;
  const z=Math.min(w/620,h/495,1.24);
  const a=w*.27,b=w*.73;
  const y=h*.67, top=h*.28;
  const x0=f.x-f.width/2, x1=f.x+f.width/2, y0=f.y-f.height/2, y1=f.y+f.height/2;
  if(!landingOnly) {
    alpha(c,1-part(p,.41,.78),()=>{
      c.fillStyle=gradient(c,0,h,'#0a0d29','#291158','#06162f');
      c.fillRect(0,0,w,h);
      for(let i=-14;i<=14;i++) {
        ray(c,w/2+i*33,h*.4,w/2+i*115,h,'#9042dd7f');
        ray(c,w/2+i*33,h*.4,w/2+i*84,0,'#4b5dc859');
      }
      for(let i=0;i<12;i++) {
        const d=((i+p*2)%12/12)**2;
        ray(c,0,h*(.4+.6*d),w,h*(.4+.6*d),'#734ece92',2);
      }
      glow(c,w/2,h*.4,w*.32,'#6623b2');
      const slide=part(p,.03,.23);
      const points=[[0,y],[a,y],[a,top],[b,top],[b,y],[w,y]];
      streak(c,points,clamp(p/.64),rose);
      streak(c,[...points].reverse(),clamp(p/.64),cyan);
      for(let i=1;i<=4;i++) {
        const [x,py]=points[i];
        const dir=i<3?-1:1;
        reflect(c,x+(i===2?(1-slide)*w*.17:0),py,dir*(Math.PI/4+1.7*(1-out(p*4))),z);
        sparks(c,x,py,(p-(i===1||i===4?.1:.21))*3.4,79*z,i<3?rose:cyan);
      }
      // The drone breaks the plane of the glass and dives into the cut.
      const recoil=part(p,.23,.45);
      const nose=a+(1-slide)*w*.17+110*z;
      local(c,mix(nose,w*.5,recoil),mix(top,h*.49,recoil),z*(.81+recoil*.72),-.21*pulse(p*4)+.2*pulse((p-.23)*4),()=>{
        for(const side of [-1,1]) {
          local(c,side*85,0,1,0,()=>{
            glow(c,0,36,54,cyan);
            shape(c,'M-13 17H13L0 50Z',cyan);
            box(c,-16,-19,32,46,6,gold,navy,5);
          });
        }
        box(c,-76,-38,152,85,35,metal(c,42),navy,6);
        box(c,-63,-27,126,53,25,navy,'#c0faff',3);
        for(const x of [-26,26]) {
          glow(c,x,0,26,cyan);
          box(c,x-7,-13,14,26,6,cyan);
        }
      });
    });
  }
  const cut=landingOnly?p:clamp((p-.42)/.58);
  alpha(c,1-part(cut,.74,1),()=>{
    for(const side of [-1,1]) {
      const x=side===1?x1:x0;
      streak(c,[[f.x,y0],[x,y0],[x,y1],[f.x,y1]],cut*1.48,side===1?cyan:rose);
      sparks(c,x,y0,(cut-.22)*3,56,cyan);
      sparks(c,x,y1,(cut-.45)*3,56,rose);
    }
    sparks(c,f.x,y1,(cut-.65)*4,86,cyan);
  });
}

function dial(c) {
  c.scale(2,2);
  disc(c,0,0,193,'#180d23',gold,3);
  disc(c,0,0,184,'#63321b','#ffe5a0',3);
  disc(c,0,0,174,'#201427','#ca8233',2);
  for(let j=0;j<52;j++) {
    if(j%2===0) {
      label(c,String.fromCharCode(65+j/2),0,-151,23,'#fff1bb');
      disc(c,0,-180,3,'#fffabc');
    }
    ray(c,0,-128,0,j%2?-133:-139,gold,2);
    c.rotate(tau/52);
  }
  disc(c,0,0,122,null,'#ffe199',5);
  c.globalCompositeOperation='destination-out';
  disc(c,0,0,120,'black');
}

function cipher(c,s,p,landingOnly) {
  const {w,h,frame,gears}=s;
  const z=Math.min(w*.38,h*.41);
  const zoom=landingOnly?1:part(p,.32,.86);
  const x=mix(w/2,frame.x,zoom),y=mix(h/2,frame.y,zoom);
  const radius=mix(z,Math.min(frame.width,frame.height)*(landingOnly?.49:.62),zoom);
  const open=landingOnly?1:part(p,.41,.86);
  if(!landingOnly) {
    c.save();
    c.beginPath();
    c.rect(0,0,w,h);
    c.moveTo(x+radius*open,y);
    c.arc(x,y,radius*open,0,tau);
    c.clip('evenodd');
    alpha(c,1-part(p,.65,.93),()=>{
      c.fillStyle=gradient(c,0,h,'#160e23','#5c2a30','#0b1426');
      c.fillRect(0,0,w,h);
      for(let i=0;i<10;i++) {
        const angle=i*tau/10+.18;
        const r=z*(i%2?.38:.57);
        const d=z*1.49+open*r;
        local(c,x+Math.cos(angle)*d,y+Math.sin(angle)*d,1,p*(i%2?2:-1.4),()=>{
          alpha(c,.6,()=>c.drawImage(gears.small,-r,-r,r*2,r*2));
        });
      }
      glow(c,x,y,z*1.33,gold);
      for(let i=0;i<10;i++) {
        local(c,x,y,z/196,i*tau/10+.42*p,()=>{
          c.translate(0,-open*190);
          shape(c,'M0 0L-123 -132L-52 -190L21 -166L46 -91Z',
            gradient(c,-156,0,'#ab662a','#452747','#181b34'),gold,1.6);
          shape(c,'M-87 -120L-21 -34',null,'#fba944',3);
        });
      }
    });
    c.restore();
  }
  alpha(c,1-part(p,.73,1),()=>{
    for (const dir of [-1,1]) {
      const r=radius*(dir===1?1:.63);
      const drift=landingOnly?0:(1-out(p*2.36))*w*.26*dir;
      local(c,x+drift,y+drift*.32,1,dir*(1-ease(p*1.32))*2.8,()=>{
        c.drawImage(gears.rim,-r,-r,r*2,r*2);
        for (const a of [0,Math.PI]) {
          c.beginPath();
          c.arc(0,0,r*.99,a,a+1.28);
          c.strokeStyle=dir===1?'#fff0a5':cyan;
          c.lineWidth=2.5;
          c.stroke();
          star(c,Math.cos(a+1.28)*r*.99,Math.sin(a+1.28)*r*.99,11);
        }
      });
    }
    for(let i=0;i<4;i++) {
      const a=i*tau/4;
      const dx=x+Math.sin(a)*radius*.93,dy=y+Math.cos(a)*radius*.93;
      sparks(c,dx,dy,(p-.33)*2.4,67,gold);
      star(c,dx,dy,16*pulse(p));
    }
  });
  if(!landingOnly) alpha(c,1-part(p,.43,.68),()=>{
    const r=z*.24*(1+.13*pulse((p-.29)*5));
    local(c,x,y,r/50,0,()=>{
      box(c,-44,-51,88,102,9,gradient(c,-52,51,'#fff18b','#cd7421','#fcbd4e'),navy,4);
      box(c,-33,-40,66,80,4,navy,'#664836',3);
      label(c,'KJ73Q'[Math.min(4,Math.floor(p*10))],0,-3,53,cyan);
      glow(c,0,0,40,cyan);
    });
  });
}

const specials={'laser-push':laser,'mirror-ducks':ducks,'cipher-trays':cipher};
export const FLIGHT_KIT = Object.freeze({
  ...LAB_KIT, clamp, ease, out, mix, alpha, sparks, splash, streak, jaws, part, pulse, metal, curtain,
});
export function signature(slug) {
  return Object.hasOwn(specials,slug) || typeof getPuzzleArt(slug)?.flightScene==='function';
}

export function makeFlightPainter(canvas,s) {
  const c=canvas.getContext('2d');
  const {w,h,slug,source,art,color,kind}=s;
  const ratio=Math.min(devicePixelRatio,Math.sqrt(1050000/(w*h)));
  canvas.width=Math.round(w*ratio);
  canvas.height=Math.round(h*ratio);
  c.setTransform(canvas.width/w,0,0,canvas.height/h,0,0);
  c.lineJoin='round';
  c.lineCap='round';
  if(slug==='cipher-trays' && kind!=='return') {
    s.gears={
      rim:stamp(800,800,dial),
      small:stamp(320,320,g=>brass(g,0,0,153,0,1)),
    };
  }
  const customFlight=getPuzzleArt(slug)?.flightScene;
  const sceneFn=typeof customFlight==='function'
    ? (cc,ss,pp,landingOnly)=>customFlight(cc,ss,pp,landingOnly,FLIGHT_KIT)
    : specials[slug];
  return p=>{
    c.clearRect(0,0,w,h);
    if(kind==='return') return eject(c,s,p);
    if(!sceneFn) return relay(c,s,p);
    if(kind==='start') return sceneFn(c,s,p,true);
    // A repeat is a separate cut. Pop the cartridge, then go straight to the
    // landing on the real board without fast-forwarding a whole scene.
    if(s.quick) {
      const snap=part(p,0,.51);
      alpha(c,1-part(p,.36,.62),()=>curtain(c,w,h,p,color));
      alpha(c,1-part(p,.29,.59),()=>{
        const width=mix(source.width,Math.min(w*.86,h*1.1),snap);
        cartridge(c,art,mix(source.x,w/2,snap),mix(source.y,h/2,snap),width,color,snap);
      });
      if(p>.36) sceneFn(c,s,(p-.36)/.64,true);
      return;
    }

    const take=part(p,0,.32);
    if(p<.33) alpha(c,s.lift?part(p,0,.07):1,()=>curtain(c,w,h,p,color));
    const u=clamp((p-.14)/.86);
    alpha(c,part(p,.14,.32),()=>sceneFn(c,s,u,false));
    alpha(c,1-part(p,.16,.34),()=>{
      const x=mix(source.x,w/2,take);
      const y=mix(source.y,h/2,take);
      const width=mix(source.width,Math.min(w*1.14,h*1.78),take);
      cartridge(c,art,x,y,width,color,part(p,.05,.29));
    });
  };
}
