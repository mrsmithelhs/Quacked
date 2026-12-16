import { wordmark, duck, local, shape, ease } from './signal-art.mjs';
import { drawScene, loadPuzzleArt } from './lab-art.mjs';
import { preference } from './hub-opener.mjs';
import {
  COURSE_RESOURCES_CONFIG,
  createShieldBadgeSvg,
  openCourseResourcesDialog,
} from './course-resources.mjs';

function element(tag, className, text) {
  const el=document.createElement(tag);
  el.className=className;
  if(text) el.textContent=text;
  return el;
}

function face(canvas,t) {
  const c=canvas.getContext('2d');
  if (!c) return;
  c.setTransform(1.6,0,0,1.6,480,112);
  c.clearRect(-300,-70,600,140);
  wordmark(c,1,false);
  const lift=Math.sin(t*Math.PI);
  local(c,-245,16-22*lift,.69+lift*.27,-.16+Math.sin(t*6.28)*.32,()=>{
    duck(c,{headOnly:true,turn:1-lift,blink:Math.sin(ease((t-.25)*6)*Math.PI)});
  });
  shape(c,'M-230 9L-210 12L-193 39L-215 35Z','#ff9122','#251933',3);
}

function quack(pendingAudio) {
  if(preference('sound')==='off' || typeof AudioContext==='undefined') return;
  try {
    const audio=new AudioContext();
    const osc=audio.createOscillator();
    const gain=audio.createGain();
    const now=audio.currentTime;
    osc.type='triangle';
    osc.frequency.setValueAtTime(490,now);
    osc.frequency.exponentialRampToValueAtTime(880,now+.055);
    osc.frequency.exponentialRampToValueAtTime(355,now+.19);
    gain.gain.setValueAtTime(.001,now);
    gain.gain.linearRampToValueAtTime(.085,now+.02);
    gain.gain.exponentialRampToValueAtTime(.001,now+.19);
    osc.connect(gain).connect(audio.destination);
    osc.start();
    osc.stop(now+.2);
    const entry={
      close() {
        clearTimeout(entry.timer);
        pendingAudio?.delete(entry);
        audio.close().catch(()=>{});
      },
    };
    entry.timer=setTimeout(entry.close,300);
    pendingAudio?.add(entry);
  } catch { /* Silent devices still get the character animation. */ }
}

// One short drawing loop per home. No frames are requested while resting.
export function installLab(root,motion,{transport=null}={}) {
  const header=root.querySelector('.daily-header');
  const controls=header.querySelector('.daily-controls');
  const pendingAudio=new Set();
  let active,frame;
  function stop() {
    cancelAnimationFrame(frame);
    if(active) {
      active.draw(active.canvas,0);
      delete active.canvas.dataset.moving;
      active=null;
    }
  }
  function animate(canvas,draw,duration) {
    if(motion?.matches || !canvas || active?.canvas===canvas) return;
    stop();
    active={canvas,draw};
    canvas.dataset.moving='true';
    const start=performance.now();
    let last=-Infinity;
    function step(now) {
      if(!canvas.isConnected || now-start>=duration || motion?.matches) return stop();
      if(now-last>=30) {
        draw(canvas,Math.max(0,(now-start)/duration));
        last=now;
      }
      frame=requestAnimationFrame(step);
    }
    frame=requestAnimationFrame(step);
  }
  function control(id,action) {
    const button=element('button','daily-btn');
    button.type='button';
    button.id=id;
    button.onclick=action;
    controls.append(button);
    return button;
  }
  const logo=control('lab-logo',()=>{
    animate(brand,face,740);
    quack(pendingAudio);
  });
  logo.setAttribute('aria-label','Quacked! Say hello to the duck');
  const brand=element('canvas','lab-brand');
  brand.width=960;
  brand.height=224;
  face(brand,0);
  logo.append(brand);
  header.querySelector('.daily-header-top').prepend(logo);

  const courseBtn=control('lab-course-btn',()=>{
    openCourseResourcesDialog({triggerEl:courseBtn});
  });
  courseBtn.className='daily-btn lab-course-btn';
  courseBtn.setAttribute('aria-haspopup','dialog');
  courseBtn.append(createShieldBadgeSvg('course-shield-svg'));
  const courseFull=element('span','lab-course-label-full',COURSE_RESOURCES_CONFIG.buttonLabel);
  const courseShort=element('span','lab-course-label-short',COURSE_RESOURCES_CONFIG.buttonShortLabel);
  courseBtn.append(courseFull,courseShort);

  const sound=control('lab-sound',()=>{
    preference('sound',preference('sound')==='off'?'on':'off');
    updateSound();
    quack(pendingAudio);
  });
  function updateSound() {
    const enabled=preference('sound')!=='off';
    sound.setAttribute('aria-label','Sound');
    sound.setAttribute('aria-pressed',String(enabled));
    sound.textContent=enabled?'\u266b Sound on':'Sound off';
  }
  updateSound();
  root.addEventListener('signal-sound',updateSound);

  const theme=control('lab-theme',()=>{
    preference('lab',root.dataset.lab==='night'?'day':'night');
    updateTheme();
  });
  function updateTheme() {
    const night=preference('lab')!=='day';
    root.dataset.lab=night?'night':'day';
    theme.setAttribute('aria-label','Dark console mode');
    theme.setAttribute('aria-pressed',String(night));
    theme.title=night?'Switch to light console':'Switch to dark console';
    theme.textContent=night?'\u2600':'\u263e';
  }
  updateTheme();
  const help=control('lab-guide',()=>{
    const expanded=guide.hidden;
    guide.hidden=!expanded;
    help.setAttribute('aria-expanded',String(expanded));
  });
  help.textContent='?';
  help.setAttribute('aria-label','How the Daily Mix works');
  help.setAttribute('aria-expanded','false');
  help.setAttribute('aria-controls','lab-guide-text');
  const guide=element('aside','lab-guide-text',
    'Pick any puzzle. Solve the featured round on each Daily Mix card to light its lock. More Rounds gives you extra challenges. Use the date controls to preview another mix, or choose Today to come back.');
  guide.id='lab-guide-text';
  guide.hidden=true;
  if(typeof transport?.ping==='function') {
    const diagRow=element('div','lab-guide-diag');
    const pingBtn=element('button','daily-btn lab-ping-btn','Check portal connection');
    pingBtn.type='button';
    pingBtn.id='lab-ping-btn';
    const pingStatus=element('span','lab-ping-status');
    pingStatus.id='lab-ping-status';
    pingStatus.setAttribute('role','status');
    pingStatus.setAttribute('aria-live','polite');
    pingBtn.addEventListener('click',async()=>{
      pingBtn.disabled=true;
      pingStatus.textContent='Checking connection...';
      try {
        const res=await transport.ping();
        pingStatus.textContent=`Connected (${res.latencyMs} ms${res.dateKey ? ' · '+res.dateKey : ''})`;
      } catch(err) {
        pingStatus.textContent=`Connection error: ${err?.message || 'failed'}`;
      } finally {
        pingBtn.disabled=false;
      }
    });
    diagRow.append(pingBtn,pingStatus);
    guide.append(diagRow);
  }
  header.after(guide);
  function preview(event) {
    const card=event.target.closest('.daily-home-card');
    if (!card || card.contains(event.relatedTarget)) return;
    animate(card.querySelector('.lab-scene'),drawScene,1350);
  }
  root.addEventListener('pointerover',preview);
  root.addEventListener('focusin',preview);
  return ()=>{
    stop();
    for(const entry of [...pendingAudio]) entry.close();
    root.removeEventListener('pointerover',preview);
    root.removeEventListener('focusin',preview);
    root.removeEventListener('signal-sound',updateSound);
    delete root.dataset.lab;
    guide.remove();
    for(const el of [logo,courseBtn,theme,sound,help]) el.remove();
  };
}

export function instrumentCards(home) {
  const mix=home.querySelector('#daily-home-mix');
  for(const card of home.querySelectorAll('.daily-home-card')) {
    const scene=element('canvas','lab-scene');
    const featured=mix?.contains(card);
    scene.width=featured?720:450;
    scene.height=featured?288:180;
    scene.dataset.art=card.dataset.puzzleSlug;
    const windowEl=element('div','lab-glass');
    windowEl.setAttribute('aria-hidden','true');
    windowEl.append(scene);
    card.prepend(windowEl);
    drawScene(scene,0);
    const artUrl=card.dataset.artUrl;
    if(artUrl) {
      void loadPuzzleArt(card.dataset.puzzleSlug,artUrl).then(hooks=>{
        if(hooks && scene.isConnected) drawScene(scene,0);
      });
    }
  }
  if(!mix) return;
  const sockets=element('div','lab-progress');
  sockets.setAttribute('role','group');
  sockets.setAttribute('aria-label','Featured rounds solved');
  const cards=[...mix.querySelectorAll('.daily-home-card')];
  let count=0;
  cards.forEach((card,i)=>{
    const solved=card.dataset.state==='solved';
    if(solved) count++;
    const lock=element('span','lab-lock',solved?'\u2713':String(i+1));
    lock.dataset.solved=String(solved);
    lock.title=card.querySelector('h3').textContent+' - '+card.querySelector('.daily-home-status').textContent;
    lock.setAttribute('role','img');
    lock.setAttribute('aria-label',lock.title);
    sockets.append(lock);
    card.querySelector('.lab-glass').append(element('span','lab-index','0'+(i+1)));
  });
  sockets.append(element('strong','lab-count',count+'/'+cards.length+' solved'));
  if(count===3 && cards.length===3) {
    sockets.classList.add('lab-complete');
    sockets.append(element('span','lab-ribbon','Daily set complete'));
  }
  mix.querySelector('.daily-home-section-head').append(sockets);
}
