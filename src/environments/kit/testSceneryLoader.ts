import {readFile} from 'node:fs/promises';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {vi} from 'vitest';

// Exercise the shipped prototype names and vertex attributes in node tests.
export function localScenery(id:string){
  vi.stubGlobal('document',{baseURI:'http://localhost/play.html'});
  vi.spyOn(GLTFLoader.prototype,'loadAsync').mockImplementation(async function(this:GLTFLoader,url:string){
    if(new URL(url).pathname!=='/models/env/'+id+'/scenery.glb')throw Error('Unexpected scenery '+url);
    const bytes=await readFile('public/models/env/'+id+'/scenery.glb');
    return this.parseAsync(Uint8Array.from(bytes).buffer,'');
  });
}

