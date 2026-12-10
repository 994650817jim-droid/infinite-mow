import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
import {chromium} from 'playwright';

const out='../output/英文UI验收';
await mkdir(out,{recursive:true});
const browser=await chromium.launch({channel:'chrome',args:['--mute-audio']});
try {
  for(const [layout,width,height] of [['mobile',390,844],['desktop',1280,720]]){
    const page=await browser.newPage({viewport:{width,height},hasTouch:layout==='mobile'});
    await page.routeWebSocket(/token=/,()=>{});
    await page.goto((process.env.BASE??'http://127.0.0.1:5493/')+'?lang=en&dev=1&thirdStage=1&borrowedArrow=1&layout='+layout);
    const key='ThirdChapterScene';
    await page.waitForFunction(k=>window.__game?.scene.isActive(k)&&window.__game.scene.keys[k]?.children.getByName('third-deploy'),key,{timeout:120000});
    await page.locator('#load-screen').waitFor({state:'hidden',timeout:90000});
    await page.addStyleTag({content:'#dev-layout-toggle,#dev-test-save{display:none}'});
    const inspect=()=>page.evaluate(k=>{
      const s=window.__game.scene.keys[k], buttons=s.children.list.filter(o=>o.visible&&o.name?.startsWith('third-hero-'));
      const overflows=buttons.filter(b=>{
        const caption=s.children.list.find(t=>t.type==='Text'&&t.visible&&t.y===b.y&&t.x===b.x);
        return !caption||caption.displayWidth>b.displayWidth-4;
      }).map(b=>b.name);
      return {visible:buttons.map(b=>b.name),overflows,hero:s.hero};
    },key);
    const initial=await inspect();
    await page.screenshot({path:out+'/'+layout+'-chapter-'+(process.env.BASELINE?'before':'after')+'.png'});
    console.log(layout,JSON.stringify(initial));
    if(!process.env.BASELINE){
      assert.deepEqual(initial.overflows,[]);
      const seen=new Set(initial.visible);
      for(let i=0;i<8;i++){
        const previousFirst=(await inspect()).visible[0];
        const rect=await page.evaluate(k=>{
          const s=window.__game.scene.keys[k],o=s.children.getByName('chapter-roster-next');
          if(!o||!o.input?.enabled)return null;
          const b=s.game.canvas.getBoundingClientRect();
          const cam=s.cameras.main;
          const x=cam.x+(o.x-cam.worldView.x)*cam.zoom, y=cam.y+(o.y-cam.worldView.y)*cam.zoom;
          return [b.left+x*b.width/s.game.canvas.width,b.top+y*b.height/s.game.canvas.height];
        },key);
        if(!rect)break;
        if(layout==='mobile')await page.touchscreen.tap(...rect);else await page.mouse.click(...rect);
        await page.waitForFunction(([k,name])=>!window.__game.scene.keys[k].children.getByName(name).visible,[key,previousFirst],{timeout:5000});
        const after=await inspect();
        assert.deepEqual(after.overflows,[]);
        assert.equal(after.hero,initial.hero);
        after.visible.forEach(id=>seen.add(id));
      }
      assert.equal(seen.size,22);
      for(const chapter of ['Guandu','Chibi','Jingnan','Shu','Hanzhong','Xiangfan','Yiling','Nanzheng','Beifa']){
        const scene=chapter+'ChapterScene';
        await page.evaluate(scene=>{
          const g=window.__game;
          g.scene.getScenes(true).at(-1).scene.start(scene);
        },scene);
        await page.waitForFunction(name=>{
          const s=window.__game.scene.keys[name];
          return window.__game.scene.isActive(name)&&!!s?.children.getByName('chapter-roster-next');
        },scene,{timeout:60000});
        const n=await page.evaluate(name=>window.__game.scene.keys[name].children.list.filter(o=>o.visible && o.type==='Rectangle' && o.name.includes('-hero-')).length,scene);
        assert.equal(n,layout==='mobile'?3:6,scene);
      }
      console.log(layout+' chapters III–XII passed');
    }
    await page.close();
  }
} finally { await browser.close(); }
