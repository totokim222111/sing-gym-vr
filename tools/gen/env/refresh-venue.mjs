// --preview writes inspection stills only. Default also rebuilds distributable probes / thumbnails.
import {captureVenue} from './postcards.mjs';

await captureVenue(process.argv[2], {preview: process.argv.includes('--preview')});
