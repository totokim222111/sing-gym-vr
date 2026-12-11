import * as T from 'three';
import type { HitEvent } from '../game/events';
import { POWER_COLORS,POWER_MULTIPLIERS,powerTier } from '../game/punchPower';
import type { RunResult } from '../game/results';

function plate(name:string,width:number,height:number,layer:number){
  const canvas=document.createElement('canvas');
  canvas.width=width;canvas.height=height;
  const ink=canvas.getContext('2d')!;
  const map=new T.CanvasTexture(canvas);
  map.colorSpace=T.SRGBColorSpace;
  const mesh=new T.Mesh(new T.PlaneGeometry(1,1),new T.MeshBasicMaterial({
    map,transparent:true,depthTest:false,depthWrite:false,toneMapped:false,
  }));
  mesh.layers.set(layer);mesh.name=name;mesh.renderOrder=20;mesh.visible=false;
  return {mesh,ink,canvas,map};
}

const plateFill='#12132a';
const ranges=['0–19','20–39','40–59','60–79','80–99','100'];
const meterLayout={
  classic:[.95,-.78,-1.55,.28],
  arena:[3.47,-1.55,-5.02,.67],
  screen:[3.14,-.91,-4.55,.61],
};

export class PunchPowerDisplay {
  private meter=plate('power-tier-meter',384,144,3);
  private result=plate('power-result',1024,144,3);
  private time=-Infinity;
  private power=-1;

  constructor(world:T.Group,menu:T.Group){
    world.add(this.meter.mesh);
    menu.add(this.result.mesh);
    this.result.mesh.scale.set(1.65,.187,1);
  }

  reset(){this.time=-Infinity;this.power=-1;}

  hit(event:HitEvent){
    if((event.noteKind!=='punch'&&event.noteKind!=='slash')||event.grade==='MISS')return;
    const power=Math.round(event.cutPoints!==undefined?event.cutPoints*100/115:event.power*100),tier=powerTier(power),color=POWER_COLORS[tier];
    const boost=Math.round(POWER_MULTIPLIERS[tier]*100);
    this.time=event.time;
    const displayKey=event.cutPoints!==undefined?event.cutPoints+101:power;
    if(displayKey===this.power)return;
    this.power=displayKey;
    const {ink,canvas,map}=this.meter;
    ink.clearRect(0,0,canvas.width,canvas.height);
    ink.beginPath();ink.roundRect(3,3,378,138,22);
    ink.fillStyle=plateFill;ink.fill();
    ink.strokeStyle=color;ink.lineWidth=tier===5?7:4;ink.stroke();
    ink.textBaseline='middle';
    ink.font=tier===5?'800 43px system-ui':'700 50px system-ui';ink.fillStyle=color;
    ink.fillText(event.cutPoints!==undefined?String(event.cutPoints):tier===5?'100 MAX':String(power),24,57);
    ink.font='700 42px system-ui';ink.textAlign='right';
    ink.fillText(event.cutPoints!==undefined?'/ 115':boost+'%',356,57);ink.textAlign='left';
    for(let i=0;i<5;i++){
      ink.fillStyle=tier===5?color:i<=tier?POWER_COLORS[i]:'#323652';
      ink.fillRect(24+i*69,104,60,13);
    }
    map.needsUpdate=true;
  }

  showResult(result:RunResult){
    const {ink,canvas,map}=this.result;
    ink.clearRect(0,0,canvas.width,canvas.height);
    ink.beginPath();ink.roundRect(2,2,1020,140,20);ink.fillStyle=plateFill;ink.fill();
    ink.strokeStyle='#67658b';ink.lineWidth=3;ink.stroke();
    ink.textBaseline='middle';ink.textAlign='left';ink.fillStyle='#f8ecff';
    ink.font='700 32px system-ui';ink.fillText('평균 POWER',28,43);
    ink.font='800 46px system-ui';
    ink.fillText(result.powerCounts.some(Boolean)?result.averagePower.toFixed(1):'—',28,100);
    ink.textAlign='center';
    for(const [i,count] of result.powerCounts.entries()){
      const x=274+i*130;
      ink.fillStyle=POWER_COLORS[i];ink.font='700 27px system-ui';ink.fillText(ranges[i],x,43);
      ink.fillStyle='#f8ecff';ink.font='800 36px system-ui';ink.fillText(String(count),x,98);
    }
    map.needsUpdate=true;
  }

  update(time:number,eye:number,skin:string,playing:boolean,results:boolean){
    const {mesh:meter}=this.meter,{mesh:result}=this.result;
    result.visible=results;result.position.set(0,eye-.70,-2.29);
    meter.visible=playing&&this.power>=0;
    if(!meter.visible)return;
    const [x,y,z,width]=skin==='classic'?meterLayout.classic:skin==='arena'?meterLayout.arena:meterLayout.screen;
    meter.position.set(x,eye+y,z);meter.rotation.y=-Math.atan2(x,-z);
    meter.scale.set(width,width*.375,1);
    meter.material.opacity=1-.10*T.MathUtils.smoothstep(time-this.time,.10,.38);
  }
}
