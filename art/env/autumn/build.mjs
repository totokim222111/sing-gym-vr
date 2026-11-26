import {writeLibrary} from '../model-kit.mjs';
const oak=['#75523b',.82],end=['#96764f',.77],iron=['#43413a',.53],stone=['#939086',.88],moss=['#707261',.93],paper=['#bfaa79',.76,.09],rope=['#a89570',.97];
function lantern(m){
  m.turn([[.02,0],[.43,.01],[.46,.12],[.42,.19],[.28,.22],[.22,.31],[.21,.39],[.15,.44],[.14,.82],[.19,.86],[.20,.93],[.34,1.01],[.35,1.08],[.22,1.13]],[0,0,0],stone,12);
  m.turn([[.19,0],[.19,.34]],[0,1.12,0],paper,4,[0,Math.PI/4,0]);
  if(!m.far)for(const z of [-.148,.148]){
    for(const y of [1.19,1.40])m.plate(.29,.023,.027,[0,y,z],oak,.004);
    for(const x of [-.048,.048])m.plate(.011,.29,.025,[x,1.29,z],oak,.003);
  }
  for(const x of [-.15,.15])for(const z of [-.15,.15])m.rod([x,1.10,z],[x,1.49,z],.05,.048,moss,6);
  m.turn([[.02,0],[.41,.01],[.44,.06],[.33,.105],[.26,.16],[.17,.29],[.13,.31],[.11,.37],[.04,.39]],[0,1.45,0],moss,8);
  m.turn([[.06,0],[.12,.06],[.13,.13],[.08,.21],[.02,.30]],[0,1.81,0],stone,10);
}
function bench(m){
  for(const z of [-.73,.73]){
    for(const x of [-.21,.21])m.rod([x*1.42,.015,z],[x,.44,z],.057,.047,iron);
    m.rod([.23,.39,z],[.38,.95,z],.046,.039,iron);
    m.plate(.66,.08,.096,[0,.40,z],iron);
  }
  for(const x of [-.24,-.08,.08,.24])m.plate(.14,.068,1.96,[x,.48,0],oak,.018);
  for(const y of [.72,.89])m.plate(.07,.133,1.96,[.28+(y-.7)*.27,y,0],end,.027,[0,0,-.18]);
}
function sign(m){
  m.rod([0,0,0],[.025,1.78,0],.115,.085,oak,10);
  for(const [y,s] of [[1.39,1],[1.67,-1]]){
    m.profile([[-.47,-.098],[.34,-.098],[.49,0],[.34,.10],[-.47,.10]],.085,[s*.18,y,.12],end,.012,[0,s<0?Math.PI:0,0]);
    if(!m.far){
      m.plate(.19,.018,.019,[s*.23,y,.174],oak,.004);
      for(const k of [-1,1])m.rod([s*.33,y,.18],[s*.275,y+k*.036,.18],.012,.012,oak,5);
    }
  }
}
function fence(m){
  for(const z of [-2.75,0]){
    m.rod([0,.01,z],[.012,.88,z],.080,.066,oak,9);
    m.turn([[.075,0],[.077,.09],[.072,.11]],[.01,.65,z],rope,9);
  }
  for(const start of [-2.75,0])for(let i=0;i<4;i++){
    const a=i/4,b=(i+1)/4, sag=t=>.72-.13*Math.sin(t*Math.PI);
    m.rod([.01,sag(a),start+a*2.75],[.01,sag(b),start+b*2.75],.023,.023,rope,6);
  }
}
function footbridge(m){
  const deckHeight=t=>.14+.62*Math.sin(t*Math.PI);
  const plank=['#a98259',.78];
  for(const s of [-1,1]){
    const x=s*2.09;
    for(let i=0;i<7;i++){
      const z=-4.65+i*1.55,y=deckHeight(i/6);
      m.plate(.21,1.94,.23,[x,y+.10,z],oak,.042);
      m.plate(.29,.11,.30,[x,y+1.09,z],plank,.030);
      if(i===6)continue;
      const next=deckHeight((i+1)/6);
      for(const [offset,width] of [[.94,.093],[.46,.059],[-.16,.145]]){
        m.rod([x,y+offset,z],[x,next+offset,z+1.55],width,width,offset<0?oak:plank,6);
      }
      m.rod([x,y-.15,z],[x,next+.43,z+1.55],.048,.048,oak,6);
    }
  }
  for(let i=0;i<27;i++)m.plate(4.46,.14,.34,[0,deckHeight(i/26),-4.65+i*9.3/26],i%5===0?end:plank,.025);
}
await writeLibrary('autumn',{lantern,bench,sign,fence,footbridge});
