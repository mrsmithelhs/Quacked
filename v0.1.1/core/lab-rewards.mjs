import {preference} from './hub-opener.mjs';
import {getPuzzleArt} from './lab-art.mjs';
import {seal,victory,charge,finalePainter} from './victory-art.mjs';

function center(el) {
  if(!el) return null;
  const {left,top,width,height}=el.getBoundingClientRect();
  return {x:left+width/2,y:top+height/2,width,height};
}

function chime(kind,slug,count) {
  if(preference('sound')==='off' || typeof AudioContext==='undefined') return;
  let ctx;
  try {
    ctx=new AudioContext();
    const note=(t,hz,len,end=hz,type='triangle',gain=.044)=>{
      const osc=ctx.createOscillator(), vol=ctx.createGain();
      const at=ctx.currentTime+t;
      osc.type=type;
      osc.frequency.setValueAtTime(hz,at);
      osc.frequency.exponentialRampToValueAtTime(end,at+len);
      vol.gain.setValueAtTime(0,at);
      vol.gain.linearRampToValueAtTime(gain,at+.009);
      vol.gain.exponentialRampToValueAtTime(.0001,at+len);
      osc.connect(vol).connect(ctx.destination);
      osc.start(at);
      osc.stop(at+len);
    };
    const quack=t=>{
      note(t,685,.15,273,'sawtooth',.019);
      note(t,970,.12,546,'triangle',.031);
    };
    if(kind==='verify') {
      const customArt=getPuzzleArt(slug);
      if(typeof customArt?.victorySound==='function') {
        customArt.victorySound(note,quack);
      } else {
        if(slug==='mirror-ducks') { quack(.13);quack(.32); }
        if(slug==='laser-push') note(0,160, .42,1500);
        if(slug==='cipher-trays') for(let j=0;j<6;j++) note(j*.055,720,.055,148);
      }
      [523,659,784,1046].forEach((hz,i)=>note(.52+i*.094,hz,.46));
      note(1.05,220,.18,60);
    } else {
      [523,659,784].slice(0,count).forEach((hz,i)=>note(.3+i*.08,hz,.36));
      if(count===3) {
        note(.57,94,.81,740);
        [261,392,523,659,784,1046,1568].forEach((hz,i)=>note(1.46+i*.066,hz,1.04));
        quack(2.27);
      }
    }
    return ()=>ctx.close().catch(()=>{});
  } catch { ctx?.close().catch(()=>{}); }
}

// One disposable visual layer. No input, navigation or save depends on it.
function play(anchor,kind,duration,paint,{slug,count,delay=0,onEnd}={}) {
  if(!anchor.isConnected || document.hidden || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const layer=document.createElement('canvas');
  layer.className='reward-layer';
  layer.dataset.reward=kind;
  layer.setAttribute('aria-hidden','true');
  const w=innerWidth,h=innerHeight;
  const scale=Math.min(devicePixelRatio,Math.sqrt(1050000/(w*h)));
  layer.width=Math.round(w*scale);
  layer.height=Math.round(h*scale);
  const c=layer.getContext('2d');
  if(!c) return;
  c.setTransform(scale,0,0,scale,0,0);
  c.lineCap=c.lineJoin='round';
  const abort=new AbortController();
  let raf,stopAudio,start;
  function stop(event) {
    if(abort.signal.aborted) return;
    if(event?.type==='keydown' && ['Shift','Control','Alt','Meta'].includes(event.key)) return;
    abort.abort();
    cancelAnimationFrame(raf);
    stopAudio?.();
    layer.remove();
    onEnd?.(event);
  }
  const options={capture:true,signal:abort.signal};
  for(const event of ['resize','pointerdown','wheel','keydown','click','pagehide']) window.addEventListener(event,stop,options);
  document.addEventListener('visibilitychange',stop,options);
  matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change',stop,options);
  const since=performance.now()+delay;
  function rewardFrame(now) {
    if(!anchor.isConnected) return stop();
    if(now>=since) {
      if(start===undefined) {
        document.body.append(layer);
        start=now;
        stopAudio=chime(kind,slug,count);
      }
      const t=(now-start)/duration;
      if(t>=1) return stop();
      try {
        c.clearRect(0,0,w,h);
        c.save();
        paint(c,t);
        c.restore();
      } catch(error) {
        console.warn('Skipping celebration',error);
        return stop();
      }
    }
    raf=requestAnimationFrame(rewardFrame);
  }
  raf=requestAnimationFrame(rewardFrame);
  return stop;
}

function paths(board) {
  return [...board.querySelectorAll('.lp-beam-core')].map(line=>{
    const matrix=line.getScreenCTM();
    if(!matrix) return [];
    return Array.from(line.points,p=>{
      const pt=p.matrixTransform(matrix);
      return [pt.x,pt.y];
    });
  });
}

export function decorateReport(dom,puzzle,result,{hintsUsed}={}) {
  const {postSolve:report}=dom;
  const safeHints=Math.max(0,Math.floor(Number.isFinite(hintsUsed)?hintsUsed:(Number.isFinite(result?.hintsUsed)?result.hintsUsed:0)));
  const assisted=Boolean(result.solved && safeHints>0);
  const tier=!result.solved?'attempt'
    :!assisted && Number.isFinite(result.score) && Number.isFinite(result.par) && result.score<=result.par
      ? (result.score<result.par?'gold':'silver')
      : 'verified';
  report.dataset.tier=tier;
  let strip=report.querySelector('.mission-strip');
  if(!strip) {
    strip=document.createElement('div');
    strip.className='mission-strip';
    const title=document.createElement('strong');
    title.textContent=puzzle.title;
    const badge=document.createElement('canvas');
    badge.className='mission-seal';
    badge.width=badge.height=160;
    badge.setAttribute('aria-hidden','true');
    strip.append(title,document.createElement('span'),badge);
    report.prepend(strip);
  }
  strip.children[1].textContent=assisted
    ? 'Verified \u00b7 Assisted'
    : {gold:'Gold / Under par',silver:'Silver / On par',verified:'Verified',attempt:'Try again'}[tier];
  const c=strip.lastChild.getContext('2d');
  if(!c) return;
  c.clearRect(0,0,160,160);
  c.save();
  c.translate(80,71);
  c.lineJoin='round';
  seal(c,tier);
  c.restore();
}

export function celebrate(dom,slug,scroll) {
  const board=dom.playfield,report=dom.postSolve;
  const badge=report.querySelector('.mission-seal');
  const sy=scrollY;
  const customArt=getPuzzleArt(slug);
  const customBoard=customArt?.boardSelector ? board.querySelector(customArt.boardSelector) : null;
  const boardEl=customBoard || board.querySelector('.lp-board-wrap,.md-ponds-stage,.ct-wheel-svg') || board;
  const measuredExtra=typeof customArt?.measureVictory==='function'
    ? (customArt.measureVictory(board,{center}) ?? {})
    : {};
  const s={
    slug,
    customArt,
    ...measuredExtra,
    tier:report.dataset.tier,
    board:center(boardEl),
    ducks:[...board.querySelectorAll('.md-duck-token')].map(center),
    wheel:center(board.querySelector('.ct-wheel-svg')),
    drone:center(board.querySelector('.lp-drone-token')),
    receivers:[...board.querySelectorAll('.lp-cell--receiver[data-lit="true"]')].map(center),
    paths:paths(board),
  };
  let scrolled=false;
  const stop=play(report,'verify',1420,(c,t)=>{
    if(s.ducks.length) board.classList.toggle('duck-hop',t<.62);
    if(!scrolled && t>.55) { scrolled=true;scroll(); }
    const end=center(badge), dy=sy-scrollY;
    c.translate(0,dy);
    end.y-=dy;
    victory(c,s,t,end);
  },{slug,onEnd:event=>{
    board.classList.remove('duck-hop');
    report.classList.remove('printing');
    if(!scrolled && event && event.type!=='pagehide') scroll();
  }});
  if(stop) report.classList.add('printing');
  return stop;
}

// Consume only new student solves since the last Home visit. The freshly
// rendered featured buttons are authoritative even after several Next Dailies.
export function lightSockets(root,pending,delay) {
  const cards=[...root.querySelectorAll('#daily-home-mix .daily-home-card')];
  const locks=[...root.querySelectorAll('.lab-lock')];
  const starts=[];
  let count=0;
  cards.forEach((card,index)=>{
    if(card.dataset.state!=='solved') return;
    count++;
    const pack=card.querySelector('.daily-home-play-btn')?.dataset.packId;
    if(pending.has(card.dataset.puzzleSlug+':'+pack)) {
      const pos=center(card.querySelector('.lab-scene'));
      starts.push({...pos,index});
    }
  });
  pending.clear();
  if(!starts.length || locks.length!==3) return;
  const ends=locks.map(center);
  const last=count===3;
  const socket=center(root.querySelector('.lab-progress'));
  const w=innerWidth,h=innerHeight;
  const offscreen=ends[0].y<20 || ends[0].y>h-20;
  const dock=offscreen ? {x:w/2,y:43} : socket;
  const visible=offscreen ? ends.map((_,i)=>({x:dock.x+44*(i-1),y:dock.y})) : ends;
  const proxy=offscreen ? locks.map(el=>el.dataset.solved==='true') : null;
  let render;
  return play(locks[0],last?'finale':'charge',last?3420:760,(c,t)=>{
    const ms=t*(last?3420:760);
    if(ms<760) charge(c,starts,visible,ms/760,proxy);
    if(last && ms>=440) {
      render??=finalePainter(w,h,visible,dock);
      render(c,(ms-440)/2980);
    }
  },{count,delay});
}

export function cue(el,action) {
  if(!el?.animate || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const amber='rgba(255,166,31,.83)';
  const flash=action==='reject'||action==='hint'?amber:'#29e5ce';
  const frames={
    copy:[{transform:'translateY(-5px)',boxShadow:'0 7px #38bdf8'},{transform:'none'}],
    undo:[{boxShadow:'inset -48px 0 #2cece487'},{boxShadow:'inset 0 0 transparent'}],
    reset:[{boxShadow:'inset 0 0 0 4px #ffca38'},{boxShadow:'inset 0 0 0 0 transparent'}],
    save:[{boxShadow:'inset 0 -3px #1be3aa'},{boxShadow:'inset 0 -3px transparent'}],
  };
  el.animate(frames[action] || [{boxShadow:'inset 0 0 0 3px '+flash},{boxShadow:'inset 0 0 0 0 transparent'}],
    {duration:action==='hint'?640:320,easing:'ease-out'});
}
