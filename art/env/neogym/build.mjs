import * as T from 'three';
import {writeLibrary} from '../model-kit.mjs';
const alloy=['#a8b2b4',.32],frame=['#47535b',.44],rubber=['#262c32',.68],seam=['#6c6257',.6],leather=['#654d3e',.64],brass=['#9c8767',.39],glass=['#72a1ab',.22,.22];
function rack(m){
  for(const x of [-.91,.91]){
    m.plate(.27,.09,1.08,[x,.06,0],rubber);
    m.rod([x,.09,.43],[x,1.18,-.32],.08,.064,frame);
    m.rod([x,.09,-.43],[x,1.18,-.32],.07,.056,alloy);
  }
  for(const [y,z] of [[.46,.18],[1.03,-.24]]){
    m.plate(2.12,.105,.38,[0,y,z],frame);
    for(const x of [-.75,-.25,.25,.75]){
      m.rod([x,y+.15,z-.23],[x,y+.15,z+.23],.046,.046,alloy);
      for(const s of [-1,1]){
        m.turn([[.08,0],[.155,.02],[.168,.06],[.168,.13],[.145,.15],[.02,.15]],[x,y+.153,z+.15*s],rubber,8,[s*Math.PI/2,0,0]);
      }
    }
  }
}
function bag(m){
  m.turn([[.04,0],[.27,.03],[.365,.145],[.38,.31],[.38,1.22],[.36,1.41],[.28,1.52],[.14,1.55]],[0,.61,0],leather,18);
  for(const y of [.78,1.88])m.turn([[.361,0],[.379,.012],[.381,.039],[.368,.051]],[0,y,0],seam,18);
  for(const x of [-.22,.22])for(const z of [-.15,.15])m.rod([x,2.10,z],[0,2.69,0],.024,.016,frame,5);
  m.rod([0,2.65,0],[0,4.53,0],.025,.025,alloy);
  m.plate(.49,.10,.40,[0,4.53,0],frame);
}
function rower(m){
  for(const z of [-.94,1.15])m.rod([-.38,.09,z],[.38,.09,z],.084,.084,rubber);
  m.plate(.14,.14,2.35,[0,.29,.08],alloy);
  m.plate(.42,.105,.36,[0,.415,.64],rubber,.07);
  for(const s of [-1,1]){
    m.rod([s*.31,.08,-.95],[s*.15,.76,-.77],.058,.046,frame);
    m.plate(.19,.08,.41,[s*.20,.37,-.28],rubber,.04,[.49,0,0]);
  }
  const axis=[0,0,Math.PI/2];
  m.turn([[.14,0],[.31,.025],[.36,.077],[.36,.24],[.29,.29],[.022,.306]],[.15,.78,-.82],frame,20,axis);
  for(const s of [-1,1]){
    m.turn([[.26,0],[.305,.014],[.33,.02]],[s*.15,.78,-.82],alloy,20,axis);
    if(!m.far)for(let i=0;i<9;i++){
      const a=i*.698;m.rod([s*.164,.78,-.82],[s*.164,.78+.25*Math.cos(a),-.82+.25*Math.sin(a)],.016,.012,alloy,5);
    }
  }
  m.rod([0,.88,-.78],[0,1.19,-.69],.036,.024,alloy);
  m.plate(.25,.16,.055,[0,1.23,-.69],rubber,.024,[-.23,0,0]);
}
function console(m){
  m.turn([[.37,0],[.38,.07],[.31,.12],[.13,.16],[.10,1.14],[.17,1.21]],[0,0,0],frame);
  m.plate(.47,.60,.065,[0,1.46,0],alloy,.06,[-.24,0,0]);
  m.plate(.407,.511,.031,[0,1.47,.045],glass,.045,[-.24,0,0]);
  for(const [x,y,w] of [[-.08,1.49,.14],[.045,1.39,.17],[-.04,1.57,.21]])m.plate(w,.014,.018,[x,y,.10],alloy,.004);
}
function planter(m){
  m.turn([[.31,0],[.36,.04],[.44,.51],[.43,.56],[.35,.57]],[0,0,0],alloy,16);
  for(let i=0;i<15;i++){
    const a=i*2.399,t=.46+(i%5)*.15;
    const g=new T.BufferGeometry(),p=[[0,.51,0],[.10,.51+t*.65,.16],[-.09,.51+t*.68,.16],[0,.51+t*.78,.29],[0,.51+t,.47]];
    g.setAttribute('position',new T.Float32BufferAttribute(p.flat(),3));g.setIndex([0,1,3,0,3,2,2,3,4,3,1,4,3,1,0,2,3,0,4,3,2,4,1,3]);g.computeVertexNormals();g.setAttribute('uv',new T.BufferAttribute(new Float32Array(10),2));
    m.part(g,[['#566e52','#70835f','#455e4a'][i%3],.91],[0,0,0],[0,a,0]);
  }
}
function haunch(m){
  const section=[[-.21,0],[.23,0],[.24,1.16],[1.27,2.12],[2.35,2.32],[2.35,2.54],[1.08,2.47],[-.21,1.38]];
  m.profile(section,.37,[0,0,0],frame,.041);
  for(const z of [-.203,.203]){
    m.profile([[.04,1.20],[.17,1.09],[1.25,2.22],[2.14,2.36],[1.12,2.32]],.035,[0,0,z],alloy,.014);
    m.rod([.07,.37,z],[.07,1.04,z],.026,.026,brass,6);
  }
}
await writeLibrary('neogym',{rack,bag,rower,console,planter,haunch});
