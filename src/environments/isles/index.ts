import type * as T from 'three';
import type { EnvironmentContext, EnvironmentSettings } from '../types';
import { assemble, birds, motion, optional, panorama, skyDome } from '../kit';
import {causeway,bridgeFloor} from './causeway';
import {islesMoon} from './cloudLight';
import {moonlitSky} from '../lake/moonlight';
import { asset, painting, panoramaLayout } from './painting';
import type { PaintingCache } from './painting';
import { cloudSea, sunShafts } from './cloudSea';
import { meadow } from './meadow';
import { waterfallMist } from './waterfallMist';

export const meta={id:'isles',thumb:'environments/isles/thumb.webp',title:'하늘섬',description:'바람에 흔들리는 깃발과 석등 사이로 떠 있는 구름 위의 돌다리'};
export const settings={
  laneContrast:1,exposure:.93,probe:'environments/isles/probe.png',
  lighting:{direction:[-.45,.78,-.35],key:'#fff1cb',sky:'#c3e3fa',ground:'#80958e',rim:'#a7edff',fog:'#9dc5d8',deck:{material:'hull',pigment:'#94907d',ring:'#a68f5d'}},
  lights:{direction:[-.45,.78,-.35],ambient:'#bdd8f3',tint:'#fffdf4'},
  fog:{color:'#9dc5d8',near:68,far:340},
  floor:bridgeFloor,
} satisfies EnvironmentSettings;

export function createEnvironment(context:EnvironmentContext) {
  const clock=motion(),sun=settings.lighting.direction;
  const paintings:PaintingCache=new Map();
  const backdrop=panorama({url:asset('daylight'),...panoramaLayout,top:'#1387eb',bottom:'#83b7dc',horizon:settings.lighting.fog},clock);
  const skyMaterial=(backdrop.object as T.Mesh<T.BufferGeometry,T.ShaderMaterial>).material;
  moonlitSky(skyMaterial,islesMoon,1.48);
  const dome=skyDome({top:'#1387eb',horizon:settings.lighting.fog,bottom:'#83b7dc',sunDirection:sun,sunColor:'#fff7dc',sunRadius:5,raySize:194},clock);
  moonlitSky((dome.object.children[0] as T.Mesh<T.BufferGeometry,T.ShaderMaterial>).material,islesMoon,1.48);
  return assemble(meta,context,settings,clock,[
    dome,
    backdrop,cloudSea(clock,backdrop),
    painting({name:'left-twin-waterfall-island',image:'left',x:-49,y:-3,z:-70,width:54,height:67,phase:.1,period:16,water:[.704,.052,.842,.045]},settings,clock,paintings),
    painting({name:'right-mountain-waterfall-island',image:'right',x:66,y:3,z:-78,width:80,height:73,phase:2.3,period:19,water:[.285,.06,0,0]},settings,clock,paintings),
    painting({name:'distant-five-island-archipelago',image:'far',x:0,y:20,z:-246,width:292,height:195,phase:4.1,period:14,haze:.08},settings,clock,paintings),
    painting({name:'rear-west-floating-island',image:'right',x:-88,y:2,z:104,width:70,height:64,phase:1.7,period:17,water:[.285,.06,0,0],haze:.13,flip:true},settings,clock,paintings),
    painting({name:'rear-east-floating-island',image:'left',x:81,y:-3,z:91,width:59,height:74,phase:4.7,period:12,water:[.704,.052,.842,.045],haze:.1,flip:true},settings,clock,paintings),
    painting({name:'rear-distant-archipelago',image:'far',x:-10,y:22,z:230,width:210,height:140,phase:5.2,period:18,flip:true},settings,clock,paintings),
    meadow(settings,clock),...causeway(settings,clock),
    birds({count:16,distance:42,altitude:14,spread:51,color:'#e8f7ff',seed:7},clock),
    birds({count:24,distance:145,altitude:34,spread:152,color:'#5a9fc2',seed:41},clock),
    optional(waterfallMist(clock)),optional(sunShafts(clock),'high'),
  ],{probe:'environments/isles/probe-night.png',direction:islesMoon});
}
