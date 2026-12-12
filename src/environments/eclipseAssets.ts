// Pick once so venue prefetch and the renderer always agree. Standalone headsets
// keep the 4K strips even when the compositor exposes a high resolution panel.
const large=typeof window!=='undefined'&&window.innerWidth>2048&&
  !/OculusBrowser|Quest|Mobile|Android/i.test(navigator.userAgent);
const source=(key:string)=>'environments/eclipse/'+key+(large?'-hires':'')+'.webp';
export const eclipseFiles={
  sky:source('firmament'),city:source('shoreline'),probe:'environments/eclipse/probe.png',
};
