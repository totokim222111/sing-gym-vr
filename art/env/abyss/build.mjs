import {writeLibrary} from '../model-kit.mjs';
const steel=['#778c98',.38],steelEdge=['#a6b8bf',.29],blue=['#395265',.48],seal=['#293640',.65];
const linearLight=['#c2e0fb',.27,.91];
function hoop(m,inner,outer,depth,z,paint,start=0,end=Math.PI){
  const pts=[],n=m.far?18:32;
  for(let j=0;j<=n;j++){
    const a=start+j*(end-start)/n;pts.push([inner*Math.cos(a),1.48+inner*Math.sin(a)]);
  }
  for(let j=n;j>=0;j--){
    const a=start+j*(end-start)/n;pts.push([outer*Math.cos(a),1.48+outer*Math.sin(a)]);
  }
  // The rolling mill leaves narrow highlighted flanges, broader shadowed web between.
  m.profile(pts,depth,[0,0,z],paint,0);
}
function rib(m){
  hoop(m,4.72,5.09,.32,0,blue);
  for(const z of [-.19,.19])hoop(m,4.63,5.12,.07,z,steel);
  hoop(m,4.55,4.69,.098,.123,seal);
  hoop(m,4.558,4.608,.035,.183,linearLight,.145,Math.PI-.145);
  for(const s of [-1,1]){
    m.plate(.54,1.58,.35,[s*4.89,.79,0],blue,.072);
    m.plate(.36,1.27,.067,[s*4.89,.84,.183],steel,.039);
    m.plate(.20,.95,.037,[s*4.89,.84,.217],seal,.018);
    m.plate(.64,.19,.51,[s*4.86,.12,0],seal,.045);
    if(!m.far)for(const x of [-.105,.105])for(const y of [.33,1.34]){
      m.rod([s*4.89+x,y,.216],[s*4.89+x,y,.24],.034,.034,steelEdge,6);
    }
    if(!m.far)for(let j=0;j<5;j++){
      const theta=.24+j*.247,px=s*4.87*Math.cos(theta),py=1.48+4.87*Math.sin(theta);
      m.rod([px,py,.224],[px,py,.257],.047,.038,steelEdge,6);
    }
  }
}
function conduit(m){
  hoop(m,4.79,5.16,.35,0,blue);
  hoop(m,4.68,4.79,.062,.18,steel);
  for(const z of [-.19,.24])hoop(m,4.92,5.04,.065,z,steelEdge,.11,Math.PI-.11);
  for(const s of [-1,1]){
    m.plate(.40,1.48,.38,[s*4.91,.74,0],seal,.054);
    for(const z of [-.24,.26]){
      m.rod([s*5.02,.16,z],[s*5.02,1.84,z],.082,.082,steel,8);
      m.plate(.30,.096,.15,[s*5.02,.75,z],blue,.035);
    }
    m.plate(.56,.22,.61,[s*4.91,.16,0],blue,.047);
  }
}
function service(m){
  hoop(m,4.61,5.15,.45,0,seal);
  hoop(m,4.63,4.83,.083,.231,steel,.19,Math.PI-.19);
  for(const s of [-1,1]){
    m.plate(.61,1.84,.50,[s*4.87,.91,0],blue,.083);
    m.plate(.53,.66,.055,[s*4.87,1.06,.262],steel,.047);
    m.plate(.35,.46,.030,[s*4.87,1.06,.296],seal,.027);
    m.plate(.11,.16,.032,[s*4.87,1.52,.265],['#c4ad79',.42,.39],.014);
    if(!m.far)for(const y of [.83,1.29])m.rod([s*4.87-.19,y,.273],[s*4.87-.19,y,.307],.035,.035,steelEdge,6);
  }
}
function sill(m){
  m.plate(.39,.20,5.95,[0,.06,0],seal,.043);
  m.plate(.31,.087,5.95,[.047,.174,0],steel,.016);
  m.plate(.085,.034,5.91,[.15,.225,0],steelEdge,.006);
}
function pressureDoor(m){
  m.turn([[3.5,-.30],[3.51,.25],[3.16,.31],[3.01,.25],[2.92,.17],[0,.17]],[0,1.78,0],blue,40,[Math.PI/2,0,0]);
  m.plate(2.82,3.8,.28,[0,1.69,.20],seal,.56);
  for(const s of [-1,1]){
    m.plate(1.32,3.55,.20,[s*.68,1.68,.41],steel,.28);
    m.plate(.52,.43,.033,[s*.68,2.11,.53],seal,.095);
    m.plate(.39,.29,.032,[s*.68,2.11,.554],['#526f7e',.23],.067);
  }
}
function scree(m){
  const limestone=['#aca995',.94],dark=['#615e59',.92];
  m.turn([[.64,0],[.63,.13],[.38,.42],[.12,.47],[0,.47]],[0,.01,0],limestone,7,[.07,.28,.13]);
  m.turn([[.45,0],[.37,.21],[.16,.27],[0,.26]],[.55,0,-.17],dark,6,[0,.0,-.12]);
}
function fan(m){
  const branch=['#7a5d82',.89],tip=['#a89a9e',.87];
  const count=m.far?4:7;
  m.rod([0,0,0],[0,.51,0],.065,.024,branch,6);
  for(let i=0;i<count;i++){
    const t=(i+.5)/count*2-1,x=t*.79,y=.96+(1-t*t)*.61;
    m.rod([0,.25,0],[x*.68,y*.66,.03*i],.038,.020,branch,5);
    m.rod([x*.68,y*.66,.03*i],[x,y,.035*i],.023,.011,tip,5);
    m.rod([x*.68,y*.66,.03*i],[x-.19,y*.84,-.024*i],.021,.010,branch,5);
  }
}
function anemones(m){
  const stem=['#8d805a',.89],tip=['#b6a36f',.91];
  for(let j=0;j<3;j++){
    const x=(j-1)*.35,z=.20*Math.sin(j*2),y=.21+j*.092;
    m.rod([x,0,z],[x,y,z],.105,.080,stem,7);
    for(let i=0;i<(m.far?4:7);i++){
      const a=i*2.39996,dx=.11*Math.cos(a),dz=.11*Math.sin(a);
      m.rod([x+dx*.51,y-.02,z+dz*.51],[x+dx*1.53,y+.07+i*.009,z+dz*1.53],.026,.014,tip,5);
    }
  }
}
await writeLibrary('abyss',{rib,conduit,service,sill,pressureDoor,scree,fan,anemones});
