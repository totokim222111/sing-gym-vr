import * as T from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {HAND_COLORS,instances} from '../render/instances';
import {BURST,LEAD,ease,type Cue,type PartnerTrack} from './track';
import type {Figure} from './figure';

const ink=new T.Color('#192940'),trim=new T.Color('#82a8c1'),white=new T.Color('#f2fcff');
const mint=new T.Color(HAND_COLORS[0]),coral=new T.Color(HAND_COLORS[1]),gold=new T.Color('#ffcf68');
const yAxis=new T.Vector3(0,1,0);
const TAU=2*Math.PI;

// Bake the small props' key light and edge colours into vertex colours. All copies
// of the two hands, blades, targets and tinier fragments share one shader variant.
function lit(g:T.BufferGeometry,color:T.Color=white,strength=.62){
  const a=g.attributes.normal,c=new Float32Array(a.count*3);
  for(let i=0;i<a.count;i++){
    const key=.24*a.getX(i)+.69*a.getY(i)+.48*a.getZ(i);
    const value=Math.max(.22,1+strength*(key-.42));
    c[i*3]=color.r*value;c[i*3+1]=color.g*value;c[i*3+2]=color.b*value;
  }
  g.setAttribute('color',new T.BufferAttribute(c,3));
  g.deleteAttribute('uv');g.deleteAttribute('normal');
  return g.index?g.toNonIndexed():g;
}
function disc(radius:number,height:number,y:number,tint:T.Color){
  return lit(new T.CylinderGeometry(radius,radius*.95,height,32).translate(0,y,0),tint);
}
function ring(inner:number,outer:number,y:number,color:T.Color,start=0,arc=TAU){
  return lit(new T.RingGeometry(inner,outer,Math.max(4,Math.ceil(40*arc/TAU)),1,start,arc).rotateX(-Math.PI/2).translate(0,y,0),color,0);
}
// Each miniature travels in +Z from the rounded lip of the same little stage.
// The motion stays in its own lane, clear of the player's approach.
const stageEnd=.716;
/** Seconds a marker is in view on a stage without a lane. */
const NEAR=.42;
function lane(){
  const shape=new T.Shape();
  shape.moveTo(-.205,-.18);
  shape.lineTo(-.174,-.656);shape.quadraticCurveTo(-.169,-.747,-.078,-.752);
  shape.lineTo(.078,-.752);shape.quadraticCurveTo(.169,-.747,.174,-.656);
  shape.lineTo(.205,-.18);shape.closePath();
  const platform=new T.ExtrudeGeometry(shape,{depth:.033,bevelThickness:.008,bevelSize:.008,bevelSegments:1,curveSegments:4});
  const parts=[lit(platform.rotateX(-Math.PI/2).translate(0,-.052,0),new T.Color('#303654'))];
  const gilt=new T.Color('#fedc99');
  for(const s of [1,-1]){
    const strip=(x:number,z:number,w:number,h:number,angle:number,tint:T.Color)=>
      lit(new T.PlaneGeometry(w,h).rotateX(-Math.PI/2).rotateY(s*angle).translate(x*s,-.010,z),tint,0);
    parts.push(strip(.169,.469,.010,.398,-.061,gilt),strip(.142,.48,.005,.323,-.061,trim));
    for(let i=0;i<3;i++)parts.push(strip(.033,.412+i*.084,.077,.013,-.45,trim));
  }
  parts.push(lit(new T.CircleGeometry(.032,10).rotateX(-Math.PI/2).translate(0,-.010,.67),gilt,0));
  return parts;
}
function podium(withLane:boolean){
  return mergeGeometries([
    ...(withLane?lane():[]),
    disc(.325,.056,-.034,ink),disc(.314,.008,-.004,new T.Color('#34435e')),
    lit(new T.CylinderGeometry(.323,.323,.009,32,1,true).translate(0,-.023,0),trim,.16),
    ring(.285,.304,.0006,new T.Color('#c6aaff'),.035,Math.PI-.07),ring(.285,.304,.0006,gold,Math.PI+.035,Math.PI-.07),
    ring(.235,.238,.0007,trim),ring(.305,.31,.0007,white),
    lit(new T.CircleGeometry(.159,18).rotateX(-Math.PI/2).scale(1,1,.77).translate(0,.001,-.026),ink,.1),
  ]);
}
function mitt(){
  // Round the knuckles while keeping a broader, flatter striking face.
  // The cuff extends over the sleeve through the wrist's full rotation.
  const pad=new T.SphereGeometry(1,12,8);
  const p=pad.attributes.position;
  const soften=(n:number)=>Math.sign(n)*Math.pow(Math.abs(n),.79);
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),y=p.getY(i),z=p.getZ(i);
    const width=1+.09*z;
    p.setXYZ(i,.051*width*soften(x),.003+.049*width*soften(y),.050+.057*soften(z));
  }
  return mergeGeometries([
    lit(pad),
    lit(new T.SphereGeometry(.021,8,5).scale(.88,1,1.48).rotateY(-.29).translate(-.043,-.011,.046),white,.79),
    lit(new T.CylinderGeometry(.046,.039,.046,10).rotateX(Math.PI/2).translate(0,0,.004),trim),
    lit(new T.CylinderGeometry(.0455,.042,.023,10,1,true).rotateX(Math.PI/2).translate(0,0,.0005),ink),
    lit(new T.CylinderGeometry(.046,.045,.005,10,1,true).rotateX(Math.PI/2).translate(0,0,.016),white,0),
  ]);
}
function baton(){
  return mergeGeometries([
    lit(new T.CylinderGeometry(.021,.019,.11,7).translate(0,-.008,0),ink),
    lit(new T.CylinderGeometry(.039,.033,.022,8).translate(0,.048,0),trim),
    lit(new T.CylinderGeometry(.015,.018,.303,7).translate(0,.207,0),new T.Color(1.28,1.28,1.28),0),
    lit(new T.ConeGeometry(.015,.023,7).translate(0,.369,0),white,0),
  ]);
}
function pad(){
  // Match hand and timing, but give the partner collectibles a distinct
  // silhouette at small angular sizes so they can't be read as player targets.
  const star=new T.Shape();
  for(let i=0;i<10;i++){
    const angle=Math.PI/2+Math.PI*i/5,r=i%2?.56:1.08;
    const x=r*Math.cos(angle),y=r*Math.sin(angle);
    if(!i)star.moveTo(x,y);else star.lineTo(x,y);
  }
  star.closePath();
  const gem=new T.ExtrudeGeometry(star,{depth:.34,bevelSize:.065,bevelThickness:.15,bevelSegments:1});
  return mergeGeometries([
    lit(gem.translate(0,0,-.17),white,.89),
    lit(new T.OctahedronGeometry(.37).scale(.76,1,.61).translate(0,0,.332),new T.Color(1.84,1.84,1.84),.2),
  ]);
}
function tip(){
  return lit(new T.ConeGeometry(.95,.98,8).translate(0,1.03,0),new T.Color('#cbdeec'));
}
function sparkle(){
  const quad=new T.OctahedronGeometry(1,0);
  return lit(quad,white,.19);
}

export class PartnerKit {
  private readonly instanceMaterial=new T.MeshBasicMaterial({vertexColors:true});
  private readonly gloves;
  private readonly blades;
  private readonly beads;
  private readonly tips;
  private readonly bits;
  private readonly bars;
  private readonly groups;
  private readonly pose=new T.Object3D();
  private readonly delta=new T.Vector3();
  private readonly side=new T.Vector3();
  private readonly color=new T.Color();
  private readonly point=new T.Vector3();
  private readonly deck:T.Mesh;
  constructor(stage:T.Group,private readonly figure:Figure){
    const deck=this.deck=new T.Mesh(podium(!!figure.lane),this.instanceMaterial);deck.name='partner-podium';stage.add(deck);
    const batch=(name:string,g:T.BufferGeometry,n:number)=>{
      const b=instances(g,this.instanceMaterial,n,stage);b.name='partner-'+name;
      b.setColorAt(0,white);b.instanceColor!.setUsage(T.DynamicDrawUsage);return b;
    };
    this.gloves=batch('gloves',mitt(),2);
    this.blades=batch('lightsticks',baton(),2);
    this.beads=batch('notes',pad(),32);
    this.tips=batch('directions',tip(),32);
    this.bits=batch('sparks',sparkle(),96);
    this.bars=batch('movement',lit(new T.BoxGeometry()),8);
    this.groups=[this.gloves,this.blades,this.beads,this.tips,this.bits,this.bars];
  }
  dispose(){
    this.deck.removeFromParent();this.deck.geometry.dispose();
    for(const g of this.groups){g.removeFromParent();g.geometry.dispose();g.dispose();}
    this.instanceMaterial.dispose();
  }
  private add(mesh:T.InstancedMesh,color:T.Color){
    const i=mesh.count;
    if(i>=mesh.instanceMatrix.count)return;
    this.pose.updateMatrix();mesh.setMatrixAt(i,this.pose.matrix);mesh.setColorAt(i,color);mesh.count++;
  }
  private hand(track:PartnerTrack,s:1|-1,sword:boolean){
    const rig=this.figure;
    const arm=s===1?track.left:track.right,pose=this.pose;
    const color=this.color.copy(s===1?mint:coral).lerp(white,track.impact*arm.force*.37);
    pose.position.copy(rig.wrist(s));
    const p=arm.drive;
    if(sword)pose.rotation.set(0,s*.14,s<0?Math.PI:0,'XYZ');
    else pose.rotation.set(p.pitch,p.yaw-.20*s*(1-p.reach),p.roll+(s<0?Math.PI:0),'YXZ');
    pose.scale.setScalar(sword?.84:rig.fist?.86:1);
    // A figure with real fingers wears the mitt along her own fist, and holds the lightstick in it.
    if(rig.fist)rig.fist(s,pose.quaternion,pose.position,sword);
    if(!sword||!rig.fist)this.add(this.gloves,color);
    if(sword){
      if(!rig.fist){pose.position.z+=.045;pose.position.x+=s*.007;}
      this.fitted(arm.tip,true);this.delta.copy(this.point);this.delta.y+=rig.heightOffset;
      this.delta.sub(pose.position).normalize();
      pose.quaternion.setFromUnitVectors(yAxis,this.delta);pose.scale.setScalar(1);
      this.add(this.blades,color);
    }
  }
  /** A point of the track on the body of this figure. */
  private fitted(p:T.Vector3,sword:boolean){this.point.copy(p);this.figure.fit?.(this.point,sword);return this.point;}
  private streak(track:PartnerTrack,s:1|-1){
    const rig=this.figure;
    const arm=s===1?track.left:track.right;
    if(!arm.trail)return;
    const {pose,delta,side}=this;
    const start=this.fitted(arm.trailStart,false);
    delta.subVectors(rig.wrist(s),start);
    delta.y-=rig.heightOffset;delta.x-=.067*track.shift;
    const length=delta.length();
    if(length<.034)return;
    delta.multiplyScalar(1/length);
    side.set(0,delta.z,-delta.y);
    if(side.lengthSq()<.12)side.set(delta.z,0,-delta.x);
    side.normalize();
    const f=arm.trail*ease((length-.034)/.07);
    const color=this.color.copy(s===1?mint:coral).lerp(white,.36);
    pose.quaternion.setFromUnitVectors(yAxis,delta);
    for(let sign=-1;sign<=1;sign+=2){
      pose.position.copy(rig.wrist(s)).addScaledVector(delta,-length*.56).addScaledVector(side,sign*.041);
      pose.position.z+=.034;
      pose.scale.set(.008*f,length*(sign===1?.53:.38)*f,.008*f);
      this.add(this.bits,color);
    }
  }
  private cue(c:Cue,time:number,sword:boolean){
    // Without a lane the marker shows up where the fist will be, just before it arrives.
    const rig=this.figure,lead=rig.lane?LEAD:NEAR,n=c.note,until=c.t-time,progress=until/lead;
    if(progress>1)return;
    const {pose}=this;
    const point=this.fitted(c.point,sword);
    pose.position.copy(point);
    const hand=n.k==='punch'||n.k==='slash';
    if(hand)pose.position.y+=rig.heightOffset;
    const color=hand?n.hand==='L'?mint:coral:gold;
    pose.position.z+=Math.max(0,progress)*(rig.lane?stageEnd-c.point.z:.26);
    pose.quaternion.identity();
    if(until>=0){
      const show=ease((1-progress)/.20);
      const scale=show*(1-.34*progress);
      if(hand||n.k==='guard'){
        pose.scale.setScalar((n.k==='guard'?.066:.054)*scale);
        this.add(this.beads,color);
        if(hand&&n.dir!=='any'&&n.dir!=='F'){
          pose.rotation.z=Math.atan2(-c.axis.x,c.axis.y);
          this.add(this.tips,color);
        }
      }else if(rig.lane){
        const wall=n.k==='step';
        if(wall)pose.position.x=n.side==='L'?-.238:.238;
        pose.scale.set(wall?.04:.57,wall?.68:.03,.026).multiplyScalar(show);
        pose.rotation.z=n.k==='weave'?(n.dir==='LR'?-.30:.30):0;
        this.add(this.bars,gold);
      }
      return;
    }
    // No score, physics, audio or haptic events. The song clock also drives the burst.
    const t=Math.min(1,-until/BURST),reach=.044+.10*(1-(1-t)**3);
    const w=this.color.copy(color).lerp(white,.88-.53*t);
    for(let i=0;i<6;i++){
      const a=TAU*i/6+c.index*1.81,dist=reach*(i%2?.90:1.12);
      pose.position.copy(point);
      if(hand)pose.position.y+=rig.heightOffset;
      pose.position.x+=dist*Math.sin(a);
      pose.position.y+=dist*Math.cos(a)-.04*t*t;
      pose.position.z+=dist*.43*Math.cos(3*a);
      pose.rotation.set(0,0,-a);
      pose.scale.set(.016,.039,.016).multiplyScalar(1-t);
      this.add(this.bits,w);
    }
  }
  update(track:PartnerTrack,time:number){
    for(const g of this.groups)g.count=0;
    const sword=track.chart.mode==='sword';
    this.hand(track,1,sword);this.hand(track,-1,sword);
    for(let i=track.first;i<track.end;i++)this.cue(track.cues[i],time,sword);
    if(!sword){this.streak(track,1);this.streak(track,-1);}
    for(const g of this.groups){
      g.visible=g.count>0;
      if(g.visible){g.instanceMatrix.needsUpdate=true;g.instanceColor!.needsUpdate=true;}
    }
  }
}
