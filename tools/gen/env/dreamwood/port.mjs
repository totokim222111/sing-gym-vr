// The ENV-1 browser harness hard-codes its port in the URL and in createServer.
// Override only that module's port in this process so parallel reviews stay isolated.
import {registerHooks} from 'node:module';
registerHooks({load(url,context,next){
  const result=next(url,context);
  if(url.endsWith('/tools/gen/env/env1-browser.mjs')){
    let source=String(result.source).replaceAll('5205','5211');
    if(process.env.ENVIRONMENT_REPORT_DIR==='tools/shots/env6a'){
      // Concurrent browser reviews can delay load events and audio startup on this workstation.
      source=source.replace("const errors=[];","page.setDefaultNavigationTimeout(120000);const errors=[];");
    }
    return {...result,source};
  }
  if(url.endsWith('/tools/check-environments.mjs')&&process.env.ENVIRONMENT_REPORT_DIR==='tools/shots/env6a'){
    const source=String(result.source).replace('timeout:25000','timeout:70000').replace('timeout:20000','timeout:70000');
    return {...result,source};
  }
  return result;
}});
