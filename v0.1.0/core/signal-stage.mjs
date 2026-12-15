import { clamp, ease, out, mix, inks, tau, local, shape, label, disc, gradient, stamp, metalRing, duck, wordmark } from './signal-art.mjs';

const cyan = inks[0];
const pulse = x => Math.sin(Math.PI * clamp(x));
const blink = x => pulse(x * 7);
function line(c, points, ink, width) {
  c.beginPath();
  for (const [x,y] of points) c.lineTo(x,y);
  c.strokeStyle = ink;
  c.lineWidth = width;
  c.stroke();
}

// A pair of mirrored circuit boards with sockets running to the central iris.
function environment(w, h, scale) {
  return stamp(Math.ceil(w * scale), Math.ceil(h * scale), c => {
    c.scale(scale, scale);
    const sky = c.createRadialGradient(0,0,0,0,0,Math.max(w,h) * .64);
    sky.addColorStop(0,'#11416a');
    sky.addColorStop(.54,'#071932');
    sky.addColorStop(1,'#020515');
    c.fillStyle = sky;
    c.fillRect(-w/2,-h/2,w,h);
    for (let x = 0; x < w/2; x += 36) {
      for (const s of [-1,1]) line(c,[[s*x,-h/2],[s*x,h/2]],'#5bcaff12',1);
    }
    for (let y = -Math.floor(h/72)*36; y <= h/2; y += 36) {
      line(c,[[-w/2,y],[w/2,y]],'#5bcaff12',1);
    }
    for (const sx of [-1,1]) for (const sy of [-1,1]) {
      c.save();
      c.scale(sx,sy);
      for (let i = 0; i < 12; i++) {
        const y = 12+i*14;
        const x = w*.26 + Math.sin(i*.45)*52;
        const length = 40 + (i%4)*15;
        const points = [[92,y],[x,y],[x+length,y+length],[w*.48-i%3*18,y+length]];
        line(c,points, i%4 ? '#204569' : '#36709b', i%4 ? 1 : 2);
        disc(c,...points[3],3,'#051429','#427699');
        if (i%4 === 0) disc(c,...points[2],2, sx < 0 ? cyan : inks[1]);
      }
      for (let i = 0; i < 24; i++) {
        const x = (i*137 % 109)/218*w;
        const y = (i*73 % 101)/202*h;
        line(c,[[x-3,y],[x+3,y]],'#6392b8',1);
        line(c,[[x,y-3],[x,y+3]],'#6392b8',1);
      }
      c.restore();
    }
  });
}

function burst(c,x,y,age,r,ink,count) {
  if (age < 0 || age >= 1) return;
  c.save();
  c.globalAlpha *= (1-age)**2;
  disc(c,x,y,r*out(age),null,ink,4*(1-age));
  for (let i=0; i<count; i++) {
    const a = i*2.4;
    const dx = Math.cos(a), dy = Math.sin(a);
    const d = out(age)*(1+(i*13%17)/14)*r;
    const tip = d + (1-age)*(i%5+1)*r*.08;
    line(c,[[x+dx*d,y+dy*d],[x+dx*tip,y+dy*tip]],i%3 ? ink : 'white',i%4+1);
  }
  c.restore();
}
function beam(c,points,ink) {
  for (const [color, width] of [[ink+'24',22],[ink+'55',10],[ink,5],['white',2]]) line(c,points,color,width);
}
// Bright pinpoints on the metal, then streaks with a common vanishing point.
function glint(c,x,y,size) {
  local(c,x,y,size,0,()=>{
    shape(c,'M0 -1L.12 -.13L.74 0L.12 .13L0 1L-.12 .13L-.74 0L-.12 -.13Z','white');
  });
}
function wake(c,t,w,h,detail) {
  if(t<.87 || t>3.6) return;
  const reach=Math.hypot(w,h)/2;
  c.save();
  c.globalAlpha=pulse((t-.87)/2.73);
  for(let i=0;i<(detail?54:16);i++) {
    const theta=i*2.4;
    const depth=((t-.87)*.87+i*.618)%1;
    const r=60+reach*depth**3;
    const end=r+depth*depth*270;
    const x=Math.cos(theta), y=Math.sin(theta);
    line(c,[[r*x,r*y],[end*x,end*y]],inks[i%3]+'aa',depth*3+.1);
    if(i%5===0) glint(c,end*x,end*y,depth*10);
  }
  c.restore();
}
// Displace a narrow band of blueprint lines behind the ignition front.
function pressure(c,t,w,h) {
  const u=clamp((t-.86)/.91);
  const r=out(u)*Math.hypot(w,h)*.52;
  c.save();
  c.globalAlpha=pulse(u);
  for(const s of [-1,1]) {
    for(let j=0;j<8;j++) {
      const a=tau*j/8;
      const dx=Math.cos(a), dy=Math.sin(a);
      const x=r*dx, y=r*dy;
      const d=Math.min(60,r*.17)*s;
      line(c,[[x*.55,y*.55],[x*.8,y*.8],[x*.9-dy*d,y*.9+dx*d],[x-dy*d,y+dx*d]],j%2?cyan:'#fff',2);
      disc(c,x-dy*d,y+dx*d,3,cyan);
    }
  }
  for(let i=-3;i<=3;i++) disc(c,0,0,r*(1+.022*i),null,'#83edff66',i?1:4);
  c.restore();
}
function ring(c,art,x,y,r,angle) {
  local(c,x,y,r/200,angle,()=>c.drawImage(art,-200,-200,400,400));
}
function gate(c, rings, t, idle, time, r, y, detail) {
  const fire = clamp((t-.88)/.92);
  const zoom = 1+fire**3*4;
  const hit = pulse((t-.86)*4);
  local(c,Math.sin(t*100)*hit*5,y, r/200*zoom,0,()=>{
    const spin = ease(t/.8)*2.5 + time*.05;
    const open = ease((t-.94)/.54);
    if (open < 1) {
      disc(c,0,0,172,'#030a18');
      for (let i=0;i<10;i++) {
        local(c,0,0,1,i*tau/10+spin*.7,()=>{
          c.translate(0,-open*160);
          shape(c,'M0 0L-88 -88L10 -149L56 -85Z',gradient(c,-130,0,'#517293','#112443','#09172b'),'#060f21',3);
          shape(c,'M-70 -83L-18 -28',null,i%2 ? cyan : '#6098b0',2);
        });
      }
    }
    ring(c,rings[0],0,0,200,-spin);
    if (idle) {
      const peek = pulse((time%5)/3);
      local(c,120,-112-peek*30,.64,.64,()=>duck(c,{headOnly:true,blink:blink(time%5-1.4),turn:0}));
      // Mask the bottom of the peeking face with the iris rim.
      c.save();
      c.beginPath();
      c.arc(0,0,178,0,tau);
      c.clip();
      ring(c,rings[0],0,0,200,-spin);
      c.restore();
    }
    ring(c,rings[2],0,0,115,spin*1.7);
    for (let i=0; i<40; i++) {
      const a = i*tau/40;
      const on = i < t*51 || (idle && (40+i-time*5%40)%40 < 4);
      disc(c,Math.cos(a)*109,Math.sin(a)*109,2.8,on ? inks[2] : '#325474');
    }
    if (t<1.1) {
      local(c,0,0,1-.14*pulse(t*3)-ease((t-.8)/.3),0,()=>{
        disc(c,0,0,64,'#050c20',cyan,2);
        disc(c,0,0,56,gradient(c,-55,58,'#9cffff','#06bbec','#0348ad','#029bd6'),'#e4ffff',3);
        shape(c,'M-47 -14Q0 -30 47 -14Q34 -53 0 -51Q-34 -53 -47 -14','#ffffff48');
        shape(c,'M-14 -24Q-18 -27 -18 -21V22Q-18 28 -12 25L25 4Q31 0 24 -4Z','#fff','#084389',3);
      });
    }
  });
  burst(c,0,y,(t-.86)*1.22,r*1.8,cyan,detail ? 56 : 16);
}

// Follow a ray over two pivoting mirrors. Propagation is by segment, so the
// impact at each corner can be scored independently.
function laser(c,t,span,lockY,detail) {
  const points = [[-span*1.8,-172],[-span*.62,-106],[span*.44,-208],[0,-56]];
  const u = (t-2.32)*2.42;
  for (let i=0; i<3; i++) {
    const [x,y] = points[i];
    const [a,b] = points[i+1];
    const p = clamp(u-i);
    if (p) beam(c,[[x,y],[mix(x,a,p),mix(y,b,p)]],cyan);
    if (i<2) {
      local(c,a,b,out(2*(u-i+.6)),(i?1:-1)*(.24+pulse(u-i+.6)),()=>{
        shape(c,'M-44 -5H44L36 8H-36Z',gradient(c,-5,8,'white',cyan,'#1457a3'),'#8fffff',2);
      });
      burst(c,a,b,(u-i-1)*1.7,38,cyan,detail?16:5);
    }
  }
  for (let i=0;i<3;i++) {
    const p = ease((u-3)*.66);
    const x = span*(i-1);
    if (p) beam(c,[[0,-56],[x*p,mix(-56,lockY,p)]],inks[i]);
    if (i<2) burst(c,x,lockY,(t-4.06)*2,55,inks[i],detail?20:6);
  }
}

// The pose is silhouette-first: falling, flattened, double take, windup, stomp.
function intruder(c,t,x,y) {
  const drop = clamp((t-4.04)/.39);
  const land = pulse((t-4.43)/.22);
  const wind = ease((t-4.97)/.34)-ease((t-5.31)/.12);
  const stomp = pulse((t-5.43)/.23);
  const s = 1-.32*land-.22*stomp+.1*wind;
  local(c,x-(1-drop)*168,y-51*s-480*(1-drop*drop)-wind*12,1,
    (drop-1)*5+wind*.18,()=>{
      c.scale(2-s,s);
      duck(c,{turn:1-ease((t-4.45)*4),blink:blink(t-4.74)+blink(t-5.42),
        flap:wind*1.7+.8*land,foot:wind,tilt:-wind*.42-land*.18});
    });
}

function cartridge(c,color) {
  shape(c,'M-82 -119H82L106 -95V93L83 116H-83L-106 93V-95Z','#040b1a','#020613',8);
  shape(c,'M-82 -119H82L106 -95V93L83 116H-83L-106 93V-95Z',
    gradient(c,-120,116,'#80a0c8','#243759','#0f2038','#436181','#121d37'),color,2);
  shape(c,'M-69 -103H69L90 -82V78L68 100H-68L-90 78V-82Z','#061327','#050919',4);
  shape(c,'M-60 -91H60L78 -72V73L59 92H-59L-78 73V-72Z',color+'22',color,2);
  for (const s of [-1,1]) {
    local(c,0,0,1,s<0?Math.PI:0,()=>{
      shape(c,'M-58 -115H58L51 -106H-51Z',color);
      for(let j=-2;j<=2;j++) disc(c,98,j*12,2,color);
    });
  }
}
function reel(c, images, i, age, elapsed, stop, iconSize, detail) {
  const color=inks[i];
  const left = Math.max(0,stop-elapsed);
  const kick = pulse(age*4);
  cartridge(c,color);
  c.save();
  c.beginPath();
  c.rect(-75,-82,150,164);
  c.clip();
  const position = Math.min(8*left,5*left*left);
  c.fillStyle=gradient(c,-82,82,'#385379','#c7e1ef','#eff9ff','#c2dced','#3a5872');
  c.fillRect(-75,-82,150,164);
  for (let j=Math.floor(position)-1;j<=Math.ceil(position)+1;j++) {
    if (!left && j!==0) continue;
    const img = images[(i+Math.abs(j))%images.length];
    const y = (j-position)*148+kick*10;
    const side = iconSize*(1-.22*clamp(Math.abs(y)/110));
    if (img.naturalWidth) {
      if (side) c.drawImage(img,-side/2,y-side/2,side,side);
    } else label(c,String(i+1),0,y,64,'#082144');
  }
  c.fillStyle=gradient(c,-83,83,'#02091ba0','#01081800','#01081800','#01081800','#02091ba0');
  c.fillRect(-75,-83,150,166);
  c.restore();
  if(age>=0 && age<.42) {
    const x=mix(-105,120,age/.42);
    line(c,[[x-22,78],[x+22,-78]],'#ffffff70',12);
    line(c,[[x-35,78],[x+9,-78]],'#ffffff70',4);
  }
  for (const side of [-1,1]) {
    local(c,side*(99-18*out(age*7)),0,1,side===1?Math.PI:0,()=>{
      shape(c,'M-15 -13H0L14 0L0 13H-15Z',color,'#050d21',3);
    });
  }
  burst(c,0,0,age*1.8,98,color,detail?28:8);
}

export function createStage(canvas, cards, catalog, targets, landing) {
  const c = canvas.getContext('2d');
  const images = catalog.map(card => {
    const image = new Image();
    const svg = card.querySelector('.daily-home-card-icon svg');
    if (svg) image.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(svg));
    return image;
  });
  const names = cards.map(card=>card.querySelector('h3').textContent);
  const preview = Boolean(document.querySelector('.daily-day-sim-badge'));
  const rings = inks.map((_,i)=>metalRing(i));
  let w,h,unit,sky,detail;
  function resize(high) {
    detail=high;
    const ratio=Math.min(devicePixelRatio, Math.sqrt((high?1200000:500000)/(innerWidth*innerHeight)));
    canvas.width=Math.round(innerWidth*ratio);
    canvas.height=Math.round(innerHeight*ratio);
    canvas.style.width=innerWidth+'px';
    unit=Math.min(innerHeight/768,innerWidth/470);
    w=innerWidth/unit;
    h=innerHeight/unit;
    sky=environment(w,h,unit*ratio);
    c.setTransform(canvas.width/w,0,0,canvas.height/h,canvas.width/2,canvas.height/2);
    c.lineJoin='round';
    c.lineCap='round';
    targets.forEach((button,i)=>{
      const rect=cards[i].querySelector('.daily-home-card-icon').getBoundingClientRect();
      landing[i]={x:(rect.x+rect.width/2-innerWidth/2)/unit, y:(rect.y+rect.height/2-innerHeight/2)/unit,
        size:rect.width/unit,visible:rect.top>=0 && rect.bottom<=innerHeight && rect.width>0};
    });
  }
  function paint(seconds, stops, calm, idleTime) {
    const idle=seconds<0;
    const t=idle?0:calm?13:seconds;
    const time=idle?idleTime:t;
    const span=Math.min(295,w*.31);
    const narrow=w<780;
    const r=Math.min(186,w*.377);
    const titleSize=Math.min(1.21,w/674);
    const lockY=83;
    const door=ease((t-14)/1.6);
    c.clearRect(-w/2-2,-h/2-2,w+4,h+4);
    c.save();
    if (calm && !idle) c.globalAlpha=1-ease((seconds-3.45)/.55);
    if (door) {
      for(const side of [-1,1]) {
        const half=sky.width/2;
        const x=side<0?-w/2:0;
        c.drawImage(sky,side<0?0:half,0,half,sky.height,x+side*w/2*door,-h/2,w/2,h);
        const edge=side*door*w/2;
        beam(c,[[edge,-h/2],[edge,h/2]],cyan);
      }
    } else c.drawImage(sky,-w/2,-h/2,w,h);
    // Calibration ticks and a rotating halo behind the device.
    if (t>.86 && t<1.77) pressure(c,t,w,h);
    wake(c,t,w,h,detail);
    if (t<14) {
      local(c,0,30,1,time*.045,()=>{
        c.setLineDash([2,12]);
        disc(c,0,0,Math.min(334,w*.48),null,'#60bbef66',5);
        c.setLineDash([86,24]);
        disc(c,0,0,Math.min(312,w*.46),null,'#60bbef45',1);
      });
    }
    if (t<3.42) {
      const y=24*(1-ease(t));
      for (let i=2;i>=0;i--) {
        const u=(t-1.18-i*.34)/1.1;
        if (u<=0 || u>=1) continue;
        ring(c,rings[i],0,y,45+u**3*950,(i%2?1:-1)*u*2.8);
      }
      if (t<1.82) gate(c,rings,t,idle,time,r,y,detail);
      if (t<.68) {
        c.save();
        c.globalAlpha=1-ease(t/.58);
        local(c,0,-250-90*ease(t/.6),titleSize*.9,0,()=>wordmark(c));
        label(c,'D A I L Y   C Y B E R   P U Z Z L E S',0,-250+titleSize*47+17,18,'#9dfbff');
        c.restore();
      }
    }
    if (t>=2.25 && t<6.53) {
      c.save();
      c.globalAlpha=1-ease((t-5.85)/.4);
      laser(c,t,span,lockY,detail);
      const size=Math.min(111,span*.44);
      for (let i=0;i<3;i++) {
        const x=(i-1)*span;
        const y=lockY+(i===2?12*pulse((t-4.43)/.22)+20*pulse((t-5.43)/.33):0);
        const lit=t>=(i===2?5.43:4.06);
        local(c,x,y,size/100*out((t-3.21-.09*i)*3),0,()=>{
          disc(c,0,0,83,'#081027');
          ring(c,rings[i],0,0,106,lit?0:t*1.8);
          disc(c,0,0,50,lit?inks[i]:'#263b57','#fff',2);
          shape(c,lit?'M-25 0L-6 18L27 -18':'M-17 -1V-12A17 17 0 0 1 17 -12V-1M-23 -1H23V24H-23Z',null,lit?'#061429':'#fff',8);
        });
      }
      if (t>=4.04) intruder(c,t,span,lockY-size*.92);
      burst(c,span,lockY,(t-5.43)*1.6,190,inks[2],detail?40:12);
      c.restore();
    }

    const count=cards.length;
    const spacing=Math.min(314,w*.316);
    const scale=Math.min(1,spacing/239);
    const rise=ease((t-9.25)/1.4);
    const reelY=mix(0,47,rise);
    if (t>6.46 && t<9.56) {
      c.save();
      c.globalAlpha=out((t-6.46)*3)*(1-ease((t-8.97)*1.7));
      label(c,'L O C K   T H E   S I G N A L',0,-222,26,'#fff',w*.84);
      label(c,t<8.86?'Tap a reel to stop it':'Signal locked',0,255,23,'#a4eeff');
      c.restore();
    }
    cards.forEach((card,i)=>{
      const x=(i-(count-1)/2)*spacing;
      const age=t-stops[i];
      const btn=targets[i];
      const active=t>=6.52 && age<0;
      if (btn.hidden===active) btn.hidden=!active;
      if (active) {
        const left=(50+100*x/w)+'%';
        const width=Math.max(44,210*scale*unit)+'px';
        const height=Math.max(44,234*scale*unit)+'px';
        if (btn.style.left!==left) btn.style.left=left;
        if (btn.style.width!==width) btn.style.width=width;
        if (btn.style.height!==height) btn.style.height=height;
      }
      if (t<5.8) return;
      const enter=out((t-5.8-i*.11)/.62);
      const land=landing[i];
      const flight=ease((t-14.22-.32*i)/1.16);
      const arch=pulse(flight);
      const y=reelY-(1-enter)*h*.68+12*pulse(age*4);
      const departure=14.22+.32*i;
      if (t<departure+.35) {
        c.save();
        const retract=ease((t-departure)/.35);
        c.globalAlpha*=1-retract;
        local(c,x,y,scale*(1+.07*pulse(age*5))*(1-retract), (1-enter)*.2,()=>{
          reel(c,images,i,age,t,stops[i],t>=departure?0:126,detail);
        });
        if (age>=0) {
          c.globalAlpha*=out(age*6);
          const words=names[i].split(' ');
          const split=narrow && names[i].length>11 ? Math.ceil(words.length/2) : words.length;
          const font=narrow?19:22;
          label(c,words.slice(0,split).join(' '),x,y+scale*119+26,font,'white',spacing*.95);
          label(c,words.slice(split).join(' '),x,y+scale*119+50,font,'white',spacing*.95);
        }
        c.restore();
      }
      if (t>=14.22+.32*i && flight<1) {
        const dx=mix(x,land.visible?land.x:x,flight)+arch*(i-1)*38;
        const dy=mix(reelY,land.visible?land.y:h*.55,flight)-arch*85;
        const side=mix(scale*126,land.size,flight);
        c.save();
        if(!land.visible) c.globalAlpha=1-flight;
        if(images[i].naturalWidth) c.drawImage(images[i],dx-side/2,dy-side/2,side,side);
        if(i===count-1) local(c,dx,dy-side*.45, .6*scale*pulse(flight),-.5+flight,()=>duck(c,{flap:flight*2}));
        c.restore();
      }
      if (land.visible) burst(c,land.x,land.y,(t-15.38-.32*i)*2.3,52,inks[i],detail?22:8);
    });
    if (t>4.39 && t<6.48) {
      c.save();
      c.globalAlpha=1-ease((t-6.19)/.29);
      const good=t>=5.43;
      local(c,0,-266,out((t-4.39)*10)+pulse((t-5.43)*4)*.08,0,()=>{
        const ink=good?'#52ffd2':inks[1];
        shape(c,'M-187 -34H164L187 -11V34H-164L-187 11Z','#040d1d',ink,3);
        label(c,good?'ACCESS GRANTED':'UNRECOGNIZED USER',0,0,27,ink);
      });
      c.restore();
    }
    if (t>=9.28 && t<10.64) {
      for(let j=0;j<3;j++) {
        const p=clamp((t-9.28)/1.36);
        const pts=[];
        for(let k=0;k<=30;k++) {
          const q=p*k/30;
          pts.push([(j-1)*spacing*(1-q)+Math.sin(q*11+j*2.09)*q*74,-scale*112-144*q]);
        }
        c.save();
        c.globalAlpha=1-ease((p-.7)*3.34);
        beam(c,pts,inks[j]);
        c.restore();
      }
    }
    if (t>=9.86 && t<14.54) {
      c.save();
      c.globalAlpha*=1-ease((t-14)/.54);
      local(c,0,-221-door*460,titleSize*(1+.054*pulse((t-10.85)*4)),0,()=>{
        wordmark(c,(t-9.86)/1.13,false);
        if(t>10.96) {
          const p=out((t-10.96)*2.3);
          local(c,-246,-108*(1-p)+14,.58*p,-.21,()=>duck(c,{headOnly:true,turn:1,blink:blink(t-11.6)}));
          if(p>.94) shape(c,'M-230 9L-210 12L-193 39L-215 35Z','#ff9122','#251933',3);
        }
        glint(c,-38,-40,24*pulse((t-11.24)*2));
        glint(c,254,36,18*pulse((t-11.54)*2));
      });
      if (t>11.1) {
        c.globalAlpha*=ease((t-11.1)*3);
        label(c,'D A I L Y   C Y B E R   P U Z Z L E S',0,-221+titleSize*53+18,18,cyan);
      }
      if(t>11.75) {
        const p=out((t-11.75)*2);
        c.globalAlpha*=p;
        local(c,0,272+35*(1-p),1,0,()=>{
          for(let i=-1;i<=1;i++) {
            const dx=(i+1-p)*131;
            const col=i?'#97adc7':inks[2];
            local(c,dx,0,1,0,()=>{
              shape(c,'M-58 -18H58V18H-58Z','#07162b',col,1);
              label(c,(preview?['PREVIOUS','PREVIEW','NEXT DAY']:['YESTERDAY','TODAY','TOMORROW'])[i+1],0,0,15,col);
              const flip=pulse((t-11.75-(i+1)*.11)/.87);
              if (flip>0 && !calm) {
                c.globalAlpha*=flip;
                for(let j=0;j<count;j++) {
                  const tile=images[(j+(i+1)*count)%images.length];
                  if(tile.naturalWidth) c.drawImage(tile,(j-(count-1)/2)*27-11,-24-24*flip,22,22);
                }
              }
            });
          }
          label(c,count+' puzzle'+(count===1?'':'s')+(preview?' in this preview.':' in today\'s mix.')+' A new mix every day.',0,53,23,'#fff',w*.91);
        });
      }
      c.restore();
    }
    c.restore();
  }
  resize(true);
  return {paint,resize};
}
