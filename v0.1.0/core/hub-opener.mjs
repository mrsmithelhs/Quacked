import { createStage } from './signal-stage.mjs';

const memory = new Map();
export function preference(key, value) {
  const name = 'daily:signal:v1:' + key;
  if (value !== undefined) memory.set(name,value);
  try {
    if (value !== undefined) localStorage.setItem(name,value);
    return localStorage.getItem(name) ?? memory.get(name);
  } catch {
    return memory.get(name);
  }
}

// A gesture opens the audio context. The score follows elapsed picture time,
// skipping missed cues rather than accumulating sound in a suspended tab.
function soundtrack() {
  let ctx;
  let last = -.01;
  const cues = [
    [0,440,.11,90],[.12,85,.76,800],[.87,210,.55,39],[.9,740,.22,130],
    [1.82,110,.64,660],[2.72,1080,.2,760],[3.14,1440,.2,980],[3.56,740,.52,140],
    [4.43,230,.18,72],[4.87,530,.09,830],[4.96,850,.16,420],
    [5.43,280,.31,60],[5.48,523,.4],[5.6,659,.32],[5.72,784,.42],
    [9.32,165,.9,990],[10.98,330,.32,90],[11.6,700,.13,1030],
    [12.23,880,.15,660],[14,740,.65,147],[16.04,523,.44],[16.04,659,.44],[16.04,784,.44],
  ];
  for (let i=0;i<32;i++) {
    const note=[220,330,440,494,262,392,523,659][i%8];
    cues.push([5.86+i*.25,note,.18,note,.035]);
    if(i%2===0) cues.push([5.86+i*.25,148,.21,53,.08]);
  }
  function tone(freq,duration,end=freq,volume=.085) {
    if (!ctx || ctx.state!=='running') return;
    const oscillator=ctx.createOscillator();
    const gain=ctx.createGain();
    const at=ctx.currentTime;
    oscillator.type='triangle';
    oscillator.frequency.setValueAtTime(freq,at);
    oscillator.frequency.exponentialRampToValueAtTime(end,at+duration);
    gain.gain.setValueAtTime(0,at);
    gain.gain.linearRampToValueAtTime(volume,at+.009);
    gain.gain.exponentialRampToValueAtTime(.0001,at+duration);
    oscillator.connect(gain).connect(ctx.destination);
    oscillator.start(at);
    oscillator.stop(at+duration+.01);
  }
  function mute() {
    ctx?.close().catch(()=>{});
    ctx=null;
  }
  return {
    mute,
    enable() {
      try {
        ctx=new AudioContext();
        ctx.resume().catch(()=>{});
      } catch { mute(); }
    },
    play(t,stops,calm) {
      if (ctx) {
        if (calm) {
          if (last<0) tone(523,.6);
        } else {
          for (const [at,...args] of cues) if (last<at && at<=t && t-at<.12) tone(...args);
          stops.forEach((at,i)=>{
            if(last<at && at<=t && t-at<.12) {
              tone(190,.19,60,.15);
              tone([523,659,784][i],.42);
            }
            const dock=15.38+i*.32;
            if(last<dock && dock<=t) tone([784,988,1046][i],.24);
          });
        }
      }
      last=t;
    },
  };
}

export function installHubOpener(root,review,motion) {
  if (typeof HTMLDialogElement==='undefined' || !root.querySelector('#daily-home-mix')) return;
  const replay=document.createElement('button');
  replay.type='button';
  replay.className='daily-btn';
  replay.id='daily-replay-intro';
  replay.textContent='\u25b6 Replay Intro';
  root.querySelector('.daily-controls').prepend(replay);
  let close;
  function open(manual) {
    const cards=[...root.querySelectorAll('.daily-home-card--mix')];
    if (!cards.length || close) return;
    const modal=document.createElement('dialog');
    modal.className='signal';
    modal.setAttribute('aria-modal','true');
    modal.setAttribute('role','dialog');
    modal.setAttribute('aria-label','Quacked. Daily Cyber Puzzles. Break the Signal.');
    const canvas=document.createElement('canvas');
    canvas.setAttribute('aria-hidden','true');
    modal.append(canvas);
    function button(name,text,action) {
      const el=document.createElement('button');
      el.type='button';
      el.className='signal-'+name;
      el.textContent=text;
      el.onclick=action;
      modal.append(el);
      return el;
    }
    let frame, watchdog, stage, start, last=-1, next=0, slow=0, high=true;
    let calm=Boolean(motion?.matches);
    let audible=preference('sound')!=='off';
    const audio=soundtrack();
    const stops=[7.36,8.11,8.86];
    const landing=[];
    const effects=[];
    const icons=cards.map(card=>card.querySelector('.daily-home-card-icon'));
    const oldInert=root.inert;
    const abort=new AbortController();
    const play=button('play','',()=>{
      start=performance.now();
      play.hidden=direct.hidden=true;
      skip.focus();
      if (audible) audio.enable();
      watchdog=setTimeout(()=>finish(true),calm?4500:18000);
      last=-1;
      cancelAnimationFrame(frame);
      render(performance.now());
    });
    play.setAttribute('aria-label','Play Intro');
    const pill=document.createElement('span');
    pill.className='signal-play-pill';
    pill.textContent='PLAY INTRO';
    play.append(pill);
    const sound=button('sound','',()=>{
      audible=!audible;
      preference('sound',audible?'on':'off');
      root.dispatchEvent(new Event('signal-sound'));
      if (start!==undefined && audible) audio.enable();
      else audio.mute();
      updateSound();
    });
    function updateSound() {
      sound.setAttribute('aria-label','Sound');
      sound.textContent=audible?'\u266b Sound On':'Sound Off';
      sound.setAttribute('aria-pressed',String(audible));
    }
    updateSound();
    const skip=button('skip','Skip',()=>finish(true));
    const direct=button('direct','Go straight to puzzles',()=>finish(true));
    const targets=cards.map((_,i)=>{
      const el=button('reel','',()=>{
        if (start===undefined || calm) return;
        stops[i]=Math.min(stops[i],(performance.now()-start)/1000+.08);
      });
      el.hidden=true;
      el.setAttribute('aria-label','Stop reel '+(i+1));
      return el;
    });
    const caption=document.createElement('span');
    caption.className='signal-caption';
    caption.setAttribute('role','status');
    const summary=document.createElement('span');
    summary.className='signal-summary';
    summary.id='signal-mix-summary';
    summary.textContent='Daily mix: '+cards.map(card=>card.querySelector('h3').textContent).join(', ')+'. Unlock all three puzzles or press Skip.';
    modal.setAttribute('aria-describedby','signal-mix-summary');
    modal.append(caption,summary);
    function finish(seen,teardown=false) {
      if (!close) return;
      close=null;
      abort.abort();
      cancelAnimationFrame(frame);
      clearTimeout(watchdog);
      audio.mute();
      effects.forEach(group=>group.forEach(effect=>effect.cancel()));
      icons.forEach(icon=>icon.classList.remove('signal-in-flight'));
      root.inert=oldInert;
      modal.close();
      modal.remove();
      if (seen) preference('seen','yes');
      if (!teardown) {
        const playRound=root.querySelector('#daily-home-mix .daily-home-play-btn:enabled');
        (manual?replay:playRound??replay).focus();
      }
    }
    close=()=>finish(false,true);
    function render(now) {
      try {
        const idle=start===undefined;
        const t=idle?-1:Math.max(0,(now-start)/1000);
        if (t>=(calm?4:16.5)) return finish(true);
        frame=requestAnimationFrame(render);
        const dt=now-last;
        if(last>=0 && now<next-1) return;
        const interval=idle?100:1000/(high?60:30);
        next=(last<0 || now-next>interval ? now : next)+interval;
        if(!idle && high && last>=0) {
          slow=Math.max(0,slow+(dt>26?1:-.25));
          if(slow>=7) {
            high=false;
            stage.resize(false);
          }
        }
        last=now;
        stage.paint(t,stops,calm,calm?0:now/1000);
        if (idle) {
          if(calm) cancelAnimationFrame(frame);
          return;
        }
        audio.play(t,stops,calm);
        if ((calm || t>9.28) && !caption.textContent) {
          caption.textContent='Daily mix. '+cards.map(card=>card.querySelector('h3').textContent).join(', ')+'. A new mix every day.';
        }
        if(!calm && t>=14) cards.forEach((card,i)=>{
          const airborne=t<15.38+i*.32;
          icons[i].classList.toggle('signal-in-flight',airborne && landing[i].visible);
          if (airborne || effects[i] || !landing[i].visible) return;
          effects[i]=[card.animate([
            {transform:'translateY(3px)',boxShadow:'0 0 0 3px #16cee9'},
            {transform:'translateY(-2px)',offset:.35},
            {transform:'none',boxShadow:'0 0 0 0 transparent'},
          ],{duration:440,easing:'ease-out'}),card.querySelector('.daily-home-play-btn').animate([
            {filter:'brightness(1.6)'},{filter:'brightness(1)'},
          ],{duration:420})];
        });
      } catch (error) {
        console.warn('Intro stopped',error);
        finish(false);
      }
    }
    function refresh() {
      cancelAnimationFrame(frame);
      last=-1;
      try { stage.resize(high); render(performance.now()); }
      catch { finish(false); }
    }
    try {
      document.body.append(modal);
      modal.showModal();
      root.inert=true;
      play.focus();
      modal.oncancel=event=>{event.preventDefault();finish(true);};
      modal.onkeydown=event=>{
        if(event.key==='Escape') {
          event.preventDefault();
          finish(true);
        } else if(event.key==='Tab') {
          const buttons=[...modal.querySelectorAll('button:not([hidden])')];
          const from=buttons.indexOf(document.activeElement);
          event.preventDefault();
          buttons[(from+(event.shiftKey?-1:1)+buttons.length)%buttons.length].focus();
        }
      };
      const catalog=[...cards,...root.querySelectorAll('.daily-home-card--lab')];
      stage=createStage(canvas,cards,catalog,targets,landing);
      window.addEventListener('resize',refresh,{signal:abort.signal});
      motion?.addEventListener?.('change',event=>{
        if(start!==undefined) finish(true);
        else {calm=event.matches;refresh();}
      },{signal:abort.signal});
      render(performance.now());
    } catch(error) {
      console.warn('Intro unavailable',error);
      finish(false);
    }
  }
  replay.onclick=()=>open(true);
  if(!review && (new URLSearchParams(location.search).get('hub-opener')==='1' || !preference('seen'))) open(false);
  return ()=>{close?.();replay.remove();};
}
