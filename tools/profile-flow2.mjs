/** V8 sampled stacks on the XR page, grouped by the actual state-change timestamps. */
export async function startFlowProfile(page){
  const client=await page.context().newCDPSession(page);
  await client.send('Profiler.enable');
  await client.send('Profiler.start');
  const origin=await page.evaluate(()=>performance.now());
  return async()=>{
    const {profile}=await client.send('Profiler.stop');
    const history=await page.evaluate(()=>window.flowHistory);
    const nodes=new Map(profile.nodes.map(node=>[node.id,node])),parents=new Map();
    for(const node of profile.nodes)for(const child of node.children??[])parents.set(child,node.id);
    const groups=new Map();
    let time=origin,index=0,state='landing';
    for(const [i,id] of profile.samples.entries()){
      const elapsed=profile.timeDeltas[i]/1000;time+=elapsed;
      while(index<history.length&&history[index].time<=time)state=history[index++].state;
      if(nodes.get(id)?.callFrame.functionName==='(idle)')continue;
      const stack=[];
      for(let at=id;nodes.has(at)&&stack.length<5;at=parents.get(at)){
        const f=nodes.get(at).callFrame;
        stack.push((f.functionName||'<module>')+' '+(f.url?.split('/').pop()?.split('?')[0]||''));
      }
      if(!groups.has(state))groups.set(state,new Map());
      const totals=groups.get(state),label=stack.join(' ← ');
      totals.set(label,(totals.get(label)||0)+elapsed);
    }
    await client.detach();
    return Object.fromEntries([...groups].map(([phase,totals])=>[phase,[...totals].sort((a,b)=>b[1]-a[1]).slice(0,18).map(([name,ms])=>({name,ms:Math.round(ms)}))]));
  };
}
