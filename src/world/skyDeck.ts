import * as THREE from 'three';
import { addOutline, toonMat } from '../render/toon';
import { classicParts } from '../environments/classic';
import { motion } from '../environments/kit/core';

import { createDeck } from '../objects/orbs/deck';
export { createDeck };

/** Compatibility for the isolated coach lab (which supplies its own lights). */
export function createSkyDeck(scene:THREE.Scene,radius=4.2,deckCenterZ=0,stage:THREE.Object3D=scene){
  const clock=motion(),parts=classicParts(clock);for(let i=0;i<parts.length;i++){parts[i].object.scale.setScalar(i===0?.1:.3);scene.add(parts[i].object);}const deck=createDeck(stage,radius,deckCenterZ);return {...deck,update:(time:number,beat=0)=>{clock.time.value=time;deck.update(time,beat);}};
}
