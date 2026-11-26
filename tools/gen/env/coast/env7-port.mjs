// The existing environment checker and picture helpers share a fixed port.
// Override it at load time for this pass so other review tools keep their own port.
import {registerHooks} from 'node:module';

registerHooks({
  load(url,context,next){
    const loaded=next(url,context);
    if(!url.endsWith('/tools/gen/env/env1-browser.mjs'))return loaded;
    return {...loaded,source:loaded.source.toString().replaceAll('5205','5211')};
  },
});
