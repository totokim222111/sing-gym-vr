import { build } from 'vite';
// Shared game entrypoints are being refactored by another concurrent session.
// Build the authorized viewer independently without changing shared Vite config.
await build({configFile:false,base:'./',build:{outDir:'.local/dist-lake',emptyOutDir:true,rollupOptions:{input:'env-viewer.html'}}});
