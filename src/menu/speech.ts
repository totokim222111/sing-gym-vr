/** Choose a short, balanced break at spaces and keep punctuation with its word. */
export function speechLines(text: string, width: number, measure: (line: string) => number, maxLines=3) {
  const words = text.trim().replace(/\s+([.,!?…。，！？，:;]+)/gu, '$1').split(/\s+/u);
  const single = words.join(' ');
  if (measure(single) <= width) return [single];

  let best = [single], bestCost = Infinity;
  function balance(lines: string[], from: number) {
    if (from === words.length) {
      const lengths = lines.map(measure);
      const uneven = Math.max(...lengths) - Math.min(...lengths);
      const overflow = lengths.reduce((sum, length) => sum + Math.max(0, length - width) ** 2, 0);
      const last = lines.at(-1)!;
      const orphan = !last.includes(' ') || last.replace(/[^\p{L}\p{N}]/gu, '').length <= 2;
      const cost = uneven + (lines.length - 2) * width * .28 + overflow * 8 + (orphan ? width : 0);
      if (cost < bestCost) { best = lines; bestCost = cost; }
      return;
    }
    if (lines.length === maxLines) return;
    for (let end = from + 1; end <= words.length; end++) {
      balance([...lines, words.slice(from, end).join(' ')], end);
    }
  }
  if(maxLines>1)for (let split = 1; split < words.length; split++) balance([words.slice(0, split).join(' ')], split);
  if(best.every(line=>measure(line)<=width))return best;

  const lines:string[]=[];
  let remaining=single;
  while(remaining&&lines.length<maxLines-1&&measure(remaining)>width){
    let end=1;
    while(end<remaining.length&&measure(remaining.slice(0,end+1))<=width)end++;
    const space=remaining.lastIndexOf(' ',end);
    if(space>end/2)end=space;
    lines.push(remaining.slice(0,end));
    remaining=remaining.slice(end).trimStart();
  }
  if(measure(remaining)>width){
    while(remaining&&measure(remaining+'…')>width)remaining=remaining.slice(0,-1);
    remaining=remaining.trimEnd()+'…';
  }
  if(remaining)lines.push(remaining);
  return lines;
}
