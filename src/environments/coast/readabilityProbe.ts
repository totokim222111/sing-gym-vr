import * as T from 'three';

/** Viewer-only transient QA sample; never added by the environment factory. */
export function addReadabilityProbe(scene:T.Scene){
  const root=new T.Group(),geometry=new T.SphereGeometry(.16,24,16);
  const materials=['#3fd6b0','#ff7a59','#ffd66b'].map(color=>new T.MeshToonMaterial({color}));
  for(let depth=0;depth<3;depth++)for(let color=0;color<3;color++){
    const orb=new T.Mesh(geometry,materials[color]);orb.position.set((color-1)*.44,1.15+depth*.45,-5-depth*6);root.add(orb);
  }
  scene.add(root);return ()=>{root.removeFromParent();geometry.dispose();for(const m of materials)m.dispose();};
}
