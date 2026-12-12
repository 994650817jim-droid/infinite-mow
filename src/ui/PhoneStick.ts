import type Phaser from 'phaser';

// Gilt compass. Cache only two small textures; movement updates the knob's position.
export function phoneStick(scene: Phaser.Scene, x:number, y:number, knob:boolean) {
  const key = knob ? 'phone-stick-jade' : 'phone-stick-brass';
  const size = knob ? 76 : 158;
  if (!scene.textures.exists(key)) {
    const canvas=document.createElement('canvas');
    canvas.width=canvas.height=size*2;
    const ctx=canvas.getContext('2d')!;
    ctx.translate(size,size);ctx.scale(2,2);
    const metal=ctx.createLinearGradient(0,-size/2,0,size/2);
    metal.addColorStop(0,'#fff1bc');metal.addColorStop(.44,'#d39c53');
    metal.addColorStop(.8,'#a0692f');metal.addColorStop(1,'#ffdb91');
    const circle=(r:number, fill:string|CanvasGradient, line:string|CanvasGradient, w:number)=>{
      ctx.beginPath();ctx.arc(0,0,r,0,2*Math.PI);
      ctx.fillStyle=fill;ctx.fill();
      ctx.lineWidth=w;ctx.strokeStyle=line;ctx.stroke();
    };
    if(knob){
      const jade=ctx.createRadialGradient(-10,-16,0,0,0,30);
      jade.addColorStop(0,'#719e8b');jade.addColorStop(.55,'#305849');jade.addColorStop(1,'#102d27');
      circle(32,'#241608ee','#251707aa',4);
      circle(30,jade,metal,3.5);
      circle(25,'transparent','#fbe5a899',1);
      ctx.fillStyle='#ffe4a0';
      ctx.fill(new Path2D('M0 -18L4 -5L16 0L4 5L0 18L-4 5L-16 0L-4 -5ZM0 -7L-5 0L0 7L5 0Z'),'evenodd');
    } else {
      const shade=ctx.createRadialGradient(0,0,10,0,0,68);
      shade.addColorStop(0,'#130f0c55');shade.addColorStop(.85,'#1a100cb0');shade.addColorStop(1,'#110d09da');
      circle(68,shade,'#211308cd',6);
      circle(67,'transparent',metal,2);
      circle(54,'transparent','#e6bc7680',1.3);
      ctx.fillStyle=metal;
      for(let i=0;i<48;i++){
        if(i%12===0)ctx.fill(new Path2D('M0 -75L9 -58L0 -62L-9 -58Z'));
        else if(i%6===0)ctx.fill(new Path2D('M0 -65L4 -60L0 -55L-4 -60Z'));
        else ctx.fillRect(-.7,-64,1.4,i%3===0?7:4);
        ctx.rotate(Math.PI/24);
      }
    }
    scene.textures.addCanvas(key,canvas);
  }
  return scene.add.image(x,y,key).setDisplaySize(size,size).setScrollFactor(0).setAlpha(knob?.94:.83);
}
