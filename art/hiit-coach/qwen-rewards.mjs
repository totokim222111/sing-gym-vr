/** Pack a square four-panel illustration into the game's five medal tiers. */
import sharp from 'sharp';
const source=process.argv[2];
const {width,height}=await sharp(source).metadata();
if(width!==height)throw Error('Expected 2 × 2 square Qwen sheet');
const inks=['#e69362','#d2e6ff','#ffcc56','#73ffe5','#8eb9ff'];
const size=768;
for(const [tile,id] of ['hiitMinutes','hiitHits','hiitKcal','hiitSessions'].entries()){
  const half=Math.floor(width/2),margin=3;
  for(const [i,ink] of inks.entries()){
    const grade=i+1;
    const stars=Array.from({length:grade},(_,j)=>{
      const x=(j-i/2)*36+384;
      return `<path d="M${x} 687 l6 14 14 6-14 6-6 14-6-14-14-6 14-6Z" fill="url(#foil)" stroke="#362d54" stroke-width="2"/>`;
    }).join('');
    const width=62+grade*36;
    const layer=Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 768 768" width="768" height="768">
      <defs>
        <linearGradient id="foil" x1="0%" y1="0%" x2="80%" y2="95%"><stop stop-color="white"/><stop offset=".28" stop-color="${ink}"/><stop offset=".5" stop-color="white"/><stop offset=".7" stop-color="${ink}"/></linearGradient>
        <linearGradient id="shade" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#101028" stop-opacity="0"/><stop offset="1" stop-color="#0d0a21" stop-opacity=".75"/></linearGradient>
      </defs>
      <path fill="url(#shade)" d="M0 580H768V768H0Z"/>
      <path stroke="url(#foil)" fill="none" stroke-width="5" d="M23 130V69L69 23H130 M638 23H699L745 69V130 M745 638V699L699 745H638 M130 745H69L23 699V638"/>
      <path stroke="${ink}" stroke-width="3" fill="#18122f" fill-opacity=".85" d="M${384-width/2} 707l26-26h${width-52}l26 26-26 26h-${width-52}Z"/>
      ${stars}
    </svg>`);
    await sharp(source).extract({left:tile%2*half+margin,top:Math.floor(tile/2)*half+margin,width:half-2*margin,height:half-2*margin})
      .resize(size,size).composite([{input:layer}]).webp({quality:89,effort:5}).toFile('public/assets/milestones/'+id+'-'+grade+'.webp');
  }
}
