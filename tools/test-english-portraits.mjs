import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
import {chromium} from 'playwright';

const out='../output/英文武将卡';
await mkdir(out,{recursive:true});
const browser=await chromium.launch({channel:'chrome',args:['--mute-audio']});
try {
  for(const [layout,width,height] of [['desktop',1280,720],['mobile',390,844]]) {
    const page=await browser.newPage({viewport:{width,height},deviceScaleFactor:2});
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.goto((process.env.BASE??'http://127.0.0.1:5493/')+'?lang=en&layout='+layout);
    await page.waitForFunction(()=>window.__game?.scene.keys.MenuScene?.homeCard?.artKey?.startsWith('ink-hero'),null,{timeout:90000});
    await page.locator('#load-screen').waitFor({state:'hidden'});
    await page.evaluate(()=>window.__game.scene.keys.MenuScene.ensureHomeArt(true));
    await page.waitForFunction(()=>!window.__game.scene.keys.MenuScene.load.isLoading());
    const result=await page.evaluate(()=>{
      const scene=window.__game.scene.keys.MenuScene,home=scene.homeCard,picker=scene.heroPicker;
      const failures=[];
      function check(card,label){
        const image=card.art.getBounds(),name=card.nameV.getBounds(),weapon=card.weapon.getBounds();
        const sharesRow=(a,b)=>a.bottom>b.top+.5&&b.bottom>a.top+.5;
        if(sharesRow(image,name)||sharesRow(name,weapon)||(!card.compact&&sharesRow(image,card.title.getBounds()))||
          (card.verse.visible&&(sharesRow(image,card.verse.getBounds())||sharesRow(card.skills.getBounds(),card.verse.getBounds())))){
          failures.push([label,...[card.art,card.nameV,card.title,card.weapon,card.skills,card.verse].map(o=>{
            const r=o.getBounds();return [Math.round(r.top),Math.round(r.bottom)];
          })]);
        }
      }
      for(let i=0;i<picker.cards.length;i++){
        home.setHero(i);check(home,'home '+i);
        const card=picker.cards[i];card.setHero(picker.order[i]);check(card,'picker '+i);
      }
      home.setHero(0);home.setFolded(true);home.setFolded(false);check(home,'reopened');
      const b=home.hit.getBounds(),box=scene.game.canvas.getBoundingClientRect(),cam=scene.cameras.main;
      const sx=cam.zoom*box.width/scene.game.canvas.width,sy=cam.zoom*box.height/scene.game.canvas.height;
      return {failures,count:picker.cards.length,clip:{x:box.x+(b.x-cam.worldView.x)*sx,y:box.y+(b.y-cam.worldView.y)*sy,width:b.width*sx,height:b.height*sy}};
    });
    assert.equal(result.count,22);assert.deepEqual(result.failures.slice(0,1),[]);
    await page.waitForTimeout(400);
    await page.screenshot({path:out+'/'+layout+'-zhao-yun.png',clip:result.clip});
    assert.deepEqual(errors,[]);
    console.log(layout+': 22 home cards, 22 picker cards, fold/unfold passed');
    await page.close();
  }
} finally {await browser.close();}
