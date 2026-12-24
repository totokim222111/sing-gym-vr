import {readFile} from 'node:fs/promises';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {vi} from 'vitest';

// Exercise the shipped prototype names and vertex attributes in node tests.
export function localScenery(id:string){
  vi.stubGlobal('document',{baseURI:'http://localhost/play.html'});
  vi.spyOn(GLTFLoader.prototype,'loadAsync').mockImplementation(async function(this:GLTFLoader,url:string){
    const path=new URL(url).pathname;
    if(!path.startsWith('/models/env/'+id+'/'))throw Error('Unexpected scenery '+url);
    const bytes=await readFile('public'+path);
    return this.parseAsync(Uint8Array.from(bytes).buffer,'');
  });
}

