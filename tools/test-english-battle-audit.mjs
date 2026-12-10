import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
const out='../output/英文全检/battle';
await mkdir(out,{recursive:true});
const server=process.env.BASE?null:await (await import('vite')).createServer({logLevel:'warn',server:{host:'127.0.0.1',port:0,watch:null,hmr:false}});
if(server)await server.listen();
const base=process.env.BASE??server.resolvedUrls.local[0];
const browser=await chromium.launch({channel:'chrome',args:['--mute-audio']});
try{
for(const layout of (process.env.LAYOUTS??'desktop,mobile').split(',')){
 const mobile=layout==='mobile',viewport=mobile?{width:390,height:844}:{width:1280,height:720};
 const page=await browser.newPage({viewport,hasTouch:mobile,isMobile:mobile});
 const scope=process.env.ONLY??'all',reports={}, errors=[];
 page.on('pageerror',e=>{errors.push(e.message);console.error(e.stack);});
 page.on('console',m=>{if(m.text().includes('[SceneLoad]'))console.error(m.text());});
 await page.routeWebSocket(/token=/,()=>{});
 await page.addInitScript(()=>{
   for(const [k,v] of Object.entries({im_story:'off',im_last_hero:'zhaoyun',im_town_intro3:'1',im_mount_guide_v1:'1'}))localStorage.setItem(k,v);
 });
 const goto=async query=>{
   await page.goto(base+'?lang=en&dev=1&hd=1&layout='+layout+'&'+query,{timeout:120000});
   await page.locator('#load-screen').waitFor({state:'hidden',timeout:120000});
   await page.addStyleTag({content:'#dev-panel,#dev-layout-toggle,#dev-test-save{display:none!important}'});
 };
 const wait=async key=>page.waitForFunction(k=>{const s=window.__game?.scene.keys[k];return s?.sys.isActive()&&s.children.list.length>3&&(!k.endsWith('GameScene')||s.player?.hp>0)},key,{timeout:90000});
 const scan=async(name,shot=false,root='')=>{
   await page.waitForTimeout(120);
   const result=await page.evaluate(async root=>{
     const s=window.__game.scene.getScenes(true).at(-1),rows=[];
     function walk(list){
       for(const o of list){
         if(!o.visible||o.alpha===0)continue;
         if(o.type==='Text'&&o.text?.trim()){
          const lines=[],ctx=o.context,fill=ctx.fillText;
          ctx.fillText=function(v,...p){lines.push(v);return fill.call(this,v,...p);};
          try{o.updateText();}finally{ctx.fillText=fill;}
          const b=o.getBounds();
          rows.push({id:o.name||'',source:o.text,shown:lines.join(' '),box:[b.x,b.y,b.width,b.height].map(Math.round)});
         }
         if(o.type==='Container')walk(o.list);
       }
     }
     walk(root?(s.children.getByName(root)?.list??[]):s.children.list);
     const aside=document.querySelector('[data-warband]');
     const dom=aside?{text:aside.innerText,labels:[...aside.querySelectorAll('button')].filter(b=>b.offsetWidth).map(b=>({text:b.innerText,title:b.title,x:b.getBoundingClientRect().left,right:b.getBoundingClientRect().right})),right:aside.getBoundingClientRect().right}:null;
     return {scene:s.sys.settings.key,rows,dom};
   },root);
   reports[name]=result;
   if(shot)await page.screenshot({path:out+'/'+layout+'-'+name+'.png'});
   await writeFile(out+'/'+layout+'-'+scope+'.json',JSON.stringify({viewport,reports,errors},null,2));
   console.log(layout,name,result.rows.length,'untranslated:',result.rows.filter(x=>/\p{Script=Han}/u.test(x.shown)).map(x=>x.shown).join(' | ').slice(0,240));
 };
 const press=async name=>{
   const pt=await page.evaluate(name=>{
     const s=window.__game.scene.getScenes(true).at(-1),r=s.game.canvas.getBoundingClientRect();
     function find(list){for(const o of list){if(!o.visible)continue;if(o.name===name&&o.input?.enabled)return o;if(o.list){const item=find(o.list);if(item)return item;}}}
     const o=find(s.children.list);if(!o)return null;
     const b=o.getBounds(),c=s.uiCam??s.cameras.main;
     const point=c.matrix.transformPoint(b.centerX-c.scrollX*o.scrollFactorX,b.centerY-c.scrollY*o.scrollFactorY);
     return [r.x+point.x*r.width/s.game.canvas.width,r.y+point.y*r.height/s.game.canvas.height];
   },name);
   assert.ok(pt,name);
   assert.ok(pt[0]>=0&&pt[0]<viewport.width&&pt[1]>=0&&pt[1]<viewport.height,name+' at '+pt);
   if(mobile)await page.touchscreen.tap(...pt);else await page.mouse.click(...pt);
 };
 const start=async(key,params={})=>{await page.evaluate(([key,params])=>{const g=window.__game;for(const [k,v] of Object.entries(params))g.registry.set(k,v);g.scene.getScenes(true).at(-1).scene.start(key)},[key,params]);await wait(key);};
 if(!process.env.ONLY||process.env.ONLY==='main'){
 await goto('thirdStage=1&borrowedArrow=1');
 await wait('ThirdChapterScene');
 await press('third-stage-2');
 assert.equal(await page.evaluate(()=>window.__game.scene.keys.ThirdChapterScene.selected),2);
 await scan('chapter',true);
 await press('chapter-roster-next');
 await page.waitForFunction(()=>!window.__game.scene.keys.ThirdChapterScene.children.getByName('third-hero-zhaoyun').visible);
 await press('third-deploy');await wait('ThirdGameScene');
 await scan('campaign',true);
 await page.evaluate(()=>{const s=window.__game.scene.keys.ThirdGameScene;s.pendingLevels=1;s.openUpgrade();});
 await scan('campaign-upgrade',true);
 if(mobile)assert.ok(await page.evaluate(()=>window.__game.scene.keys.ThirdGameScene.cardViews[0].h>176),'English mobile card layout');
 await press('upgrade-card-0');
 await page.waitForFunction(()=>window.__game.scene.keys.ThirdGameScene.mode!=='levelup',null,{timeout:5000});
 await page.keyboard.press('Escape');
 if(await page.evaluate(()=>window.__game.scene.keys.ThirdGameScene.mode==='pause')){
   await scan('pause',true);await press('pause-resume');await page.keyboard.press('b');if(await page.evaluate(()=>!!window.__game.scene.keys.ThirdGameScene.children.getByName('item-bag')))await scan('bag',true,'item-bag');
 }
 for(const prefix of ['Guandu','Chibi','Jingnan','Shu','Hanzhong','Xiangfan','Yiling','Nanzheng','Beifa']){
   await start(prefix+'ChapterScene');
   if(['Jingnan','Hanzhong','Yiling','Beifa'].includes(prefix)){
    const story='story-'+prefix.toLowerCase()+'-open';
    await page.waitForFunction(id=>!!window.__game.scene.getScenes(true).at(-1).children.getByName(id),story);
    for(let i=0;i<8;i++){
      await scan(prefix+'-briefing-'+i,i===1,story);
      const done=await page.evaluate(story=>!!window.__game.scene.getScenes(true).at(-1).children.getByName(story)?.getByName(story+'-confirm'),story);
      await press(story+(done?'-confirm':'-next')); if(done)break;
    }
   }
   await scan('chapter-'+prefix,prefix==='Beifa');
 }
 await start('CityScene');await scan('camp',true);
 const station=async(id,root)=>{
   await page.evaluate(id=>{const s=window.__game.scene.keys.CityScene,h=s.hits.find(b=>b.name==='bld-'+id);s.scrollTo(h.x*s.z-s.vr.w/2,h.y*s.z-s.vr.h/2,false);},id);
   await press('bld-'+id);await page.waitForFunction(root=>!!window.__game.scene.keys.CityScene.children.getByName(root),root,{timeout:8000});
   await scan('camp-'+id,true,root);
 };
 for(const [id,root,close] of [['hall','town-card','town-card-close'],['medic','medic-panel','medic-close'],['merchant','merchant-shop','merchant-close']]){
   await station(id,root);await press(close);
 }
 }
 if(!process.env.ONLY||process.env.ONLY==='siege'){
 await goto('defensePreview=1&defenseV2=1');await wait('SiegeGameScene');await scan('defense',true);
 for(const [id,tier] of [['shangdang','small'],['chenliu','medium'],['ye','large']]){
   await page.evaluate(id=>{const s=window.__game.scene.keys.SiegeGameScene;s.registry.set('siegeCity',id);s.registry.set('siegeMode','attack');s.scene.restart();},id);
   await page.waitForFunction(id=>{const s=window.__game.scene.keys.SiegeGameScene;return s.sys.isActive()&&s.city?.id===id&&s.mid;},id,{timeout:60000});
   await scan('siege-'+tier,true);
   if(mobile){
     const rows=reports['siege-'+tier].rows,goal=rows.find(r=>r.id==='siege-goal'),garrison=rows.find(r=>r.id==='siege-garrison');
     assert.ok(goal.box[1]>200&&goal.box[1]+goal.box[3]<=garrison.box[1],'Separate mobile siege status rows');
   }
 }
 }
 if(!process.env.ONLY||process.env.ONLY==='drill'){
 await goto('warband=1&commander=zhaoyun');
 await page.locator('[data-command=shield]').waitFor({timeout:120000});
 for(const key of ['loose','charge','recall','shield']){
   const b=page.locator('[data-command='+key+']');
   if(mobile)await b.tap();else await b.click();
   assert.equal(await page.evaluate(()=>window.__game.scene.keys.WarbandDrillScene.drillLog.filter(v=>v.event==='command').at(-1).detail),key);
 }
 await scan('drill',true);
 for(const kind of ['recruit','upgrade']){
   await page.evaluate(kind=>{const s=window.__game.scene.keys.WarbandDrillScene;s.offers.push(kind);s.openReward();},kind);
   await scan('drill-'+kind,true);
   const btn=page.locator('[data-'+kind+'=archer]');
   if(mobile)await btn.tap();else await btn.click();
   assert.equal(await page.evaluate(kind=>window.__game.scene.keys.WarbandDrillScene.drillLog.filter(v=>v.event===kind).at(-1).detail,kind),'archer');
 }
 }
 await page.close();assert.deepEqual(errors,[]);
 const untranslated=Object.entries(reports).flatMap(([name,report])=>report.rows.filter(row=>/\p{Script=Han}/u.test(row.shown)).map(row=>({name,source:row.source,shown:row.shown})));
 assert.deepEqual(untranslated,[],'Rendered English text should contain no Han characters');
}
}finally{await browser.close();await server?.close();}

