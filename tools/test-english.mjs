import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {chromium} from 'playwright';

const base=process.env.BASE??'http://127.0.0.1:5493/';
const out=resolve(process.env.ENGLISH_SHOTS??'../output/英文试玩');
await mkdir(out,{recursive:true});
const browser=await chromium.launch({channel:'chrome',args:['--mute-audio']});
try{
  const page=await browser.newPage({viewport:{width:1280,height:720}});
  await page.routeWebSocket(/token=/,()=>{}); // Keep this run on a single dev-server revision.
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  const menu=async()=>{
    await page.waitForFunction(()=>window.__game?.scene.keys.MenuScene?.children?.getByName('home-language'),null,{timeout:120000});
    await page.locator('#load-screen').waitFor({state:'hidden',timeout:90000});
  };
  async function press(name){
    const pt=await page.evaluate(name=>{
      const s=window.__game.scene.getScenes(true).at(-1);
      if(!s?.children)return null;
      const find=list=>{
        for(const o of list){
          if(o.visible===false || o.alpha===0)continue;
          if(o.name===name && o.input?.enabled)return o;
          if(o.list){const result=find(o.list);if(result)return result;}
        }
      };
      const obj=find(s.children.list);
      if(!obj)return null;
      const pos=obj.getBounds(),canvas=s.game.canvas,box=canvas.getBoundingClientRect(),zoom=(s.uiCam??s.cameras.main).zoom;
      return [box.x+pos.centerX*zoom*box.width/canvas.width,box.y+pos.centerY*zoom*box.height/canvas.height];
    },name);
    if(pt)await page.mouse.click(...pt);
    return !!pt;
  }
  await page.goto(base);
  await menu();
  assert.equal(await page.locator('html').getAttribute('lang'),'zh-CN');
  await page.evaluate(()=>{localStorage.setItem('im_story','off');localStorage.setItem('im_last_hero','zhaoyun');});
  assert.ok(await press('home-language'));
  await page.waitForURL(/lang=en/);
  await menu();
  assert.equal(await page.title(),'Three Kingdoms: Endless War');
  await page.goto(base);
  await menu();
  assert.equal(await page.locator('html').getAttribute('lang'),'en');
  const drawn=await page.evaluate(async()=>{
    const s=window.__game.scene.keys.MenuScene;
    const label=s.startLabel,ctx=label.context,lines=[];
    const native=ctx.fillText;
    ctx.fillText=function(value,...args){lines.push(value);return native.call(this,value,...args);};
    try{label.updateText();}finally{ctx.fillText=native;}
    const probe=s.add.text(-300,-300,'');
    function paint(value){
      const buffer=[],context=probe.context,fill=context.fillText;
      context.fillText=function(v,...args){buffer.push(v);return fill.call(this,v,...args);};
      try{probe.setText(value);}finally{context.fillText=fill;}
      return buffer.join('');
    }
    const result={lines,source:label.text,expected:'Rally for the Han',hero:localStorage.getItem('im_last_hero'),
      selected:paint('✓盾墙'),report:paint('重整 19/20'),mixed:paint('全军 · 护阵 · 重整 19/20')};
    probe.destroy();
    return result;
  });
  console.log(JSON.stringify(drawn));
  assert.equal(drawn.hero,'zhaoyun');
  assert.equal(drawn.source,'匡扶汉室');
  assert.ok((drawn.lines.includes(drawn.expected) || drawn.lines.join('').includes(drawn.expected)) && !/\p{Script=Han}/u.test(drawn.expected));
  assert.equal(drawn.selected,'✓Shield Wall');
  assert.equal(drawn.mixed,'All · Guard · Reforming 19/20');
  assert.ok(drawn.report.includes('19/20'));
  await page.screenshot({path:join(out,'English-home.png')});
  await press('lord-keep');
  assert.ok(await press('home-language'));
  await page.waitForURL(/lang=zh/);await menu();
  assert.equal(await page.locator('html').getAttribute('lang'),'zh-CN');
  await page.goto(new URL('?lang=en',base).href);await menu();
  await press('lord-keep');
  assert.ok(await press('start-campaign'));
  for(let i=0;i<50;i++){
    if(await page.evaluate(()=>window.__game?.scene.isActive('GameScene')||window.__game?.scene.isActive('BootScene')))break;
    await press('hero-confirm');await page.waitForTimeout(150);
  }
  await page.waitForFunction(()=>window.__game?.scene.isActive('GameScene') && window.__game.scene.keys.GameScene?.player?.hp>0,null,{timeout:120000});
  await page.locator('#load-screen').waitFor({state:'hidden',timeout:90000});
  await page.waitForTimeout(600);
  await page.screenshot({path:join(out,'English-campaign.png')});
  assert.deepEqual(errors,[]);
  console.log(JSON.stringify({home:drawn,englishCampaign:true,languageRoundTrip:true,errors}));
} finally {await browser.close();}
