import { makeFlightPainter, signature } from './flight-art.mjs';
import { preference } from './hub-opener.mjs';
import { drawScene, getPuzzleArt } from './lab-art.mjs';

function rect(element,fallback) {
  const r=element?.getBoundingClientRect();
  if(!r?.width || !r.height || r.top>=innerHeight || r.bottom<=0) return fallback;
  return {x:r.x+r.width/2,y:r.y+r.height/2,width:r.width,height:r.height};
}
function measure(root,s) {
  const modal=root.querySelector('.daily-opener-backdrop:not([hidden]) .daily-opener-dialog');
  const fallback={x:s.w/2,y:s.h/2,width:s.w*.83,height:s.h*.7};
  const customArt=getPuzzleArt(s.slug);
  const customBoard=customArt?.boardSelector ? root.querySelector(customArt.boardSelector) : null;
  const board=customBoard || root.querySelector('.lp-board-wrap, .ct-wheel-svg, .md-ponds-stage');
  s.frame=rect(modal || board || root.querySelector('.daily-playfield'),fallback);
  s.icon=rect(modal?.querySelector('.daily-opener-icon') || root.querySelector('.daily-icon-slot'),fallback);
  const ducks=root.querySelectorAll(modal?'.daily-opener-stage':'.md-duck-token');
  s.targets=[-1,1].map((side,i)=>{
    const r=rect(ducks[i],{x:s.w*(.5+side*.21),y:s.h*.53,width:44,height:44});
    if (modal) return {...r,width:62,height:62};
    return r;
  });
}

function sound(kind,duration) {
  if(preference('sound')==='off' || typeof AudioContext==='undefined') return;
  let context;
  try {
    context=new AudioContext();
    const note=(delay,from,to,seconds,volume)=>{
      const osc=context.createOscillator();
      const gain=context.createGain();
      const at=context.currentTime+delay;
      osc.type='triangle';
      osc.frequency.setValueAtTime(from,at);
      osc.frequency.exponentialRampToValueAtTime(to,at+seconds);
      gain.gain.setValueAtTime(0,at);
      gain.gain.linearRampToValueAtTime(volume,at+.007);
      gain.gain.exponentialRampToValueAtTime(.0001,at+seconds);
      osc.connect(gain).connect(context.destination);
      osc.start(at);
      osc.stop(at+seconds);
    };
    const back=kind==='return';
    note(0,320,78,.1,.08);
    note(.055,back?620:175,back?175:620,duration*.00048,.037);
    note(duration*.00072,back?392:784,back?330:784,.105,.052);
    return ()=>context.close().catch(()=>{});
  } catch { context?.close().catch(()=>{}); }
}

function findCard(root,slug) {
  return [...root.querySelectorAll('.daily-home-card')].find(el=>el.dataset.puzzleSlug===slug);
}

// One flight owner per boot. Underlying mounts, URL changes, save completion,
// modal focus and gameplay are still controlled by the shell.
export function makeCartridgeFlights(root,review) {
  const motion=typeof window!=='undefined' ? window.matchMedia?.('(prefers-reduced-motion: reduce)') : null;
  const visited=new Set();
  let last, current;
  function cancel() {
    current?.finish();
  }
  function begin(slug,kind,duration,source,art,color) {
    cancel();
    if(review || motion?.matches || !root.isConnected || document.hidden) return;
    const layer=document.createElement('canvas');
    layer.className='flight-layer';
    layer.dataset.slug=slug;
    layer.dataset.kind=kind;
    layer.dataset.duration=String(duration);
    layer.setAttribute('aria-hidden','true');
    const abort=new AbortController();
    const s={w:innerWidth,h:innerHeight,slug,kind,source,art,color,quick:kind==='load' && duration<500};
    let frame,watchdog,stopSound,releaseClock,release;
    // Keep the real hub behind the first few lift frames. This is inside the
    // animation budget, and only needed for a first full-length launch.
    const detached=kind==='load' && !s.quick ? new Promise(resolve=>{
      release=resolve;
      setTimeout(resolve,96);
    }) : null;
    function finish(event) {
      if(event?.type==='keydown' && ['Shift','Control','Alt','Meta'].includes(event.key)) return;
      if(current?.layer!==layer) return;
      current=null;
      cancelAnimationFrame(frame);
      clearTimeout(watchdog);
      abort.abort();
      layer.remove();
      release?.();
      stopSound?.();
      releaseClock?.();
    }
    function guard(fn) {
      try { fn(); } catch (error) {
        console.warn('Cartridge effect skipped',error);
        finish();
      }
    }
    let ready=false,elapsed=0,lastTime=performance.now(),lastPaint=-Infinity;
    current={layer,finish,detached,arrive(mount) {
      if(current?.layer!==layer) return;
      guard(()=>{
        if(kind==='return') {
          const card=findCard(root,slug);
          s.frame=rect(card?.querySelector('.lab-scene'));
          if(!s.frame) return finish();
          const state=card.dataset.state;
          s.state=state==='ready'?null:state;
          if(s.state==='solved') s.color='#52ffbc';
        } else {
          measure(root,s);
          releaseClock=mount?.pauseForFlight?.();
        }
        ready=true;
      });
    }};
    guard(()=>{
      measure(root,s);
      if(kind==='return') s.departure=s.frame;
      s.lift=Boolean(detached);
      const paint=makeFlightPainter(layer,s);
      document.body.append(layer);
      const options={capture:true,signal:abort.signal};
      // Screen readers can activate a control by click without a preceding
      // pointerdown or keydown. That activation must also release the clock.
      for(const name of ['resize','pagehide','wheel','pointerdown','keydown','click']) {
        window.addEventListener(name,finish,options);
      }
      document.addEventListener('visibilitychange',finish,options);
      motion?.addEventListener?.('change',finish,options);
      watchdog=setTimeout(finish,duration+1250);
      if(kind!=='start') stopSound=sound(kind,duration);
      function fly(now) {
        guard(()=>{
          if(!root.isConnected || !layer.isConnected) return finish();
          const dt=Math.max(0,now-lastTime);
          lastTime=now;
          // Hold at the shutter for data. A synchronous cold mount can also
          // consume several hundred ms between frames. Preserve the first
          // reveal in that case, without stretching repeats or gameplay.
          const shutter=duration*.36;
          const coldMount=s.lift && elapsed<shutter && dt>duration*.25;
          elapsed=Math.min(elapsed+dt,ready && !coldMount ? duration : shutter);
          if(elapsed>=duration) return finish();
          if(now-lastPaint>=15) {
            lastPaint=now;
            paint(elapsed/duration);
          }
          frame=requestAnimationFrame(fly);
        });
      }
      fly(performance.now());
    });
    return current;
  }
  return {
    cancel,
    load(slug,packId,seen) {
      const card=findCard(root,slug);
      const art=card?.querySelector('.lab-scene');
      last={slug,packId,y:window.scrollY};
      if(!art || review || motion?.matches) return;
      const source=rect(art,{x:innerWidth/2,y:innerHeight*.42,width:Math.min(360,innerWidth*.84)});
      const color=getComputedStyle(card).getPropertyValue('--light').trim() || '#68ebff';
      const repeat=seen || visited.has(slug);
      visited.add(slug);
      return begin(slug,'load',repeat?430:signature(slug)?1090:850,source,art,color);
    },
    exchange(slug) {
      if(review || motion?.matches) return;
      const art=document.createElement('canvas');
      art.width=720;
      art.height=288;
      art.dataset.art=slug;
      try {
        drawScene(art,0);
        const source={x:innerWidth/2,y:innerHeight*.67,width:Math.min(innerWidth*.6,340)};
        return begin(slug,'load',390,source,art,'#54efef');
      } catch { cancel(); }
    },
    start(slug,pauseForFlight) {
      if(!signature(slug)) return;
      begin(slug,'start',395)?.arrive({pauseForFlight});
    },
    back(slug) {
      let effect;
      if(!review && !motion?.matches) {
        const art=document.createElement('canvas');
        art.width=720;
        art.height=288;
        art.dataset.art=slug;
        try {
          drawScene(art,0);
          effect=begin(slug,'return',555,null,art,'#58eaff');
        } catch { cancel(); }
      }
      return ()=>{
        const card=findCard(root,slug);
        if(!card || review) return cancel();
        const extra=last?.slug===slug && [...card.querySelectorAll('.daily-home-round-btn')]
          .find(btn=>btn.dataset.packId===last.packId);
        if(extra) extra.closest('details').open=true;
        const button=extra || card.querySelector('.daily-home-play-btn');
        if(last?.slug===slug) window.scrollTo(0,last.y);
        button?.focus({preventScroll:true});
        const r=button?.getBoundingClientRect();
        if(r && (r.bottom>innerHeight || r.top<0)) card.scrollIntoView({block:'center'});
        effect?.arrive();
      };
    },
  };
}
