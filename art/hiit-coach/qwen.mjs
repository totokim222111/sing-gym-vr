/** Convert both v21 game rigs, never the performance/prop model.
 * node art/hiit-coach/qwen.mjs <3d-models/qwen/v21> <staging-dir>
 * Vertex colours carry the sheet's paint. Keep skinning and the expressive face
 * separate so the GPU never has to morph the sleeves, hair or legs.
 */
import {readFile,mkdir} from 'node:fs/promises';
import {join} from 'node:path';
import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import sharp from 'sharp';
import {Document,NodeIO} from '@gltf-transform/core';
import {ALL_EXTENSIONS,EXTMeshoptCompression,EXTTextureWebP,KHRMeshQuantization} from '@gltf-transform/extensions';
import {MeshoptEncoder,MeshoptDecoder,MeshoptSimplifier as S} from 'meshoptimizer';

const [folder,out]=process.argv.slice(2);
await Promise.all([S.ready,MeshoptEncoder.ready,MeshoptDecoder.ready]);
S.useExperimentalFeatures=true;
const io=new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({'meshopt.encoder':MeshoptEncoder,'meshopt.decoder':MeshoptDecoder});
const morphs=['blinkL','blinkR','joyL','joyR','smile','aa','grin','browUp','catEye'];
const key=name=>name.replace(/^(hips|spine|chest|upperChest|neck|head)$/,n=>'J_Bip_C_'+n[0].toUpperCase()+n.slice(1))
  .replace(/^(Left|Right)(Shoulder|UpperArm|LowerArm|Hand|UpperLeg|LowerLeg|Foot|Toes)$/,(_,s,n)=>'J_Bip_'+s[0]+'_'+(n==='Toes'?'ToeBase':n));
const xyz=b=>new T.Vector3().setFromMatrixPosition(b);
const rot=b=>new T.Quaternion().setFromRotationMatrix(b);
const fit=n=>Math.round(n*100000)/100000;
const local=(frame,parent,i)=>frame[parent].clone().invert().multiply(frame[i]);

// All garment nodes in these files are in stage space. Sample the actual
// NeDO bake in a joint's local coordinates, never replay the source hips
// translation over the game's own steps. Use asymmetric motion to tell
// left/right folds apart, even when the reference squat is symmetric.
function response(g,bones,rest,centres){
  const actor=g.scene,mixer=new T.AnimationMixer(actor);
  function clip(name,times){
    const c=T.AnimationClip.findByName(g.animations,name),a=mixer.clipAction(c);
    a.play();
    const frames=times.map(t=>{
      mixer.setTime(c.duration*t);actor.updateMatrixWorld(true);
      return bones.map(b=>b.matrixWorld.clone());
    });
    a.stop();return frames;
  }
  const squat=clip('squat',Array.from({length:31},(_,i)=>i/60));
  const boxing=clip('boxing',Array.from({length:32},(_,i)=>i/32));
  const probes=[squat[0],squat[25],...clip('walk',[.1,.6]),...clip('knee',[.25,.75]),...boxing.filter((_,i)=>i%5===0)];
  const index=name=>bones.findIndex(b=>b.name===name);
  function byAngle(frames,joint){
    const j=index(joint),parent=bones.indexOf(bones[j].parent);
    const rows=frames.map(f=>({f,a:rot(local(f,parent,j)).angleTo(new T.Quaternion())})).sort((a,b)=>a.a-b.a);
    const take=Array.from({length:6},(_,k)=>{
      const target=rows[0].a+(rows.at(-1).a-rows[0].a)*k/5;
      return rows.reduce((a,b)=>Math.abs(b.a-target)<Math.abs(a.a-target)?b:a);
    });
    return [...new Set(take)];
  }
  const arms=['Right','Left'].map(s=>byAngle(boxing,s+'LowerArm'));
  const legs=['Right','Left'].map(s=>byAngle(squat,s+'LowerLeg'));
  const bindings=bones.map((b,i)=>{
    let parent=bones.indexOf(b.parent);
    if(i===0)return {parent:-1};
    const name=b.name,point=centres[i]||xyz(rest[i]);
    const side=point.x<0?0:1,prefix=side?'Left':'Right';
    // The detached tassel follows the nearest sleeve pin, not a
    // free-running forearm track authored for a different punch.
    if(/^[LR]Tassel$/.test(name)){
      let best=Infinity;
      const top=point.clone();top.y+=.043;
      bones.forEach((pin,k)=>{
        if(!pin.name.startsWith('Bell_'))return;
        const d=xyz(rest[k]).distanceToSquared(top);
        if(d<best){best=d;parent=k;}
      });
      return {parent};
    }
    const sleeve=name.startsWith('Bell_'),panel=name.startsWith('Petal_');
    const hair=/^QwenLock|^[LR]Flow/.test(name);
    const elbow=/Elbow$/.test(name),leg=/Patella|KneeRoll|AnkleFlex/.test(name);
    if(!sleeve&&!panel&&!leg&&!hair&&!elbow)return {parent};
    if(sleeve||panel){
      // Fit on the weighted skin, not on the pivot. Some pivots lie well outside their mesh.
      const centre=point.clone().applyMatrix4(rest[i].clone().invert());
      const options=sleeve?['upperChest',prefix+'Shoulder',prefix+'UpperArm',prefix+'LowerArm']:
        ['hips','spine','chest','upperChest','LeftUpperLeg','RightUpperLeg'];
      let error=Infinity;
      for(const candidate of options.map(index)){
        const base=point.clone().applyMatrix4(rest[candidate].clone().invert());
        const e=probes.reduce((s,f)=>s+centre.clone().applyMatrix4(f[i]).distanceToSquared(base.clone().applyMatrix4(f[candidate])),0);
        if(e<error){error=e;parent=candidate;}
      }
    }
    const right=bones[parent].name.startsWith('Right');
    const group=right?0:bones[parent].name.startsWith('Left')?1:side;
    const rows=sleeve||elbow?arms[group]:legs[group];
    const axes=sleeve||elbow?'arm':hair?'hair':leg?'joint':'cloth';
    const base=local(rest,parent,i);
    const frames=rows.map(row=>{
      const m=local(row.f,parent,i);
      const pos=xyz(m),q=rot(m);
      // Pins with translation-only tracks carry no normal frame of their own.
      // Rotate the vertex neighbourhood with its actual arm.
      if(sleeve&&row.f[i].elements[0]===1)q.copy(rot(base));
      return [row.a,...pos.toArray(),...q.normalize().toArray()].map(fit);
    });
    return {parent,driver:{axes,group,frames}};
  });
  mixer.stopAllAction();mixer.uncacheRoot(actor);
  return bindings;
}

// The stocking is one continuous surface. Insert a shared edge sample
// through each hinge band before simplification. Split both neighbouring
// faces together to avoid T-junctions and interpolate the actual bone IDs.
function refineHinge(mesh){
  const geo=mesh.geometry,a=geo.attributes,ix=geo.index.array,split=new Map();
  const fields=['position','normal','color','skinIndex','skinWeight'];
  const values=Object.fromEntries(fields.map(name=>{
    const src=a[name],array=[];
    for(let i=0;i<src.count;i++)for(let k=0;k<src.itemSize;k++)array.push(src.getComponent(i,k));
    return [name,array];
  }));
  const out=[];
  function middle(i,j){
    const key=Math.min(i,j)*a.position.count+Math.max(i,j);
    if(split.has(key))return split.get(key);
    const at=values.position.length/3;split.set(key,at);
    for(const name of ['position','normal','color']){
      const src=a[name];
      for(let k=0;k<src.itemSize;k++)values[name].push((src.getComponent(i,k)+src.getComponent(j,k))*.5);
    }
    const weights=new Map();
    for(const v of [i,j])for(let k=0;k<4;k++){
      const b=a.skinIndex.getComponent(v,k);
      weights.set(b,(weights.get(b)??0)+.5*a.skinWeight.getComponent(v,k));
    }
    const top=[...weights].sort((a,b)=>b[1]-a[1]).slice(0,4);
    for(let k=0;k<4;k++){values.skinIndex.push(top[k]?.[0]??0);values.skinWeight.push(top[k]?.[1]??0);}
    return at;
  }
  function splitFace(i,j,k,level){
    if(level===3){out.push(i,j,k);return;}
    const y=.515+level*.035,above=v=>values.position[3*v+1]>=y;
    if(above(i)===above(j)&&above(j)===above(k)){splitFace(i,j,k,level+1);return;}
    while(above(i)===above(j)||above(i)===above(k))[i,j,k]=[j,k,i];
    const v=middle(i,j),w=middle(i,k);
    splitFace(i,v,w,level+1);splitFace(v,j,k,level+1);splitFace(w,v,k,level+1);
  }
  for(let i=0;i<ix.length;i+=3)splitFace(ix[i],ix[i+1],ix[i+2],0);
  for(const name of fields)geo.setAttribute(name,new T.Float32BufferAttribute(values[name],a[name].itemSize));
  geo.setIndex(out);geo.normalizeNormals();
}

async function prepare(gym){
  const id=gym?'qwen-gym':'qwen',src=join(folder,gym?'gym':'plum','game',gym?'Qwen-Gym-high.glb':'Qwen-high.glb');
  const data=await readFile(src);
  const g=await new GLTFLoader().parseAsync(Uint8Array.from(data).buffer,'');
  g.scene.updateMatrixWorld(true);
  const parts=[];
  g.scene.traverse(o=>{if(o.isSkinnedMesh)parts.push(o);});
  const {bones,boneInverses}=parts[0].skeleton;
  const rest=boneInverses.map(m=>m.clone().invert());
  const centres=[],weights=[];
  for(const mesh of parts){
    if(mesh.material.name==='Stockings')refineHinge(mesh);
    const a=mesh.geometry.attributes;
    for(let i=0;i<a.position.count;i++){
      const v=new T.Vector3().fromBufferAttribute(a.position,i);
      for(let k=0;k<4;k++){
        const j=a.skinIndex.getComponent(i,k),w=a.skinWeight.getComponent(i,k);
        if(w>0){(centres[j]??=new T.Vector3()).addScaledVector(v,w);weights[j]=(weights[j]??0)+w;}
      }
    }
  }
  centres.forEach((v,i)=>v.divideScalar(weights[i]));
  const bindings=response(g,bones,rest,centres);
  console.log(id,'joints',bones.length,'drivers',bindings.filter(b=>b.driver).length);
  for(const song of [false,true]){
    const doc=new Document(),buf=doc.createBuffer();
    doc.createExtension(EXTTextureWebP).setRequired(true);
    doc.createExtension(KHRMeshQuantization).setRequired(true);
    doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({method:EXTMeshoptCompression.EncoderMethod.QUANTIZE});
    const root=doc.createNode(id);
    doc.createScene('coach').addChild(root);
    const nodes=bones.map((b,i)=>{
      const {parent,driver}=bindings[i],m=parent<0?rest[i]:local(rest,parent,i);
      const n=doc.createNode(key(b.name)).setTranslation(xyz(m).toArray()).setRotation(rot(m).toArray());
      if(driver)n.setExtras({nedo:driver});
      return n;
    });
    nodes.forEach((n,i)=>(nodes[bindings[i].parent]??root).addChild(n));
    const attr=(type,values,norm=false)=>doc.createAccessor().setBuffer(buf).setType(type).setArray(values).setNormalized(norm);
    const skin=doc.createSkin().setInverseBindMatrices(attr('MAT4',new Float32Array(boneInverses.flatMap(m=>m.elements))));
    nodes.forEach(n=>skin.addJoint(n));
    // Transfer the neutral, skin and silk swatches into one tiny colour atlas.
    const swatches=Buffer.from([255,255,255, 255,252,250, 251,249,255, 255,252,243]);
    const map=await sharp(swatches,{raw:{width:4,height:1,channels:3}}).resize(32,8,{kernel:'nearest'}).webp({lossless:true}).toBuffer();
    const tex=doc.createTexture('swatches').setMimeType('image/webp').setImage(map);
    const mat=doc.createMaterial('plum').setDoubleSided(true).setMetallicFactor(0).setRoughnessFactor(1).setBaseColorTexture(tex);
    // Same simplification tolerance along shared edges, retaining the eye,
    // lip and knee contours at both budgets.
    const partsForLOD=parts.map(mesh=>{
      const a=mesh.geometry.attributes,ix=new Uint32Array(mesh.geometry.index.array);
      const name=mesh.parent.name,material=mesh.material.name;
      const face=!!mesh.morphTargetDictionary;
      const keep=new Uint8Array(a.position.count),attrs=new Float32Array(a.position.count*6);
      for(let i=0;i<a.position.count;i++){
        for(let k=0;k<3;k++){
          attrs[6*i+k]=a.normal.getComponent(i,k);
          attrs[6*i+k+3]=a.color.getComponent(i,k);
        }
        const y=a.position.getY(i);
        if(/^(Bare legs|Stockings)$/.test(material)&&Math.abs(y-.55)<.105)keep[i]=1;
      }
      return {mesh,ix,face,name,material,keep,attrs};
    });
    let lo=0,hi=1;
    for(let iteration=0;iteration<13;iteration++){
      const scale=(lo+hi)/2;
      let sum=0;
      for(const p of partsForLOD){
        const {ix,mesh,face,attrs,keep,material}=p;
        const ratio=material==='Stockings'?.84:material==='Petal trim'?.57:material==='Tulip shorts'?.36:Math.min(1,scale*(face?(material==='Skin'?1.1:2.2):/Cameo|Pearls|Sole|Pankou|Cloud cap|stitch|flats|Contour/i.test(material)?.45:1));
        const target=Math.floor(ix.length/3*ratio)*3;
        p.next=S.simplifyWithAttributes(ix,mesh.geometry.attributes.position.array,3,attrs,6,[.002,.002,.002,.009,.009,.009],keep,target,.016,['ErrorAbsolute','Permissive'])[0];
        sum+=p.next.length/3;
      }
      if(sum>(song?32800:41900))hi=scale;
      else{lo=scale;for(const p of partsForLOD)p.selected=p.next;}
    }
    let total=0;
    for(const face of [false,true]){
      const pos=[],norm=[],col=[],uv=[],si=[],sw=[],skinTone=[],panels=[],ix=[],shapes=morphs.map(()=>[]);
      for(const p of partsForLOD.filter(p=>p.face===face)){
        const {mesh,material,name,selected}=p;
        if(!selected)throw Error('LOD target unreachable');
        const a=mesh.geometry.attributes,remap=new Map();
        const body=/Skin|Bare legs|Hands/.test(material),swatch=body?1:/satin|silk|shorts|embroidered|dress/i.test(material)?2:/gold|pearl/i.test(material)?3:0;
        for(const i of selected){
          if(!remap.has(i)){
            remap.set(i,pos.length/3);
            const v=new T.Vector3().fromBufferAttribute(a.position,i);
            pos.push(...v.toArray());
            uv.push((swatch+.5)/4,.5);
            const leg=/^(Bare legs|Stockings)$/.test(material);
            panels.push(name==='Skirt'&&v.y<.955?1:leg&&Math.abs(v.y-.55)<.126?2:
              name==='RunningShorts'&&v.y<.945?(material==='Petal trim'?5:3):leg&&v.y<.39?4:0);
            skinTone.push(body?255:0);
            for(let k=0;k<3;k++){
              norm.push(Math.round(a.normal.getComponent(i,k)*127));
              col.push(Math.round(a.color.getComponent(i,k)*65535));
            }
            // AnkleFlex in v21 is authored for the baked sole track.
            // In live IK the heel can lift independently of knee bend.
            const weights=new Map();
            function add(j,w){weights.set(j,(weights.get(j)??0)+w);}
            for(let k=0;k<4;k++){
              const j=a.skinIndex.getComponent(i,k),w=a.skinWeight.getComponent(i,k);
              if(w===0)continue;
              if(bones[j].name.startsWith('AnkleFlex_')){
                const foot=key(bones[j].name).includes('_L_')?47:51;
                const t=T.MathUtils.smoothstep(v.y,.076,.192);
                add(foot,w*(1-t));add(foot-1,w*t);
              }else add(j,w);
            }
            const top=[...weights].sort((a,b)=>b[1]-a[1]).slice(0,4),sum=top.reduce((s,e)=>s+e[1],0);
            while(top.length<4)top.push([0,0]);
            const w=top.map(([j,weight])=>{si.push(j);return Math.round(weight/sum*255);});
            w[w.indexOf(Math.max(...w))]+=255-w.reduce((a,b)=>a+b);
            sw.push(...w);
            if(face)morphs.forEach((key,j)=>{
              const delta=mesh.geometry.morphAttributes.position[mesh.morphTargetDictionary[key]];
              for(let k=0;k<3;k++)shapes[j].push(Math.round(delta.getComponent(i,k)*32767));
            });
          }
          ix.push(remap.get(i));
        }
      }
      const prim=doc.createPrimitive().setMaterial(mat).setIndices(attr('SCALAR',new Uint16Array(ix)))
        .setAttribute('POSITION',attr('VEC3',new Float32Array(pos)))
        .setAttribute('NORMAL',attr('VEC3',new Int8Array(norm),true))
        .setAttribute('COLOR_0',attr('VEC3',new Uint16Array(col),true))
        .setAttribute('TEXCOORD_0',attr('VEC2',new Float32Array(uv)))
        .setAttribute('JOINTS_0',attr('VEC4',new Uint16Array(si)))
        .setAttribute('WEIGHTS_0',attr('VEC4',new Uint8Array(sw),true))
        .setAttribute('_SKIN',attr('SCALAR',new Uint8Array(skinTone),true));
      if(panels.some(Boolean))prim.setAttribute('_FIT',attr('SCALAR',new Uint8Array(panels)));
      const mesh=doc.createMesh().addPrimitive(prim);
      if(face){
        shapes.forEach((s,k)=>prim.addTarget(doc.createPrimitiveTarget(morphs[k]).setAttribute('POSITION',attr('VEC3',new Int16Array(s),true))));
        mesh.setExtras({targetNames:morphs}).setWeights(morphs.map(()=>0));
      }
      if(pos.length/3>=65536)throw Error('Index overflow');
      root.addChild(doc.createNode(face?'moving':'still').setMesh(mesh).setSkin(skin));
      total+=ix.length/3;
    }
    const target=join(out,song?'song':'');
    await mkdir(target,{recursive:true});
    await io.write(join(target,id+'.glb'),doc);
    console.log(id,song?'song':'HIIT',total);
  }
}
await prepare(true);
await prepare(false);
