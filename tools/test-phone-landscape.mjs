// Run against a local Vite dev server. Only an isolated browser context uses this save.
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
const browser=await chromium.launch({channel:'chrome',args:['--mute-audio']});
try {
  const page=await browser.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  const url=new URL(process.env.BASE || 'http://127.0.0.1:5173/');
  url.search='?layout=mobile&lang=zh&dev=1&autostart=1&stage=1&story=off&tutorial=1';
  await page.goto(url.href,{waitUntil:'commit'});
  const gate=page.locator('#turn-phone');
  await gate.waitFor({state:'visible',timeout:180000});
  await page.setViewportSize({width:844,height:390});
  await gate.waitFor({state:'hidden'});
  await page.waitForFunction(()=>{
    const s=window.__game?.scene?.keys.GameScene;
    return s?.joystick?.enabled && s.elapsed>0 && s.tutorial?.active;
  },null,{timeout:180000});
  await page.locator('#load-screen').waitFor({state:'hidden',timeout:90000});
  const snapshot=()=>page.evaluate(()=>{
    const g=window.__game,s=g.scene.keys.GameScene,j=s.joystick;
    return {time:s.elapsed,visible:j.base.visible,x:s.player.x,active:j.active,paused:g.isPaused,
      vector:j.vector.x,mode:s.mode,lesson:s.tutorial?.overlay?.line,canvas:[g.canvas.width,g.canvas.height]};
  });
  const start=await snapshot();
  console.log(start);
  assert.deepEqual(start.canvas,[960,540]);
  assert.ok(start.visible);
  assert.match(start.lesson,/摇杆/);
  const cd=await page.context().newCDPSession(page);
  for(const [width,height] of [[844,390],[667,375],[915,412]]){
    await page.setViewportSize({width,height});
    await page.waitForTimeout(350);
    const b=await page.locator('canvas').boundingBox();
    assert.ok(b.width<=width+1&&b.height<=height+1&&Math.abs(b.width/b.height-16/9)<.02);
    const pt=(x,y)=>({x:b.x+x*b.width/960,y:b.y+y*b.height/540});
    const touch=(type,...touchPoints)=>cd.send('Input.dispatchTouchEvent',{type,touchPoints});
    const before=await snapshot();
    await touch('touchStart',pt(112,438));
    await touch('touchMove',pt(184,438));
    await page.waitForTimeout(450);
    const moved=await snapshot();
    assert.ok(moved.active && moved.vector>.9 && moved.x>before.x,JSON.stringify(moved));
    await touch('touchEnd');
    await page.waitForTimeout(100);
    assert.equal((await snapshot()).active,false);
    console.log('PASS joystick',width,height);
  }
  await page.setViewportSize({width:390,height:844});
  await gate.waitFor({state:'visible'});
  const frozen=await snapshot();
  assert.ok(frozen.paused);
  await page.waitForTimeout(500);
  assert.equal((await snapshot()).time,frozen.time);
  await page.setViewportSize({width:844,height:390});
  await gate.waitFor({state:'hidden'});
  await page.waitForFunction(t=>window.__game.scene.keys.GameScene.elapsed>t,frozen.time);
  assert.deepEqual(errors,[]);
  console.log('PASS landscape rotation, same battle and tutorial');
} finally {await browser.close()}
