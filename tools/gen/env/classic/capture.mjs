import {captureVenue} from '../postcards.mjs';
await captureVenue('classic',{preview:process.argv.includes('--preview')});
