import * as T from 'three';
import {writeLibrary} from '../model-kit.mjs';

const brass=['#b58140',.30],polish=['#e1bb75',.17],patina=['#42665a',.64],iron=['#393738',.59];
const stone=['#d4c4a5',.92],shade=['#9f9886',.92],leaf=['#526047',.95],lampGlass=['#ffd18b',.45,1];
function ring(m,r,t,z,paint){
  m.part(new T.TorusGeometry(r,t,m.far?4:6,m.far?36:48),paint,[0,0,z]);
}
function dial(m){
  m.part(new T.CylinderGeometry(1,1,.13,64).rotateX(Math.PI/2),brass);
  m.part(new T.CylinderGeometry(.92,.92,.08,48).rotateX(Math.PI/2),stone,[0,0,.073]);
  ring(m,.965,.032,.093,polish);ring(m,.69,.019,.115,brass);ring(m,.46,.010,.117,brass);
  for(let i=0;i<60;i++){
    const a=i*2*Math.PI/60,major=i%5===0,r=major?.80:.884;
    m.part(new T.BoxGeometry(major?.025:.010,major?.084:.042,.008),major?iron:brass,
      [r*Math.sin(a),r*Math.cos(a),.122],[0,0,-a]);
  }
  const numerals=['XII','I','II','III','IV','V','VI','VII','VIII','IX','X','XI'];
  const strokes={I:[[0,0,0,.105]],V:[[-.021,.105,0,0],[0,0,.021,.105]],X:[[-.022,0,.022,.105],[-.022,.105,.022,0]]};
  for(const [i,numeral] of numerals.entries()){
    const a=i*Math.PI/6,cs=Math.cos(a),sn=Math.sin(a);
    for(const [j,glyph] of [...numeral].entries()){
      const letter=(j-(numeral.length-1)/2)*.054;
      for(const [x1,y1,x2,y2] of strokes[glyph]){
        const x=letter+(x1+x2)/2,y=.645+(y1+y2)/2;
        m.part(new T.BoxGeometry(.013,Math.hypot(x2-x1,y2-y1),.009),iron,
          [cs*x+sn*y,-sn*x+cs*y,.121],[0,0,-a-Math.atan2(x2-x1,y2-y1)]);
      }
    }
  }
  m.turn([[.11,0],[.088,.054],[.039,.10]],[0,0,.12],polish,12,[Math.PI/2,0,0]);
}
function cog(m,teeth,spokes){
  const outline=new T.Shape();
  for(let tooth=0;tooth<teeth;tooth++)for(const [phase,radius] of [[0,.915],[.16,.915],[.29,1],[.62,1],[.76,.915]]){
    const a=(tooth+phase)*Math.PI*2/teeth,x=Math.cos(a)*radius,y=Math.sin(a)*radius;
    if(!tooth&&!phase)outline.moveTo(x,y);else outline.lineTo(x,y);
  }
  outline.closePath();
  const hole=new T.Path();hole.absarc(0,0,.762,0,2*Math.PI,true);outline.holes.push(hole);
  const g=new T.ExtrudeGeometry(outline,{depth:.115,curveSegments:24,bevelEnabled:!m.far,bevelSegments:1,bevelSize:.009,bevelThickness:.009});
  m.part(g.translate(0,0,-.058),brass);
  ring(m,.788,.023,.052,iron);ring(m,.829,.013,.066,polish);ring(m,.874,.012,.068,brass);
  for(let i=0;i<teeth;i++){
    const a=(i+.457)*2*Math.PI/teeth;
    m.part(new T.BoxGeometry(.034,.84*Math.PI/teeth,.102),polish,
      [.986*Math.cos(a),.986*Math.sin(a),.004],[0,0,a]);
  }
  for(let i=0;i<spokes;i++){
    const a=i*Math.PI*2/spokes;
    const points=[[-.19,.10],[.12,.10],[.054,.38],[.09,.65],[.15,.77],[-.11,.78],[-.035,.61],[-.045,.39]];
    m.profile(points,.10,[0,0,0],brass,.014,[0,0,a]);
    // Raised, round moulding down the cast arm, with a separate recessed web.
    for(const face of [-1,1]){
      m.part(new T.CylinderGeometry(.035,.055,.56,6).scale(1,1,.57),brass,
        [-.45*Math.sin(a),.45*Math.cos(a),face*.053],[0,0,a]);
    }
    const x=.837*Math.sin(a),y=.837*Math.cos(a);
    m.part(new T.CylinderGeometry(.022,.025,.019,6).rotateX(Math.PI/2),iron,[x,y,.078]);
  }
  ring(m,.153,.048,.031,polish);
  m.rod([0,0,-.55],[0,0,.28],.109,.12,iron,10);
  m.rod([0,0,-.34],[0,0,-.19],.24,.22,iron,12);
  m.rod([0,0,.14],[0,0,.24],.198,.190,brass,12);
  m.rod([0,0,.24],[0,0,.52],.115,.099,iron,9);
  m.rod([0,0,.45],[0,0,.53],.128,.12,polish,9);
  m.rod([0,0,.53],[.024,.013,.86],.080,.071,brass,8);
  m.part(new T.BoxGeometry(.045,.041,.27),iron,[.069,.008,.73]);
  m.rod([0,0,-.35],[.21,-.41,-.47],.10,.068,iron,8);
  m.plate(.23,.14,.27,[.21,-.41,-.47],iron,.026);
  m.profile([[-.11,-.07],[.09,-.085],[.12,.03],[.019,.13],[-.10,.05]],.18,[.022,.025,-.57],iron,.008);
}
function pendulum(m){
  m.rod([0,0,0],[0,-8,0],.075,.105,brass);
  m.rod([-.13,-.3,0],[-.13,-7.9,0],.031,.043,polish);
  m.part(new T.SphereGeometry(1,24,12).scale(.92,1.20,.33),brass,[0,-8.08,0]);
  m.part(new T.TorusGeometry(.71,.037,5,32).scale(1,1.29,1),polish,[0,-8.08,.22]);
  m.part(new T.TorusGeometry(.43,.018,5,27).scale(1,1.24,1),iron,[0,-8.08,.305]);
  m.plate(.60,.24,.38,[0,-7.13,0],iron,.044);
  m.rod([-.37,-7.11,.12],[.37,-7.11,.12],.087,.087,polish,8);
  m.rod([0,-9.20,0],[0,-9.57,0],.18,.014,iron);
}
function rail(m){
  m.plate(.43,.17,3.94,[0,.085,0],shade,.042);
  m.plate(.47,.16,3.96,[0,1.06,0],stone,.052);
  const profile=m.far?[[.17,.17],[.09,.34],[.15,.56],[.08,.81],[.16,1.0]]:
    [[.16,.17],[.15,.26],[.087,.39],[.145,.57],[.13,.69],[.079,.80],[.09,.89],[.163,1.0]];
  for(const z of [-1.48,-.49,.49,1.48])m.turn(profile,[0,0,z],stone,7);
}
function urn(m){
  m.plate(.80,.12,.80,[0,.06,0],shade,.065);
  m.turn([[.34,.12],[.36,.21],[.22,.28],[.18,.48],[.29,.54],[.46,.62],[.53,.84],[.48,1.01],[.38,1.08],[.50,1.14],[.50,1.20],[.36,1.17],[.29,1.02]],[0,0,0],stone,20);
  for(const s of [-1,1])m.part(new T.TorusGeometry(.165,.044,5,14).scale(.81,1.48,1),brass,[s*.474,.95,0]);
}
function topiary(m){
  m.turn([[.50,0],[.51,.18],[.43,.23],[.48,.67],[.52,.69],[.52,.78]],[0,0,0],shade,12);
  m.rod([0,.70,0],[0,1.25,0],.10,.082,iron);
  m.turn([[.16,1.0],[.64,1.15],[.76,1.42],[.63,1.79],[.31,1.97],[.46,2.08],[.48,2.31],[.24,2.62],[.035,2.81]],[0,0,0],leaf,16);
}
function lamp(m,unlit=false){
  m.turn([[.31,0],[.32,.15],[.19,.24],[.15,.49],[.09,.62],[.071,2.45],[.17,2.52],[.19,2.59]],[0,0,0],patina,10);
  m.turn([[.14,2.59],[.22,2.95],[.25,3.04]],[0,0,0],unlit?['#766956',.48,.08]:lampGlass,6);
  for(let i=0;i<6;i++){const a=i*Math.PI/3;m.rod([.14*Math.cos(a),2.59,.14*Math.sin(a)],[.25*Math.cos(a),3.04,.25*Math.sin(a)],.022,.023,iron,5);}
  m.turn([[.28,3.02],[.28,3.10],[.16,3.19],[.06,3.28],[.02,3.40]],[0,0,0],brass,8);
}
function fountain(m){
  m.turn([[.01,.0],[2.15,.0],[2.26,.25],[2.19,.41],[2.26,.48],[2.10,.55],[1.88,.37],[1.62,.24],[.01,.23]],
    [0,0,0],['#c6b99c',.90],28);
  m.turn([[.56,.24],[.62,.32],[.29,.65],[.24,1.08],[.48,1.18],[.92,1.32],[.97,1.46],[.84,1.47],[.19,1.31],[.16,1.79],[.43,1.92],[.46,2.03],[.10,1.99],[.075,2.23]],[0,0,0],shade,24);
}
function stair(m){
  for(let i=0;i<22;i++)m.plate(1.86,.23,.58,[0,i*.255,-i*.565],i%4?stone:shade,.028);
}
function hourglass(m){
  for(const y of [0,4.85])m.turn([[1.18,y],[1.25,y+.14],[1.15,y+.28]],[0,0,0],brass,20);
  for(let i=0;i<4;i++){
    const a=(i+.25)*Math.PI/2,x=1.08*Math.cos(a),z=1.08*Math.sin(a);
    m.turn([[.14,.24],[.15,.42],[.11,.51],[.14,.64],[.087,.81],[.07,1.18],[.082,3.87],
      [.13,4.21],[.09,4.41],[.155,4.56],[.15,4.76],[.14,4.92]],[x,0,z],brass,11);
  }
  m.turn([[.01,.28],[.88,.28],[.61,.47],[.09,.90],[.01,.92]],[0,0,0],['#c99957',.88],18);
  for(let i=0;i<12;i++){
    const a=i*Math.PI/6,c=Math.cos(a),s=Math.sin(a);
    m.rod([c*.12,2.59,s*.12],[c*.94,4.05,s*.94],.028,.023,polish,5);
    m.rod([c*.94,4.05,s*.94],[c*.96,4.84,s*.96],.023,.023,polish,5);
    if(i%3===0)m.rod([c*.94,.28,s*.94],[c*.93,1.12,s*.93],.026,.021,patina,5);
  }
  m.turn([[.06,2.59],[.77,3.75],[.74,3.79],[.06,3.62]],[0,0,0],['#d9af72',.88],20);
}
await writeLibrary('clockwork',{wheel:m=>cog(m,28,7),pinion:m=>cog(m,18,5),pendulum,dial,rail,urn,topiary,
  lamp:m=>lamp(m),lampUnlit:m=>lamp(m,true),fountain,stair,hourglass});
