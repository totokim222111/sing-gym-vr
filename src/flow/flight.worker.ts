import { prepareLayout } from '../game/engine';
self.onmessage=({data})=>{
  const layout=prepareLayout(data.chart,data.profile,data.eye);
  const buffers:ArrayBuffer[]=[];
  for(const path of layout.paths)if(path)buffers.push(path.cumulative.buffer,path.tangents.buffer);
  self.postMessage(layout,{transfer:buffers});
};
