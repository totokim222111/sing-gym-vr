export const coachBubbleText={height:.205,width:1.29};
export const resultBubbleText={height:.215,width:1.52};

export type SpeechLine={text:string;offset:number};
type Span={start:number;end:number};
const punctuation=/^[.,!?~]+/u;

/** Pick the fewest lines that fit, then favor an even break with no orphan word. */
export function wrapSpeech(source:string,width:number,measure:(text:string)=>number):SpeechLine[]{
  const words:Span[]=[];
  for(const word of source.matchAll(/\S+/gu)){
    let start=word.index;
    const end=start+word[0].length;
    const marks=word[0].match(punctuation)?.[0];
    if(marks&&words.length){
      start+=marks.length;
      words[words.length-1].end=start;
    }
    if(start<end)words.push({start,end});
  }
  if(!words.length)return [];

  const display=(start:number,end:number)=>source.slice(start,end).replace(/\s+/gu,' ');
  const single={text:display(words[0].start,words[words.length-1].end),offset:words[0].start};
  if(measure(single.text)<=width)return [single];

  const units:Span[]=[];
  for(const word of words){
    if(measure(display(word.start,word.end))<=width){units.push(word);continue;}
    // Character breaks are reserved for a word that cannot fit even on an empty line.
    // Closing punctuation, including spaced punctuation, stays with its preceding letter.
    for(const part of source.slice(word.start,word.end).matchAll(/[^\s.,!?~](?:\s*[.,!?~])*|[.,!?~]+/gu)){
      const start=word.start+part.index;
      units.push({start,end:start+part[0].length});
    }
  }

  for(let rows=2;rows<=Math.min(3,units.length);rows++){
    let best:SpeechLine[]|undefined,bestBalance=Infinity;
    function choose(first:number,lines:SpeechLine[],widths:number[]){
      const remaining=rows-lines.length;
      const last=remaining===1;
      for(let end=last?units.length:first+1;end<=units.length-remaining+1;end++){
        const offset=units[first].start,text=display(offset,units[end-1].end);
        const next=[...lines,{text,offset}],sizes=[...widths,measure(text)];
        if(!last){choose(end,next,sizes);continue;}
        if(punctuation.test(text)||text.replace(/[\s.,!?~]/gu,'').length<=2)continue;
        const longest=Math.max(...sizes),overflow=Math.max(0,longest-width);
        const oneWord=!/\s/u.test(text.replace(/\s+[.,!?~]+$/u,''));
        // Prefer a multiword tail among similar layouts, without stranding a word on the first line.
        const balance=longest-Math.min(...sizes)+(oneWord?width*.18:0);
        if(overflow<=1e-8&&balance<bestBalance){best=next;bestBalance=balance;}
      }
    }
    choose(0,[],[]);
    if(best)return best;
  }
  const lines:SpeechLine[]=[];
  for(let first=0;first<units.length&&lines.length<3;){
    const offset=units[first].start,last=lines.length===2;
    const read=(end:number)=>display(offset,units[end-1].end)+(last&&end<units.length?'…':'');
    let end=first+1;
    while(end<units.length&&measure(read(end+1))<=width)end++;
    lines.push({text:read(end),offset});
    first=end;
  }
  return lines;
}
