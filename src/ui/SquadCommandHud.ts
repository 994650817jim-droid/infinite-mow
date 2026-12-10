import type Phaser from 'phaser';
import {isEnglish} from '../i18n/language';
import { DEPTH, FONT, HEADING_FONT, GAME_HEIGHT as H, GAME_WIDTH as W, IS_DESKTOP as D, pointerInJoystickArea } from '../config';
import type { Enemy } from '../entities/Enemy';
import type { Legion, SquadTeam } from '../systems/Legion';
import type { Order } from '../data/legion';
import { FORMATIONS } from '../data/formations';

const mainlineScenes = new Set(['GameScene','ThirdGameScene','GuanduGameScene','ChibiGameScene','JingnanGameScene','ShuGameScene','HanzhongGameScene','XiangfanGameScene','YilingGameScene','NanzhengGameScene','BeifaGameScene']);
export function squadCampaign(sceneKey: string, hard: boolean, standaloneEncounter: boolean) {
  return !hard && !standaloneEncounter && mainlineScenes.has(sceneKey);
}

type Scope = SquadTeam | 'all';
type Pick = 'focus' | 'hold' | 'facing';
const labels = {guard:'护阵',sortie:'出击',hold:'驻守',focus:'锁敌',recall:'撤回'};
const rankNames = {wall:'盾墙', line:'线列', open:'散阵'} as const;

export class SquadCommandHud {
  scope: Scope = 'all';
  private pick?: Pick;
  private opened = false;
  private readonly root: Phaser.GameObjects.Container;
  private readonly drawer: Phaser.GameObjects.Container;
  private readonly ranksView: Phaser.GameObjects.Container;
  private readonly rankChoices = new Map<keyof typeof rankNames, Phaser.GameObjects.Text>();
  private readonly rankState: Phaser.GameObjects.Text;
  private readonly ordersView: Phaser.GameObjects.Container;
  private readonly shapesView: Phaser.GameObjects.Container;
  private readonly shapeEntry: Phaser.GameObjects.Container;
  private readonly shapeLabel?: Phaser.GameObjects.Text;
  private shapeChoices = new Map<'circle'|'geese'|null,Phaser.GameObjects.Text>();
  private choosingShape = false;
  private readonly hint: Phaser.GameObjects.Text;
  private hintUntil = 0;
  private tabs = new Map<Scope, Phaser.GameObjects.Text>();
  private commands: Phaser.GameObjects.Text[] = [];
  private readonly flag: Record<SquadTeam, Phaser.GameObjects.Image>;
  private readonly focusMark: Record<SquadTeam, Phaser.GameObjects.Text>;

  constructor(private scene: Phaser.Scene, private legion: Legion, private enemies: () => readonly Enemy[]) {
    this.root = scene.add.container(0,0).setScrollFactor(0).setDepth(DEPTH.hud+6).setName('squad-command-hud');
    this.drawer = scene.add.container(0,0).setScrollFactor(0);
    const x = D ? W-261 : W/2+26, y = H-(D?112:132);
    this.hint=scene.add.text(x,y-(D?28:38),'',{fontFamily:FONT,fontSize:D?'14px':'17px',color:'#ffdf9f',
      stroke:'#23190f',strokeThickness:3,resolution:2}).setOrigin(.5,1).setScrollFactor(0).setName('squad-feedback').setVisible(false);
    this.root.add(this.hint);
    this.root.add(this.drawer);
    const row = D?39:53;
    const top = y-(D?4.5:6.4)*row;
    const panelHit = scene.add.zone(x,top+row,210,row*3).setScrollFactor(0).setInteractive();
    panelHit.on('pointerdown', (_p:Phaser.Input.Pointer,_x:number,_y:number,ev:Phaser.Types.Input.EventData)=>ev.stopPropagation());
    this.drawer.add(panelHit);
    this.ranksView = scene.add.container(0,0).setScrollFactor(0);
    this.drawer.add(this.ranksView);
    const rankY = top - (legion.squadShapesEnabled ? 3.6 : 2.6)*row;
    const rankHeight = row*2 + (D ? 20 : 25);
    const rankTop = rankY - row*.55;
    const plate = scene.add.rectangle(x,rankTop,210,rankHeight,0x211e17,.94)
      .setOrigin(.5,0).setStrokeStyle(1,0x9d875d).setScrollFactor(0).setInteractive();
    plate.on('pointerdown',(_p:Phaser.Input.Pointer,_x:number,_y:number,ev:Phaser.Types.Input.EventData)=>ev.stopPropagation());
    const heading = scene.add.text(x-96,rankY,'全军阵型',{fontFamily:HEADING_FONT,fontSize:D?'17px':'21px',color:'#f2d797'})
      .setOrigin(0,.5).setScrollFactor(0);
    this.ranksView.add([plate,heading]);
    this.button(this.ranksView,x+49,rankY,100,'调整正面','facing',()=>this.beginPick('facing'));
    for(const [i,key] of (['wall','line','open'] as const).entries()){
      const choice=this.button(this.ranksView,x+(i-1)*68,rankY+row*.9,65,rankNames[key],'rank-'+key,()=>{
        this.legion.setRankTemplate(key);
      });
      this.rankChoices.set(key,choice);
    }
    this.rankState=scene.add.text(x,rankY+row*1.64,'',{fontFamily:FONT,fontSize:D?'13px':'16px',color:'#c1dcc7'})
      .setOrigin(.5).setScrollFactor(0).setName('squad-rank-state');
    this.ranksView.add(this.rankState);
    (['all','A','B'] as const).forEach((key,i)=>{
      const tab=this.button(this.drawer,x+(i-1)*68,top,65,key==='all'?'全军':key+'队',key,()=>{
        this.scope=key; this.pick=undefined; this.choosingShape=false;
      });
      this.tabs.set(key,tab);
    });
    this.ordersView=scene.add.container(0,0).setScrollFactor(0);
    this.shapesView=scene.add.container(0,0).setScrollFactor(0);
    this.shapeEntry=scene.add.container(0,0).setScrollFactor(0);
    this.drawer.add([this.ordersView,this.shapesView,this.shapeEntry]);
    if(legion.squadShapesEnabled){
      this.shapeLabel=this.button(this.shapeEntry,x,top-row,168,'','shape',()=>{
        this.choosingShape=!this.choosingShape;
      });
      const choose=(shape:'circle'|'geese'|null)=>{
        if(this.scope==='all')return;
        this.choosingShape=false;
        if(!this.legion.setSquadShape(this.scope,shape)){
          this.opened=false;
          this.notice(this.scope+'队 · 无部曲可结阵');
        }
      };
      for(const [i,shape] of (['circle','geese'] as const).entries()){
        const label=this.button(this.shapesView,x+(i-.5)*104,top+row,100,FORMATIONS[shape].name,'shape-'+shape,()=>choose(shape));
        this.shapeChoices.set(shape,label);
      }
      this.shapeChoices.set(null,this.button(this.shapesView,x,top+2*row,162,'原队列','shape-default',()=>choose(null)));
    }
    const command=(col:number,line:number,text:string,id:string,fn:()=>void)=>{
      this.commands.push(this.button(this.ordersView,x+col*52,top+line*row,100,text,id,fn));
    };
    command(-1,1,'集火目标','focus',()=>this.beginPick('focus'));
    command(1,1,'指定驻点','hold',()=>this.beginPick('hold'));
    command(-1,2,'本队撤回','recall',()=>{
      if(this.scope==='all')return;
      const ok=this.legion.setSquadOrder(this.scope,'recall');
      this.opened=false;
      this.notice(this.scope+'队 · '+(ok?'已令撤回':'无可调部曲'));
    });
    this.button(this.ordersView,x+52,top+row*2,100,'全军撤回','emergency',()=>{
      this.legion.emergencyGuard(); this.scope='all';this.opened=false;this.pick=undefined;
      this.notice('全军 · 撤回护阵');
    });
    const marker=(team:SquadTeam)=>scene.add.image(0,0,'war_flag').setDisplaySize(24,34).setOrigin(.5,1)
      .setTint(team==='A'?0xffcf80:0xa8dbff).setDepth(DEPTH.fx).setVisible(false).setName('squad-flag-'+team);
    this.flag={A:marker('A'),B:marker('B')};
    const targetMark=(team:SquadTeam)=>scene.add.text(0,0,team+' · 集火',{
      fontFamily:FONT,fontSize:'14px',color:team==='A'?'#ffcf80':'#a8dbff',stroke:'#20180c',strokeThickness:3,
    }).setOrigin(.5,1).setDepth(DEPTH.fx).setVisible(false).setName('squad-focus-'+team);
    this.focusMark={A:targetMark('A'),B:targetMark('B')};
    this.refresh();
  }
  private button(parent:Phaser.GameObjects.Container,x:number,y:number,width:number,label:string,id:string,fn:()=>void) {
    const height=D?36:48;
    const bg=this.scene.add.image(x,y,'ui_button').setScrollFactor(0).setDisplaySize(width,height).setTint(0x857052);
    const size=isEnglish() && width<=100?(D?12:14):(D?15:19);
    const text=this.scene.add.text(x,y,label,{fontFamily:HEADING_FONT || FONT,fontSize:size+'px',color:'#ffe6ad',stroke:'#24170e',strokeThickness:3,align:'center',resolution:2})
      .setOrigin(.5).setScrollFactor(0).setFixedSize(width,height).setAlign('center').setPadding(0,(height-(D?20:26))/2,0,0)
      .setName('squad-'+id).setInteractive({useHandCursor:true});
    text.on('pointerdown',(_p:Phaser.Input.Pointer,_x:number,_y:number,ev:Phaser.Types.Input.EventData)=>{
      ev.stopPropagation();fn();this.refresh();
    });
    parent.add([bg,text]);return text;
  }
  private beginPick(action:Pick){
    if(this.scope==='all' && action!=='facing')return;
    this.pick=action;this.opened=false;
    this.notice(this.scopeName+' · '+({hold:'点选驻地',focus:'点选集火目标',facing:'点选战场，指定阵型正面'}[action]));
  }
  private get scopeName(){return this.scope==='all'?'全军':this.scope+'队';}
  private notice(text:string){
    this.hint.setText(text);
    this.hintUntil=this.scene.time.now+1600;
  }
  get stance(): Order {
    if(this.scope==='all')return this.legion.order;
    const order=this.legion.squadStatus(this.scope).order;
    return order==='sortie'||order==='focus'?'sortie':'guard';
  }
  toggleDrawer():void {
    if(!this.root.visible)return;
    this.pick=undefined;
    this.choosingShape=false;
    this.hintUntil=0;
    this.opened=!this.opened;
    this.refresh();
  }
  cycle(){
    this.pick=undefined;
    if(this.scope==='all')this.legion.cycleOrder();
    else this.legion.setSquadOrder(this.scope,this.stance==='guard'?'sortie':'guard');
    this.refresh();
  }
  /** Called before world selection so a squad order never also becomes a hero target. */
  worldTap(p:Phaser.Input.Pointer):boolean {
    if(!this.root.visible || !this.pick || pointerInJoystickArea(p))return false;
    if(this.scene.input.hitTestPointer(p).some(o=>(o as Phaser.GameObjects.Image).scrollFactorX===0))return false;
    const at=this.scene.cameras.main.getWorldPoint(p.x,p.y);
    if(this.pick==='facing'){
      if(this.legion.setRankFacing(this.scope,at.x,at.y)){
        this.notice(this.scopeName+' · 已指定正面');
        this.pick=undefined;
      }else this.notice('该阵无法转向，请重新点选');
      this.refresh();return true;
    }
    if(this.scope==='all')return false;
    let target:Enemy|undefined, best=Infinity;
    if(this.pick==='focus'){
      for(const e of this.enemies()){
        if(!e.active || e.hp<=0 || e.isSupplySlot || e.invulnerable || !e.sprite.visible)continue;
        const box=e.sprite.getBounds();
        if(!box.contains(at.x,at.y) && Math.hypot(at.x-e.x,at.y-e.y)>Math.max(16,e.radius))continue;
        const score=Math.hypot(at.x-box.centerX,at.y-box.centerY);
        if(score<best){best=score;target=e;}
      }
      if(!target){this.notice('请点选存活的敌人');return true;}
    }
    if(this.legion.setSquadOrder(this.scope,this.pick,target??at)){
      this.notice(this.scope+'队 · '+(this.pick==='hold'?'已领命驻守':'已锁定目标'));
      this.pick=undefined;
    } else this.notice('该队无法到达，请重新指定');
    this.refresh();return true;
  }
  update(visible:boolean){
    this.root.setVisible(visible);
    if(!visible){this.opened=false;this.choosingShape=false;this.pick=undefined;this.hintUntil=0;}
    this.refresh();
    for(const team of ['A','B'] as const){
      const s=this.legion.squadStatus(team), at=s.point??s.target;
      const flag=this.flag[team].setVisible(visible&&!!at);
      if(at)flag.setPosition(at.x,at.y-(s.point?0:48));
      const focus=this.focusMark[team].setVisible(visible&&!!s.target);
      if(s.target)focus.setPosition(s.target.x,s.target.y-(s.point?46:82));
    }
  }
  private refresh(){
    this.drawer.setVisible(this.opened);
    this.hint.setVisible(!this.opened && (!!this.pick || this.hintUntil>this.scene.time.now));
    if(!this.opened)return;
    this.shapeEntry.setVisible(!!this.shapeLabel && this.scope!=='all');
    const editing=this.choosingShape&&this.scope!=='all';
    this.ordersView.setVisible(!editing);
    this.shapesView.setVisible(editing);
    const showRanks=this.legion.rankTemplatesEnabled && !editing;
    this.ranksView.setVisible(showRanks);
    if(showRanks){
      const current=this.legion.rankTemplate;
      for(const [key,label] of this.rankChoices){
        label.setText((key===current?'✓':'')+rankNames[key]).setColor(key===current?'#fff2af':'#d6ccaf');
      }
      const order=this.scope==='all'?{order:this.legion.order,target:null}:this.legion.squadStatus(this.scope);
      const focus=order.target && order.order!=='focus'?'＋集火':'';
      this.rankState.setText(this.scopeName+' · '+labels[order.order]+focus+' · '+this.legion.rankStatus(this.scope));
    }
    if(this.shapeLabel && this.scope!=='all'){
      const current=this.legion.squadShape(this.scope);
      this.shapeLabel.setText(editing?'‹ '+this.scope+'队 · 仅调站位':'阵型 · '+(current?FORMATIONS[current].name:'原队列'));
      if(editing)for(const [shape,label] of this.shapeChoices){
        label.setText((shape===current?'✓ ':'')+(shape?FORMATIONS[shape].name:'原队列'));
        label.setColor(shape===current?'#ffe39a':'#d6ccaf');
      }
    }
    for(const [key,tab] of this.tabs){
      tab.setColor(key===this.scope?'#fff2af':'#d6ccaf');
      const caption=key==='all'?'全军':key+'·'+labels[this.legion.squadStatus(key).order];
      tab.setText((key===this.scope?'▸':'')+caption);
    }
    for(const c of this.commands){c.setAlpha(this.scope==='all'?.45:1);if(this.scope==='all')c.disableInteractive();else c.setInteractive({useHandCursor:true});}
  }
  destroy(){this.root.destroy();this.flag.A.destroy();this.flag.B.destroy();this.focusMark.A.destroy();this.focusMark.B.destroy();}
}
