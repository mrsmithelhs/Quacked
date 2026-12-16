// All scenes share a 360 by 144 stage. They illustrate the premise of each
// puzzle independently of its current pack, saved state or solution.
import { disc, local, gradient, shape, label, duck, tau, ease } from './signal-art.mjs';

const ice = '#7cfbff';
const gold = '#ffcf41';
const pink = '#ff638f';
const ink = '#071629';
const mint = '#52ffc0';
const white = '#f6ffff';
const wave = x => Math.sin(Math.PI * x);

export function box(c,x,y,w,h,r,fill,stroke,width=1) {
  c.beginPath();
  c.roundRect(x,y,w,h,r);
  c.fillStyle=fill;
  c.fill();
  if (stroke) {
    c.strokeStyle=stroke;
    c.lineWidth=width;
    c.stroke();
  }
}
export function ray(c,x,y,a,b,color,width=1) {
  c.strokeStyle=color;
  c.lineWidth=width;
  c.beginPath();
  c.moveTo(x,y);
  c.lineTo(a,b);
  c.stroke();
}
export function glow(c,x,y,r,color) {
  const g=c.createRadialGradient(x,y,0,x,y,r);
  g.addColorStop(0,color+'ab');
  g.addColorStop(1,color+'00');
  disc(c,x,y,r,g);
}
export function star(c,x,y,r,color=white) {
  local(c,x,y,r,0,()=>shape(c,'M0 -1 L.18 -.2 1 0 .18 .2 0 1 -.18 .2 -1 0 -.18 -.2Z',color));
}
function dots(c,t) {
  for (let i=1;i<=47;i++) {
    const x=i*79%360, y=i*47%113;
    if (i%8===0) star(c,x,y,3+Math.sin(t*tau+i)*2);
    else disc(c,x,y,i%3*.4+.38,'#cdffffa8');
  }
}
export function beam(c,x,y,a,b,col) {
  for(const [w,alpha] of [[16,'18'],[9,'54'],[4,'ff']]) ray(c,x,y,a,b,col+alpha,w);
  ray(c,x,y,a,b,white,1.6);
}
function sky(c,top,bottom) {
  c.fillStyle=gradient(c,0,144,top,bottom);
  c.fillRect(0,0,360,144);
}
function city(c,t) {
  sky(c,'#11133e','#8651cf');
  glow(c,196,96,123,'#ff7da1');
  dots(c,t);
  disc(c,196,91,55,gradient(c,36,140,'#ffe79e','#ff707e','#eb529e'));
  for(let i=0;i<8;i++) {
    const y=72+i*7;
    const half=Math.sqrt(55**2-(y-91)**2);
    ray(c,196-half,y,196+half,y,'#a14a98',1+i*.45);
  }
  for(let i=0;i<27;i++) {
    const x=i*14, y=64+i*41%49;
    box(c,x,y,16,90,1,'#393672');
    ray(c,x+9,y,x+9,y-i%6*3,'#393672',2);
    for(let j=0;j<4;j++) ray(c,x+3,y+6+j*8,x+7,y+6+j*8,'#ffc79988',2);
  }
}
function towers(c,t) {
  city(c,t);
  for (const [i,floors] of [2,4,1,3].entries()) {
    const x=65+i*60;
    const y=126-floors*23-wave(t)*Math.sin(t*tau-i)*11;
    const col=[ice,pink,gold,mint][i];
    local(c,x,y,1,0,()=>{
      shape(c,'M-2 4L10 -4H43L33 4Z',white,col,2);
      shape(c,'M33 5L44 -3V120L33 128Z','#101c3d',col);
      box(c,0,5,33,130,0,'#112958',col);
      for(let k=0;k<floors;k++) {
        for(let j=0;j<3;j++) box(c,5+9*j,11+22*k,6,12,1,j===1&&k%2?'#2f4985':col);
      }
      glow(c,16,2,24,col);
    });
  }
  box(c,0,128,360,17,0,'#071732');
  ray(c,0,128,360,128,ice,2);
  label(c,'<',119,72,23,white);
  label(c,'>',180,95,23,white);
  label(c,'<',240,95,23,white);
}
export function pond(c,t,sceneryOnly=false) {
  sky(c,'#12438b','#8dfff2');
  dots(c,t);
  disc(c,180,63,41,'#fff4b3');
  for(const side of [-1,1]) {
    local(c,180,0,1,0,()=>{
      c.scale(side,1);
      shape(c,'M0 74Q34 40 64 52Q88 20 128 40Q157 2 180 6V86H0Z','#2789a0');
      shape(c,'M4 80Q32 63 59 71Q92 42 129 62Q145 34 182 38V85H0Z','#18587a');
    });
  }
  box(c,0,77,360,80,0,gradient(c,76,144,'#28decc','#067498','#0b3667'));
  for(let i=0;i<31;i++) {
    const x=i*59%360+wave(t)*7, y=79+i*37%60;
    ray(c,x,y,x+6+i%5*4,y,'#9afff093',1.5);
  }
  for (const side of [-1,1]) {
    const x=180+side*(63-wave(t)*12);
    local(c,x,104,1,0,()=>{
      c.scale(1,.18);
      disc(c,0,0,53,'#01234e77','#a2fff5',4);
    });
    if (!sceneryOnly) local(c,x,82+wave(t*2+side*.22)*3,.71,0,()=>{
      c.scale(-side,1);
      const cue=side===1?.18:0;
      duck(c,{teal:side===1,turn:.85,flap:wave(ease((t-cue)*1.45))*1.5,
        tilt:.13*wave(t*2),blink:wave(ease((t-.42-cue)*8))});
    });
    local(c,180+side*155,121,1,0,()=>{
      shape(c,'M-36 1Q-24 -18 15 -11Q37 -5 30 4L13 2L26 9Q-27 18 -36 1','#3dce82','#034357',2);
      shape(c,'M0 -4Q-24 -7 -20 -23L-8 -18L0 -32L8 -18L20 -23Q24 -7 0 -4','#ff8aa6','#862d68',2);
    });
  }
  ray(c,180,10,180,133,'#e1ffffaa',1);
  for(const y of [24,70,117]) star(c,180,y,7+wave(t)*4);
}

function laser(c,t) {
  sky(c,'#190f40','#053062');
  for(let j=0;j<2;j++) for(let i=0;i<12;i++) {
    const y=j?125:0;
    box(c,i*31,y,29,18,3,'#182657','#33447a');
    ray(c,i*31+9,y+9,i*31+20,y+9,i%3?'#395993':pink,2);
  }
  for(let x=0;x<360;x+=30) ray(c,x,18,x,125,'#314676');
  for(let y=32;y<125;y+=27) ray(c,0,y,360,y,'#314676');
  glow(c,303,45,44,mint);
  for(let i=0;i<3;i++) disc(c,303,45,24-i*6,null,i%2?mint:ice,2);
  const points=[[20,100],[125,100],[125,43],[303,43]];
  const charge=1-wave(t)*.7;
  for(let j=0;j<3;j++) {
    const [x,y]=points[j], [a,b]=points[j+1];
    beam(c,x,y,a,b,j===2?ice:pink);
    const u=ease(t*3-j);
    star(c,x+(a-x)*u,y+(b-y)*u,wave(u)*17);
  }
  for (const [x,y] of points.slice(1,3)) {
    local(c,x,y,1,-.785+.18*wave(t*2),()=>{
      box(c,-25,-6,50,12,3,gradient(c,-6,6,white,ice,'#2b6cda'),white);
      ray(c,-16,4,-10,-4,white,3);
    });
  }
  local(c,55,44+wave(t*2)*6,1,0,()=>{
    glow(c,0,17,19,ice);
    box(c,-23,-11,46,25,11,gradient(c,-11,14,white,'#718ec5'),ink,2);
    box(c,-15,-6,32,14,7,ink);
    for(const x of [-5,7]) disc(c,x,1,3,ice);
    for(const x of [-23,23]) box(c,x-7,-4,11,13,3,gold,ink,2);
  });
  star(c,303,43,14*charge);
}
export function brass(c,x,y,r,t,dir) {
  local(c,x,y,r/74,dir*(.14+ease(t)*tau/4),()=>{
    for(let i=0;i<28;i++) {
      c.rotate(tau/28);
      box(c,-5,-76,10,14,2,'#d67a24','#592d29');
    }
    disc(c,0,0,69,gradient(c,-70,70,'#fff2a0','#b05c20','#ffc950'),'#693c33',3);
    disc(c,0,0,63,'#382332','#ffda79',2);
    for(let j=0;j<16;j++) {
      label(c,'QUACKED-PUZZLES-'[j],0,-52,12,'#ffedb5');
      ray(c,8,-45,10,-61,'#a87546');
      c.rotate(tau/16);
    }
    disc(c,0,0,42,'#8f4824',gold,2);
    disc(c,0,0,36,'#103746','#ffd780',2);
    for(let i=0;i<8;i++) {
      shape(c,'M0 -32L7 -9L0 0L-7 -9Z',i%2?'#e99430':'#ffe481');
      c.rotate(tau/8);
    }
    disc(c,0,0,10,ice,ink,3);
  });
}
function cipher(c,t) {
  sky(c,'#341736','#884228');
  for(let i=0;i<13;i++) ray(c,0,12*i,360,12*i,'#f1803f40');
  brass(c,21,118,51,t,-1);
  brass(c,325,16,50,t,1);
  brass(c,117,61,82,t,1);
  brass(c,246,105,73,t,-1);
  local(c,181,65,1,0,()=>{
    box(c,-22,-25,44,50,7,gradient(c,-24,24,'#fff69f','#b36215','#fcd55a'),ink,3);
    box(c,-16,-18,32,36,4,ink,'#8a4219');
    label(c,'QK7DQ'[Math.round(t*4)],0,-1,27,ice);
    glow(c,0,0,40,ice);
    star(c,20,-21,8+wave(t)*7);
  });
}
function privacy(c,t) {
  sky(c,'#301561','#1078b1');
  dots(c,t);
  for(let i=0;i<5;i++) {
    const x=42+i*69;
    local(c,x,72+Math.sin(i*2+t*tau)*9,.88,(i-2)*.09,()=>{
      box(c,-32,-43,64,86,6,gradient(c,-43,42,'#e5ffff','#94bcfc'),ink,2);
      disc(c,0,-14,18,'#4352a1');
      disc(c,0,-19,7,white);
      shape(c,'M-12 -5Q0 -23 12 -5Q0 4 -12 -5',white);
      for (let y=15;y<=31;y+=8) ray(c,-19,y,y===31?3:19,y,'#4f61a6',4);
    });
  }
  local(c,180+wave(t*2)*68,68,1,-.24,()=>{
    ray(c,22,26,57,67,ink,18);
    ray(c,22,26,57,67,'#ff9a40',10);
    disc(c,0,0,46,'#11214c',ink,4);
    for(let i=-2;i<=2;i++) for(let j=-2;j<=2;j++) {
      if(i*i+j*j>5) continue;
      box(c,i*14-7,j*14-7,14,14,1,[ice,'#2878b0','#2cc7cb','#1062aa'][(i*i+j+5)%4]);
    }
    disc(c,0,0,43,null,ice,5);
    shape(c,'M-28 -15Q-21 -33 0 -34',null,white,4);
    star(c,28,-29,10);
  });
}
function fair(c,t) {
  city(c,t);
  for(let i=0;i<3;i++) {
    const x=88+i*92, color=[ice,gold,pink][i];
    const lift=wave(t)*ease(t*4-i*.65);
    box(c,x-41,54,82,80,4,ink,color,2);
    box(c,x-32,64,64,71,0,gradient(c,65,135,'#193356','#3a7e9b'));
    for(let j=0;j<3;j++) ray(c,x-27+j*18,69,x-27+j*18,130,'#ffffff30');
    for(let j=0;j<5;j++) {
      const dx=(j-2)*16;
      shapeAwning(c,x+dx,55,j%2?white:color);
    }
    disc(c,x,43,17,ink,color,2);
    label(c,String(i+1),x,42,18,white);
    local(c,x-32,106,1,-1.12*lift,()=>{
      box(c,0,-4,65,8,2,white);
      for(let j=0;j<4;j++) box(c,j*16,-4,8,8,0,'#e54164');
    });
    box(c,x-38,98,14,42,3,'#253656',white);
    disc(c,x-31,106,4,lift>.4?mint:color);
  }
  for(let i=0;i<19;i++) disc(c,i*20,7+wave(i/18)*14,3,i%2?pink:gold);
}
function shapeAwning(c,x,y,color) {
  local(c,x,y,1,0,()=>shape(c,'M-8 0H8V12Q0 22 -8 12Z',color,ink));
}

function network(c,t,breach) {
  sky(c,'#04152e',breach?'#592058':'#086671');
  dots(c,t);
  const nodes=[[52,69],[125,30],[232,40],[313,85],[206,110],[117,105]];
  for(const [i,[x,y]] of nodes.entries()) {
    const [a,b]=nodes[(i+1)%nodes.length];
    const col=breach && i<2?pink:mint;
    beam(c,x,y,a,b,col);
    disc(c,x+(a-x)*t,y+(b-y)*t,5,white);
  }
  for(const [i,[x,y]] of nodes.entries()) {
    const col=breach && i<2?pink:ice;
    if (!breach) {
      const fabric=[pink,gold,ice][i%3];
      local(c,x,y,1,0,()=>{
        box(c,-19,-10,38,32,2,ink,fabric,2);
        box(c,-13,-3,26,17,2,'#255475');
        glow(c,0,4,18,gold);
        box(c,-22,13,44,6,2,fabric,ink);
        for(let j=-2;j<=2;j++) {
          local(c,j*9,-20,.56,0,()=>shapeAwning(c,0,0,j%2?white:fabric));
        }
        ray(c,0,-20,0,-30,white,1.5);
        shape(c,'M0 -32L13 -28L0 -24Z',fabric);
      });
      continue;
    }
    disc(c,x,y,25,ink,col,2);
    for(let j=-1;j<=1;j++) {
      box(c,x-14,y+10*j-4,28,8,2,'#244465',col);
      disc(c,x-8,y+j*10,2,col);
    }
  }
  if(breach) {
    local(c,180,68,1+wave(t)*.12,0,()=>{
      shape(c,'M0 -32L27 -21Q28 15 0 32Q-28 15 -27 -21Z','#046152',mint,3);
      shape(c,'M-13 -3L-3 9L15 -10',null,white,5);
    });
  } else local(c,180,69,1+wave(t)*.16,0,()=>{
    glow(c,0,0,28,gold);
    shape(c,'M3 -22L-15 4H-2L-7 22L16 -5H3Z',gold,ink,2);
  });
}
function radar(c,t) {
  sky(c,'#092434','#04524e');
  for(let i=0;i<16;i++) ray(c,i*24,0,i*24,144,'#62ffc22b');
  for(let i=0;i<7;i++) ray(c,0,i*24,360,i*24,'#62ffc22b');
  for(let i=1;i<6;i++) disc(c,180,75,24*i,null,'#64faba88');
  local(c,180,75,1,t*tau-.5,()=>{
    for(let i=0;i<16;i++) {
      c.rotate(-.052);
      ray(c,0,0,118,0,i?'#63ffab2b':mint,i?6:3);
    }
  });
  for(const [x,y] of [[79,47],[174,112],[215,58],[273,81],[123,92]]) {
    glow(c,x,y,20,mint);
    disc(c,x,y,5,mint);
    disc(c,x,y,11+wave(t)*5,null,mint);
  }
  label(c,'?',125,47,32,gold);
}
function bell(c,t) {
  sky(c,'#181741','#4457a1');
  for(let i=0;i<14;i++) box(c,i*28,88-i*37%67,24,130,4,'#161739');
  for(const s of [-1,1]) for(let i=0;i<4;i++) {
    c.beginPath();
    c.arc(180,82,64+i*25+t*20,(s<0?Math.PI:0)-.43,(s<0?Math.PI:0)+.43);
    c.strokeStyle=i%2?ice:'#8498ff';
    c.lineWidth=4;
    c.stroke();
  }
  local(c,180,25,1,.23*wave(6*t)*wave(t)+.1,()=>{
    disc(c,0,0,12,ink,gold,5);
    disc(c,0,84,18,'#ff9c24',ink,3);
    shape(c,'M-52 83Q-33 65 -34 39A34 34 0 0 1 34 39Q33 65 52 83L52 91H-52Z',
      gradient(c,6,94,'#fff892','#ffbb28','#bc5011','#ffdc43'),ink,3);
    shape(c,'M-14 21Q-24 26 -24 50M-40 81H42',null,'#ffffbc',6);
    star(c,24,28,11);
  });
}
function robot(c,t) {
  sky(c,'#141437','#74438d');
  dots(c,t);
  for(let j=0;j<2;j++) {
    local(c,j?293:67,74,1,j?.35:-.35,()=>{
      box(c,-38,-23,76,46,6,'#223255',j?pink:ice,2);
      label(c,'* * *',0,4,22,white);
      ray(c,-32,-15,32,-15,j?pink:ice,3);
    });
  }
  local(c,180,77+wave(t*2)*6,1,wave(t*2)*.11,()=>{
    ray(c,0,-32,0,-56,white,3);
    disc(c,0,-58,7,pink);
    box(c,-63,-15,126,34,9,gold,ink,3);
    box(c,-51,-39,102,84,24,gradient(c,-40,45,white,'#94caff','#6576ce'),ink,4);
    box(c,-43,-26,86,51,19,ink,'#326893',3);
    for(const x of [-18,18]) box(c,x-6,-13,12,23,6,ice);
    ray(c,-11,34,11,34,ink,4);
    beam(c,-76,-25+wave(t)*47,76,-25+wave(t)*47,ice);
  });
}
function poster(c,t) {
  sky(c,'#191736','#853065');
  dots(c,t);
  for(const side of [-1,1]) {
    const color=side===1?pink:ice;
    local(c,180+side*(43-wave(t)*31),72,1,side*.14,()=>{
      c.globalCompositeOperation='lighter';
      box(c,-53,-56,106,112,4,color+'45',color,2);
      disc(c,0,-9,29,null,color,9);
      shape(c,'M-39 40L0 -26L39 40Z',null,color,6);
      star(c,26,-36,9);
    });
  }
}
function pods(c,t) {
  sky(c,'#352239','#c65932');
  const pipe='M-10 108H82Q115 108 115 74Q115 35 148 35H215Q245 35 245 74Q245 108 278 108H380';
  for(const [w,col] of [[50,ink],[44,'#b4faff'],[38,'#24547a'],[27,'#0d203d']]) shape(c,pipe,null,col,w);
  for(const x of [46,88,272,314]) box(c,x,79,12,58,4,gold,ink,2);
  // Travel through the bend, disappear off the right edge, then return left.
  const u=ease(t);
  const x=180+(u>.5?u-1:u)*456;
  const bend=ease((Math.abs(x-180)-30)/68);
  local(c,x,35+73*bend,1,Math.sign(x-180)*wave(bend)*1.18,()=>{
    box(c,-36,-19,72,38,16,gradient(c,-18,19,'#ffffbd',gold,'#b14c0e'),ink,2);
    box(c,-16,-12,32,24,2,white,ink);
    shape(c,'M-16 -11L0 2L16 -11',null,ink,2);
  });
  for(const x of [159,192]) local(c,x,100+8*wave(t*3),1,0,()=>shape(c,'M-12 -6L0 6L12 -6',null,ice,6));
}
function switches(c,t) {
  sky(c,'#172041','#17486c');
  for(let i=0;i<5;i++) {
    const x=76+52*i;
    box(c,x-21,17,42,110,7,ink,'#5a96b4',2);
    const on=i%2===0;
    const col=on?mint:pink;
    const y=(on?51:95)+(on?1:-1)*wave(t)*37;
    box(c,x-6,30,12,84,4,'#31527a');
    box(c,x-16,y-16,32,32,5,gradient(c,y-14,y+15,white,col,'#274c7a'),ink,2);
    ray(c,x-10,y,x+10,y,ink,3);
    disc(c,x,26,3,col);
  }
}
function trays(c,t) {
  sky(c,'#230e37','#643169');
  for(let i=0;i<4;i++) {
    const y=15+i*37;
    const offset=wave(t)*Math.cos(Math.PI*i)*34;
    box(c,23,y,314,16,5,ink,'#854d94',2);
    local(c,180+offset,y+8,1,0,()=>{
      for(let j=-3;j<=3;j++) {
        if (Math.abs(j)===2) continue;
        const hazard=(i+j)%3===0;
        box(c,j*34-16,-12,32,24,4,hazard?'#a92f58':'#3d5079',hazard?pink:'#a7d7fe',1.5);
        if(hazard) label(c,'!',j*34,0,16,white);
        else ray(c,j*34-6,0,j*34+6,0,'#88aadd',3);
      }
    });
  }
  for(const x of [112,248]) {
    beam(c,x,0,x,144,pink);
    star(c,x,144*t,13);
  }
  local(c,180,70-wave(t)*6,1,0,()=>{
    shape(c,'M0 -34L30 -23V-1Q28 20 0 36Q-28 20 -30 -1V-23Z','#1d3d59',ink,8);
    shape(c,'M0 -34L30 -23V-1Q28 20 0 36Q-28 20 -30 -1V-23Z','#227aaa',ice,3);
    shape(c,'M0 -29L25 -19V-1Q24 16 0 30Z','#105477');
    shape(c,'M-12 -6H12M0 -18V7',null,white,6);
    star(c,26,-20,9);
  });
}
const scenes = {
  'mirror-ducks':pond, 'laser-push':laser, 'cipher-trays':cipher,
  'gate-heights':towers, 'blur-the-survey':privacy, 'priority-rule-gate':fair,
  'backup-loop':network, 'breach-quarantine':(c,t)=>network(c,t,true),
  'bouncer-bot':robot, 'who-rang-the-gym-bell':bell, 'spoofed-radar':radar,
  'double-exposure-poster':poster, 'pneumatic-pod-post':pods,
  'slidewall':trays, 'backstage-switchboard':switches,
};

export const LAB_KIT = Object.freeze({
  disc, local, gradient, shape, label, duck, tau, ease,
  box, ray, glow, star, beam, pond, brass,
});

const puzzleArtRegistry = new Map();
const puzzleArtLoads = new Map();

export function isSafeLocalArtUrl(url) {
  if (typeof url !== 'string' || !url || /[\x00-\x20\x7f]/.test(url)) return false;
  if (url.startsWith('//') || url.includes('\\')) return false;
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(url)) return false;
  const segments = url.split('/');
  if (/^\.\.\/puzzles\/[a-z0-9-]+(?:\/[a-zA-Z0-9._-]+)+$/.test(url)) {
    if (segments.slice(1).some((seg) => seg === '.' || seg === '..')) return false;
  } else {
    if (segments.some((seg) => seg === '..')) return false;
    if (!(url.startsWith('/') || url.startsWith('./') || /^[a-zA-Z0-9_-]/.test(url))) return false;
  }
  try {
    const probeOrigin = 'https://daily.local';
    const resolved = new URL(url, `${probeOrigin}/core/lab-art.mjs`);
    if (resolved.origin !== probeOrigin) return false;
  } catch {
    return false;
  }
  return true;
}

export function registerPuzzleArt(slug, hooks) {
  if (typeof slug !== 'string' || !slug.trim() || !hooks || typeof hooks !== 'object') {
    return null;
  }
  const clean = slug.trim();
  const normalized = Object.freeze({ ...hooks });
  puzzleArtRegistry.set(clean, normalized);
  return normalized;
}

export function getPuzzleArt(slug) {
  if (typeof slug !== 'string' || !slug) return null;
  return puzzleArtRegistry.get(slug) ?? null;
}

export async function loadPuzzleArt(slug, artUrl) {
  if (typeof slug !== 'string' || !slug.trim()) return null;
  const clean = slug.trim();
  const existing = puzzleArtRegistry.get(clean);
  if (existing) return existing;
  if (!isSafeLocalArtUrl(artUrl)) return null;
  if (!puzzleArtLoads.has(clean)) {
    const loadPromise = import(artUrl)
      .then((mod) => {
        if (puzzleArtRegistry.has(clean)) return puzzleArtRegistry.get(clean);
        const candidate = mod?.puzzleArt ?? mod?.default ?? mod;
        if (candidate && typeof candidate === 'object') {
          return registerPuzzleArt(clean, candidate);
        }
        return null;
      })
      .catch(() => puzzleArtRegistry.get(clean) ?? null);
    puzzleArtLoads.set(clean, loadPromise);
  }
  return puzzleArtLoads.get(clean);
}

export function drawScene(canvas,t) {
  const c=canvas.getContext('2d');
  if (!c) return;
  c.setTransform(canvas.width/360,0,0,canvas.height/144,0,0);
  c.lineJoin='round';
  c.lineCap='round';
  const key=canvas.dataset.art;
  const custom=getPuzzleArt(key);
  if (typeof custom?.cartridgeScene==='function') {
    custom.cartridgeScene(c,t,LAB_KIT);
  } else {
    (Object.hasOwn(scenes,key)?scenes[key]:network)(c,t);
  }
  // Common glass reflection, edge rails and tiny register marks.
  shape(c,'M0 0H360V6L0 35Z','#eaffff0e');
  for(const x of [0,360]) {
    local(c,x,0,1,0,()=>{
      if(x) c.scale(-1,1);
      shape(c,'M0 0H32L10 22V122L32 144H0Z','#041124bd');
      shape(c,'M21 8L7 22V45M7 99V122L21 136',null,'#adfaff99',1.5);
    });
  }
}
