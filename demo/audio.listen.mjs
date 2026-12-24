// Records the real built game, sound engine and all, in lock-step with the test bot. Needs dist/ and test/bot.js. Writes /tmp/r/<out>.wav and .json.
// node demo/audio.listen.mjs seed seconds [second to mount a pony, -1 for the pitch, -2 for the session after the end, -3 to row, -4 to play the bodhrán, -5 to ride the race and then hear the trial's whistles, -6 to walk in and out of the pub, -7 the same after the ending, -8 to stand, run to the top of a hill, stand, and have the weather close in, -9 to be taken by the Púca] [out] [effects volume 0..1] [seconds to listen to the title first, or for the bodhrán the share of strokes to leave out]
import { createRequire } from 'module'; import fs from 'fs';
const {chromium}=createRequire(import.meta.url)('playwright');const H=new URL('..',import.meta.url).pathname;
const [seed,secs,rideAt='0',out='live',fx='1',wait='0']=process.argv.slice(2);
const b=await chromium.launch({args:['--allow-file-access-from-files']});const p=await b.newPage({viewport:{width:320,height:180}});
p.on('pageerror',e=>console.log('ERR',e.message.slice(0,300)));p.on('console',m=>console.log('>',m.text().slice(0,200)));
if(+rideAt===-2||+rideAt===-7)await p.addInitScript(s=>localStorage.setItem('skerrylight:save:'+s,JSON.stringify({v:1,lit:5,pages:[],braziers:[],seconds:900,finished:true})),seed);
await p.goto(`file://${H}dist/index.html?still&quality=low#${seed}`);await p.waitForFunction(()=>window.__sk&&__sk.audio.ready(),null,{timeout:100000});
await p.evaluate(fs.readFileSync(H+'test/bot.js','utf8'));
const r=await p.evaluate(async([secs,rideAt,fx,wait])=>{
 const k=__sk;k.stop();const {state:s,game,life,ui,input}=k;let ac;
 window.AudioContext=class{constructor(){ac=new OfflineAudioContext(2,secs*44100,44100);return ac}};
 const heard=[];const ev=k.ctx.events,e0=ev.emit.bind(ev);
 ev.emit=(n,x)=>{if(n==='wildlife:call'&&/dolphin|shark|seal/.test(x.kind)||!/boat:stroke|player:step|pony:step|music:beat|wildlife|dog:|ui:|player:(jump|land|splash)|weather/.test(n))heard.push([+(ac?.currentTime??0).toFixed(2),n,x?.speed??x?.power??x?.name??x?.index??x?.kind??'']);return e0(n,x)};
 const slack=rideAt===-4?wait:0;if(slack)wait=0;const go=()=>document.querySelector(rideAt===-5?'[data-a=race]':rideAt===-4?'[data-a=bodhran]':rideAt===-3?'[data-a=sea]':rideAt===-2||rideAt===-7?'[data-a=continue]':rideAt===-6||rideAt===-8||rideAt===-9?'[data-a=fresh]':rideAt<0?'[data-a=pitch]':'[data-a=fresh]').click();if(wait)await k.audio.start();else go();await new Promise(r=>setTimeout(r,200));
 k.audio.setVolume(1,1,fx);const fr=[];const log=()=>console.log('t',Math.round(ac.currentTime),s.lit,game.finished);let phase=0,until=0,last=null;const dt=1/20;
 const frame=()=>{const t=ac.currentTime;const q=s.player;if(wait&&t>=wait&&!k.gone){k.gone=true;go()}if(t%60<dt)log();
  if(rideAt>0&&phase===0&&t>rideAt&&!s.cinematic&&!ui.reading&&q.grounded&&!q.riding){const y=life.ponies.near(q.position,1e4);if(y){const o=y.position??y.object?.position??y.root?.position;if(!o)throw Error('pony keys '+Object.keys(y));q.position.set(o.x+1.5,k.world.heightAt(o.x+1.5,o.z),o.z);phase=1;until=t+3}}
  else if(phase===1&&q.riding){phase=2;until=t+35}
  else if(phase===2&&(t>until&&q.riding)){input.press('use');phase=3}
  // Finished: stand in the pub's yard for the session.
  if(game.finished&&rideAt>-4){const y=k.world.sites.cottage;if(phase!==9&&!s.cinematic&&!ui.reading){phase=9;until=t+12;input.script=null}if(phase===9&&until&&t>until&&y){until=0;const h=(y.yaw??0);q.position.set(y.position.x+Math.sin(h)*7,0,y.position.z+Math.cos(h)*7);q.position.y=k.world.heightAt(q.position.x,q.position.z)}if(ui.reading&&t%1<dt)input.press('confirm')}else
  if(phase===1&&!q.riding){if(t>until-2)input.press('use')}else if(rideAt===-3){
   const sc=input.script??={x:0,y:0,run:false,jumpHeld:false,shield:false};const b=q.boat;sc.y=0;sc.x=0;
   if(b&&!ui.reading){
    k.home??={x:b.position.x,z:b.position.z};const pots=game.pots.items,near=pots.filter(o=>!o.lifted).sort((m,n)=>m.position.distanceTo(b.position)-n.position.distanceTo(b.position))[0];
    const back=t>secs-105||(k.done&&t>secs*0.6);const to=back?k.home:!k.done&&near?near.position:{x:b.position.x*3,z:b.position.z*3};
    let yaw=Math.atan2(to.x-b.position.x,to.z-b.position.z);
    const deep=a=>[5,12,22].every(d=>k.world.heightAt(b.position.x+Math.sin(a)*d,b.position.z+Math.cos(a)*d)<s.tide-1);
    if(!back||Math.hypot(to.x-b.position.x,to.z-b.position.z)>25)for(const o of[0,.35,-.35,.7,-.7,1.1,-1.1,1.5,-1.5,2,-2])if(deep(yaw+o)){yaw+=o;break}
    k.rig.yaw=yaw;sc.y=1;sc.run=t>40&&t<70;
    const say=ui.promptNow??'';if(/pot/.test(say)&&t%1<dt){input.press('use');k.done=true}if(back&&/ashore/.test(say)&&t%1<dt)input.press('use');
    if(t%10<dt)console.log('boat',Math.round(t),b.position.x|0,b.position.z|0,b.speed.toFixed(1),say)}
  }else if(rideAt===-6||rideAt===-7){
   // To the step, in, about the room, out again, twice.
   const d=game.pastimes.find(x=>x.id==='pub').sport;input.script??={x:0,y:0,run:false,jumpHeld:false,shield:false};const c=t%60;
   if(rideAt===-6&&t>4&&!k.set){k.set=true;s.lit=3;for(const l of Object.values(s.lights).slice(0,3))l.lit=1}
   if(t>8&&!s.inside&&!d.active&&c<14){q.position.copy(d.step.position);q.position.x+=Math.sin(d.step.yaw)*1.2;q.position.z+=Math.cos(d.step.yaw)*1.2}
   if(Math.abs(c-14)<dt/2)d.use();
   input.script.y=c>17&&c<20?1:0;input.script.x=c>20&&c<22?1:0;
   if(Math.abs(c-46)<dt/2&&s.inside){k.outs=(k.outs??0)+1;d.go('out')}
   if(t%5<dt)console.log('pub',t.toFixed(0),'inside',!!s.inside,'lit',s.lit,'cin',s.cinematic,q.position.x.toFixed(0),q.position.y.toFixed(0),q.position.z.toFixed(0),'band',d.deps.finished())
  }else if(rideAt===-8){
   const sc=input.script??={x:0,y:0,run:false,jumpHeld:false,shield:false},W=k.world,H=(x,z)=>W.heightAt(x,z);
   if(t>2&&!k.set){k.set=true;s.lit=3;for(const l of Object.values(s.lights).slice(0,3))l.lit=1;
    // The highest place there is, and somewhere a long way below it.
    let top=null;for(let x=-400;x<=400;x+=8)for(let z=-400;z<=400;z+=8){const h=H(x,z);if(!top||h>top.h)top={x,z,h}}
    let from=null;for(let a=0;a<6.3;a+=.2)for(let r=60;r<220;r+=6){const x=top.x+Math.sin(a)*r,z=top.z+Math.cos(a)*r,h=H(x,z);if(h>4&&top.h-h>28&&(!from||r<from.r))from={x,z,h,r}}
    k.top=top;console.log('hill',JSON.stringify(top),JSON.stringify(from));q.position.set(from.x,from.h,from.z)}
   s.dayTime=.5;const c=k.audio.internals()?.music;const to=k.top;
   if(to&&!ui.reading){const d=Math.hypot(to.x-q.position.x,to.z-q.position.z);k.rig.yaw=Math.atan2(to.x-q.position.x,to.z-q.position.z);
    // The last of it may be a cliff: carry her.
    if(t>45&&!k.up){const v=Math.min(d,7*dt),n=1/Math.max(d,.01);q.position.x+=(to.x-q.position.x)*n*v;q.position.z+=(to.z-q.position.z)*n*v;q.position.y=H(q.position.x,q.position.z);q.velocity.set(7,0,0);if(d<2)k.up=t}}
   if(ui.reading&&t%1<dt)input.press('confirm');
   if(t%4<dt&&c)console.log('hill',t|0,'y',q.position.y.toFixed(0),'size',c.company.size.toFixed(2),'swell',c.company.swell.toFixed(2),'dark',c.company.brooding.toFixed(2),'storm',s.storm.toFixed(2),'mood',c.mood,c.place,c.take?.piece.session,c.take?.piece.melody?.join('/')??'')
  }else if(rideAt===-9){
   // Leaves the steering to him, so she misses most of the lights.
   const d=game.pastimes.find(x=>x.id==='puca')?.sport;if(!d)throw Error('no puca '+game.pastimes.map(x=>x.id));
   s.storm=0;if(ui.reading&&t%1<dt)input.press('confirm');
   if(t>12&&!k.set){k.set=true;s.dayTime=.8;d.begin()}
   input.script??={x:0,y:1,run:true,jumpHeld:false,shield:false};if(k.set)input.script.x=Math.sin(t*1.3)*.3;
   if(t%4<dt)console.log('puca',t|0,'active',d.active,d.phase,Math.hypot(q.velocity.x,q.velocity.z).toFixed(1),k.audio.internals()?.music.take?.piece.titles?.[0]?.name)
  }else if(rideAt===-5){
   const d=game.pastimes.find(x=>x.id==='race').sport,ps=k.ctx.camera;input.script??={x:0,y:1,run:true,jumpHeld:false,shield:false};
if(d.active&&d.phase==='race'){const c=d.course.at(d.s+14,0,q.position.clone()),a=Math.atan2(c.x-q.position.x,c.z-q.position.z)-d.yaw;input.script.x=-Math.sin(a);input.script.run=!d.blown}
   if(t%5<dt)console.log('race',t|0,d.phase,d.s?.toFixed(0),d.course?.length?.toFixed(0),Math.hypot(q.velocity.x,q.velocity.z).toFixed(1));
   if(d.phase==='home'&&!k.crossed)k.crossed=t;
   // Afterwards, each of the trial's whistles.
   if(k.crossed)['come by','away','walk up','lie down','home'].forEach((command,i)=>{if(Math.abs(t-k.crossed-9-2*i)<dt/2)ev.emit('trial:whistle',{command,position:q.position})})
  }else if(rideAt===-4){
   // Strikes whatever the tune wants next, each on the nearest frame, and leaves some out.
   const d=game.pastimes.find(x=>x.id==='bodhran').sport,ear=d.ear,units=ear&&d.desk.clock();
   if(units!=null)for(const w of ear.wanted)if(!w.done&&!w.seen&&w.at<units*ear.set.second+dt/2){w.seen=true;if(Math.random()>=slack)dispatchEvent(new KeyboardEvent('keydown',{code:w.tap.stick===1?'KeyF':'KeyJ',bubbles:true}))}
   if(t%4<dt&&ear)console.log('drum',t.toFixed(1),d.kind,'units',units?.toFixed(1),'level',ear.level,'drive',ear.drive.toFixed(2),'score',ear.score.toFixed(2),'late',ear.late.toFixed(3),'players',d.desk.players,'run',ear.run);
   if(d.phase==='rest'&&d.since<dt*1.5)console.log('word',document.querySelector('.b-word').textContent)
  }else if(rideAt<0){const u=t%5.5;input.script??={x:0,y:0,run:false,jumpHeld:false,shield:false};input.script.x=Math.sin(t*3)*.12;input.script.useHeld=u>2.2&&u<3.0;if(Math.abs(t%30-.5)<.026)dispatchEvent(new KeyboardEvent('keydown',{code:'Digit'+(Math.floor(t/30)%4+1),bubbles:true}));if(Math.abs(t-120.5)<.026)dispatchEvent(new KeyboardEvent('keydown',{code:'KeyQ',bubbles:true}))}else __bot(dt);
  k.step(dt);
  const m=[s.lit,q.riding?1:0,+Math.hypot(q.velocity.x,q.velocity.z).toFixed(1),s.cinematic?1:0,q.mode,+s.storm.toFixed(2),+s.dayTime.toFixed(2)];fr.push([+t.toFixed(2),...m])};
 for(let t=dt;t<secs-dt;t+=dt)void ac.suspend(t).then(()=>{try{frame()}catch(e){console.log('frame '+e.message);}void ac.resume()});
 const buf=await ac.startRendering();const l=buf.getChannelData(0),R=buf.getChannelData(1);const pcm=new Int16Array(l.length*2);for(let i=0;i<l.length;i++){pcm[2*i]=Math.max(-1,Math.min(1,l[i]))*32767;pcm[2*i+1]=Math.max(-1,Math.min(1,R[i]))*32767}
 window.__pcm=new Uint8Array(pcm.buffer);return{heard,fr:fr.filter((_,i)=>i%20===0),n:window.__pcm.length}},[+secs,+rideAt,+fx,+wait]);
const parts=[];for(let i=0;i<r.n;i+=6e6)parts.push(Buffer.from(await p.evaluate(i=>{const u=__pcm.subarray(i,i+6e6);let t='';for(let j=0;j<u.length;j+=32768)t+=String.fromCharCode(...u.subarray(j,j+32768));return btoa(t)},i),'base64'));
const pcm=Buffer.concat(parts),h=Buffer.alloc(44);h.write('RIFF',0);h.writeUInt32LE(36+pcm.length,4);h.write('WAVEfmt ',8);h.writeUInt32LE(16,16);h.writeUInt16LE(1,20);h.writeUInt16LE(2,22);h.writeUInt32LE(44100,24);h.writeUInt32LE(176400,28);h.writeUInt16LE(4,32);h.writeUInt16LE(16,34);h.write('data',36);h.writeUInt32LE(pcm.length,40);
fs.writeFileSync(`/tmp/r/${out}.wav`,Buffer.concat([h,pcm]));fs.writeFileSync(`/tmp/r/${out}.json`,JSON.stringify({heard:r.heard,fr:r.fr}));
console.log(r.heard.map(e=>e.join(' ')).join('\n'));console.log('riding seconds',r.fr.filter(f=>f[2]).length,'last',JSON.stringify(r.fr.at(-1)));await b.close();
