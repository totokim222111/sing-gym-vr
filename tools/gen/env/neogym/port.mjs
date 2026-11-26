// Run the stock inspector on the ENV-3B port without changing shared inspection code.
import {registerHooks} from 'node:module';
process.env.ENVIRONMENT_REPORT_DIR='tools/shots/env3b';
registerHooks({load(url,context,next){
  const result=next(url,context);
  if(!url.endsWith('/gen/env/env1-browser.mjs'))return result;
  return {...result,source:Buffer.from(result.source).toString('utf8').replaceAll('5205','5213')};
}});
