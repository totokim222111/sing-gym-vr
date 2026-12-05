import { randomUUID } from 'node:crypto';
import { mkdir, open, readFile, stat, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

/** Other review jobs on this machine share this file, regardless of port. */
export async function withCaptureLock(root, capture) {
  const dir=join(root,'.local'), path=join(dir,'capture.lock');
  const owner='zenith '+process.pid+' '+randomUUID();
  await mkdir(dir,{recursive:true});
  let file;
  while(!file){
    try {file=await open(path,'wx');}
    catch(error){
      if(error.code!=='EEXIST')throw error;
      try {
        if(Date.now()-(await stat(path)).mtimeMs>15*60_000)await unlink(path);
        else await delay(2000);
      } catch(error){if(error.code!=='ENOENT')throw error;}
    }
  }
  let heartbeat;
  try {
    await file.writeFile(owner);
    heartbeat=setInterval(()=>{const now=new Date();void file.utimes(now,now).catch(()=>{});},30_000);
    return await capture();
  } finally {
    clearInterval(heartbeat);
    await file.close();
    if(await readFile(path,'utf8').catch(()=>null)===owner)await unlink(path);
  }
}
