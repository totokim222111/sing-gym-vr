// RGBA8 plus mipmaps, decimal MB. Raise only the venues whose measured
// background allocation exceeds the original budget.
const limits:Readonly<Record<string,number>>={
  autumn:43,blossom:35,clockwork:33,coast:39,geode:44,horizon:42,
  inverted:65,isles:58,lake:41,threemoons:38,
};
export function environmentTextureLimit(id:string){
  return (limits[id]??32)*1_000_000;
}
