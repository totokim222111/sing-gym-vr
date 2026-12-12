import {captureVenue} from '../postcards.mjs';
await captureVenue('eclipse',{preview:process.argv.includes('--preview')});
