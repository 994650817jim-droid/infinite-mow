// Run against the production build with node tools/test-opening-v5.mjs
import { chromium } from 'playwright';
import { preview } from 'vite';
import assert from 'node:assert/strict';
const server = await preview({preview:{host:'127.0.0.1',port:4391}});
const root = server.resolvedUrls.local[0];
const browser = await chromium.launch({channel:'chrome',args:['--mute-audio','--disable-webgl']});
const wide = {width:844,height:390}, tall = {width:390,height:844};
const seen = 'im_opening_seen';
try {
 const errors = [];
 for(const mode of ['landscape','portrait','desktop','error','off']){
  const desktop = mode==='desktop', portrait = mode==='portrait';
  const p=await browser.newPage({viewport:desktop?{width:1280,height:720}:portrait?tall:wide,isMobile:!desktop,hasTouch:!desktop});
  p.on('pageerror',e=>{errors.push(e.message);console.error(e.message)});
  const files=[];
  p.on('request',r=>{if(/opening\/|opening_theme/.test(r.url())) files.push(r.url().split('/').pop())});
  const snap=name=>p.screenshot({path:'.build-tmp/open-'+name+'.jpg',quality:87});
  const film=p.locator('#opening-cg video');
  const start=async()=>{
    await p.waitForSelector('#game canvas',{timeout:60000});
    await p.locator('#load-screen').waitFor({state:'hidden',timeout:60000});
    await p.waitForTimeout(1200);
  };
  try {
   await p.goto(root+'?lang=zh&opening=0',{waitUntil:'commit'});
   await p.evaluate(m=>{localStorage.setItem('im_opening_seen','1');localStorage.setItem('im_opening',m==='off'?'off':'first');localStorage.setItem('im_music',m==='portrait'?'0':'1')},mode);
   if(mode==='error') await p.route('**/ink-v5-wide.mp4',r=>r.abort());
   const url=root+'?lang=zh&opening=auto&gate=1&layout='+(portrait?'portrait':desktop?'desktop':'landscape');
   await p.goto(url);
   await start();
   assert.equal(files.length,0);
   if(mode==='off'){await snap('off');continue}
   if(desktop)await p.keyboard.press('Enter');else await p.touchscreen.tap(190,180);
   if(mode==='error'){
    await p.waitForTimeout(1700);
    assert(files.length>0);assert.equal(await film.count(),0);
    assert.equal(await p.evaluate(k=>localStorage.getItem(k),seen),'1');
    await snap('error');continue
   }
   await p.waitForFunction(()=>document.querySelector('#opening-cg video')?.currentTime>.3,null,{timeout:13000});
   const state=await film.evaluate(v=>[v.videoWidth,v.videoHeight,v.duration,v.muted,v.volume]);
   console.log(mode,state,files);
   assert.deepEqual(state.slice(0,4),[portrait?720:1280,portrait?1280:720,45,portrait]);
   assert(files.every(f=>f===(portrait?'ink-v5-tall.mp4':'ink-v5-wide.mp4')));
   if(mode==='landscape'){
    await p.setViewportSize(tall);
    await p.waitForFunction(()=>document.querySelector('video').paused,null,{timeout:4000});
    await p.setViewportSize(wide);
    await p.waitForFunction(()=>!document.querySelector('video').paused,null,{timeout:4000});
    for(const s of [20,32,43]){
     await p.waitForFunction(t=>document.querySelector('video')?.currentTime>=t,s,{timeout:30000});
     await snap(mode+s);
    }
    await film.waitFor({state:'detached',timeout:6500});
    await p.waitForTimeout(1300);
    await snap('menu');
    await p.reload();await start();
    assert.equal(await film.count(),0);
    await snap('second');
   } else {
    await film.evaluate(v=>v.currentTime=19.8);
    await p.waitForTimeout(330);
    await snap(mode);
    if(desktop)await p.keyboard.press('Space');else await p.locator('#opening-skip').tap();
    await film.waitFor({state:'detached',timeout:4000});
   }
   assert.equal(await p.evaluate(k=>localStorage.getItem(k),seen),'ink-v5');
  }catch(e){await snap('failed-'+mode);throw e}
  finally {console.log('Checked',mode,files);await p.close()}
 }
 assert.deepEqual(errors,[]);
} finally {await browser.close();await server.close()}
