import type { PlayChart as Chart, Profile } from '../game/types';
import type { PreparedLayout } from '../game/engine';

/** One in-flight build and one immutable run layout. A retry only resets run statistics. */
export class FlightLoader {
  private worker?:Worker;
  private last?:{chart:Chart;key:string;layout:PreparedLayout};
  async prepare(chart:Chart,profile:Profile,eye:number,signal:AbortSignal){
    signal.throwIfAborted();
    const key=[eye,profile.height,profile.reach,profile.orbScale,profile.orbHeightCm,profile.orbSpeedMode,profile.orbSpeed,profile.duckDepth,profile.flightLead].join('/');
    if(this.last?.chart===chart&&this.last.key===key)return this.last.layout;
    const worker=this.worker??=new Worker(new URL('./flight.worker.ts',import.meta.url),{type:'module'});
    const layout=await new Promise<PreparedLayout>((resolve,reject)=>{
      const clean=()=>{signal.removeEventListener('abort',abort);worker.onmessage=null;worker.onerror=null;};
      const abort=()=>{clean();this.dispose();reject(signal.reason);};
      signal.addEventListener('abort',abort,{once:true});
      worker.onmessage=e=>{clean();resolve(e.data);};
      worker.onerror=e=>{clean();this.dispose();reject(Error(e.message));};
      worker.postMessage({chart,profile,eye});
    });
    this.last={chart,key,layout};return layout;
  }
  dispose(){this.worker?.terminate();this.worker=undefined;}
}
