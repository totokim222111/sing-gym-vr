import * as T from 'three';

/** Submit real material and instancing variants and upload their buffers outside the XR view. */
export function* warmModeMeshes(renderer: T.WebGLRenderer, scene: T.Scene, roots: readonly T.Object3D[]) {
  const meshes: T.Mesh[] = [];
  for (const root of roots) root.traverse(node => {
    if (node instanceof T.Mesh && node.geometry.hasAttribute('position')) meshes.push(node);
  });
  const scratch = new T.Scene();
  scratch.matrixWorldAutoUpdate = false;
  scratch.fog = scene.fog;
  scratch.environment = scene.environment;
  scratch.userData = scene.userData;
  const camera = new T.PerspectiveCamera(65,1,.01,10);
  camera.position.z = 2;
  // Three uses the display color space for XR framebuffers, as it does for the canvas.
  const target = Object.assign(new T.WebGLRenderTarget(4,4,{
    colorSpace:T.SRGBColorSpace,samples:renderer.getContext().getContextAttributes()?.antialias?4:0,
  }),{isXRRenderTarget:true});
  const parallel = renderer.extensions.has('KHR_parallel_shader_compile');
  function offscreen<TValue>(mesh: T.Mesh, work: () => TValue): TValue {
    const previous = renderer.getRenderTarget();
    const xr = renderer.xr.enabled, tone = renderer.toneMapping;
    const children = mesh.children, visible = mesh.visible, culling = mesh.frustumCulled;
    scratch.children.push(mesh);
    mesh.children = [];
    mesh.visible = true;
    mesh.frustumCulled = false;
    camera.layers.mask = mesh.layers.mask;
    renderer.xr.enabled = false;
    renderer.toneMapping = mesh.layers.isEnabled(4) ? T.ACESFilmicToneMapping : T.NoToneMapping;
    renderer.setRenderTarget(target);
    try { return work(); }
    finally {
      renderer.setRenderTarget(previous);
      renderer.toneMapping = tone;
      renderer.xr.enabled = xr;
      mesh.children = children;
      mesh.visible = visible;
      mesh.frustumCulled = culling;
      scratch.children.length = 0;
    }
  }
  try {
    const shaders:Promise<unknown>[]=[];
    for(const mesh of meshes){
      if(parallel){
        const linked=offscreen(mesh,()=>renderer.compileAsync(mesh,camera,scratch));
        shaders.push(linked);
        void linked.catch(()=>{});
      }else offscreen(mesh,()=>renderer.compile(mesh,camera,scratch));
      yield;
    }
    if(shaders.length)yield Promise.all(shaders);
    const primed = new Set<T.Material>();
    for (const mesh of meshes) {
      const { start, count } = mesh.geometry.drawRange;
      const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      const firstDraw = materials.some(material=>!primed.has(material));
      const instances = mesh instanceof T.InstancedMesh ? mesh.count : undefined;
      // A zero-count submission uploads buffers but can leave the driver's first draw work pending.
      mesh.geometry.setDrawRange(0,firstDraw?3:0);
      if(mesh instanceof T.InstancedMesh&&instances===0)mesh.count=1;
      try { offscreen(mesh, () => renderer.render(scratch,camera)); }
      finally {
        mesh.geometry.setDrawRange(start,count);
        if(mesh instanceof T.InstancedMesh&&instances!==undefined)mesh.count=instances;
      }
      for(const material of materials)primed.add(material);
      yield;
    }
  } finally { target.dispose(); }
}
