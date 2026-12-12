import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { chromium } from 'playwright';

const base=process.env.BASE ?? 'http://127.0.0.1:5493/';
const out=resolve('../output/英文全检');
await mkdir(out,{recursive:true});
const browser=await chromium.launch({channel:'chrome'});
try {
  for (const [width,height] of [[1280,720],[390,844]]) for (const lang of ['en','zh']) {
    const page=await browser.newPage({viewport:{width,height},hasTouch:width===390});
    const errors=[];
    page.on('pageerror', e=>errors.push(e.message));
    await page.routeWebSocket(/token=/,()=>{});
    const url=new URL(base);
    url.searchParams.set('lang',lang);
    if(width===390)url.searchParams.set('layout','portrait');
    const boot='**/src/startup.ts*';
    let release;
    const hold=new Promise(r=>{release=r;});
    await page.route(boot,async route=>{await hold;await route.continue();});
    await page.goto(url.href,{waitUntil:'commit'});
    try {
      await page.locator('#boot-hint').waitFor();
      assert.equal(await page.locator('#boot-hint').innerText(),lang==='en'?'Entering the Three Kingdoms…':'正在进入乱世…');
    } finally {release();}
    await page.waitForFunction(()=>window.__game?.scene.keys.MenuScene?.children?.getByName('start-campaign'),null,{timeout:120000});
    await page.locator('#load-screen').waitFor({state:'hidden',timeout:120000});
    async function press(name) {
      const xy=await page.evaluate(name=>{
        const s=window.__game.scene.keys.MenuScene, canvas=s.game.canvas, r=canvas.getBoundingClientRect();
        const obj=s.children.getByName(name) ?? s.children.getByName('save-slots-panel')?.getByName(name) ?? s.children.getByName('lord-notice')?.getByName(name);
        if(!obj?.input?.enabled)return null;
        const b=obj.getBounds(),c=s.cameras.main;
        return [r.left+(b.centerX-c.scrollX)*c.zoom*r.width/canvas.width,r.top+(b.centerY-c.scrollY)*c.zoom*r.height/canvas.height];
      },name);
      if(!xy)return false;
      if(width===390)await page.touchscreen.tap(...xy);else await page.mouse.click(...xy);
      return true;
    }
    await press('lord-keep');
    await page.waitForTimeout(850); // Let the opening fade complete before capturing the actual artwork.
    const nav=await page.evaluate(()=>{
      const s=window.__game.scene.keys.MenuScene;
      const items=s.children.list.filter(o=>o.input?.enabled && s.children.getByName(o.name+'-label') && o.y===s.children.getByName('home-saves').y);
      return {trials:s.children.list.some(o=>/^home-warband/.test(o.name)),boxes:items.map(o=>({name:o.name,x:o.x,left:o.getBounds().left,right:o.getBounds().right})).sort((a,b)=>a.x-b.x)};
    });
    assert.equal(nav.trials,false);
    assert.deepEqual(nav.boxes.slice(0,4).map(b=>b.name),['home-saves','home-codex','home-review','home-settings']);
    for(let i=1;i<nav.boxes.length;i++){
      assert.ok(nav.boxes[i].left>=nav.boxes[i-1].right,'navigation hit areas overlap');
      if(i>1)assert.ok(Math.abs(nav.boxes[i].x-2*nav.boxes[i-1].x+nav.boxes[i-2].x)<1,'uneven item spacing');
    }
    if(lang==='en')await page.screenshot({path:join(out,'home-'+width+'.png')});
    await page.evaluate(()=>localStorage.setItem('im_slot_1',JSON.stringify({
      im_last_hero:'zhuge',im_slot_touched:String(Date.UTC(2026,11,9,8)),
      im_world_v1:JSON.stringify({yellowStages:1,ownedCities:['luoyang'],provisions:123})
    })));
    assert.ok(await press('home-saves'));
    await page.waitForFunction(()=>!!window.__game.scene.keys.MenuScene.children.getByName('save-slots-panel'));
    if(lang==='en'){
      const painted=await page.evaluate(()=>{
        const root=window.__game.scene.keys.MenuScene.children.getByName('save-slots-panel'),strings=[];
        for(const o of root.list.filter(o=>o.type==='Text')){
          const fill=o.context.fillText;
          o.context.fillText=function(s,...a){strings.push(s);return fill.call(this,s,...a);};
          try{o.updateText();}finally{o.context.fillText=fill;}
        }
        return strings.join(' ');
      });
      assert.ok(painted.includes('Save 1') && painted.includes('Save 3'),painted);
      assert.ok(painted.includes('Zhuge Liang') && painted.includes('Ch. 1') && painted.includes('1/3') && painted.includes('Coins: 123'),painted);
      assert.doesNotMatch(painted,/\p{Script=Han}/u);
      await page.screenshot({path:join(out,'saves-'+width+'.png')});
    }
    assert.ok(await press('save-slots-close'));
    await page.waitForFunction(()=>!window.__game.scene.keys.MenuScene.children.getByName('save-slots-panel'));
    assert.deepEqual(errors,[]);
    console.log('PASS',lang,width+'x'+height,nav.boxes.map(b=>b.name).join(', '));
    await page.close();
  }
}finally { await browser.close(); }


