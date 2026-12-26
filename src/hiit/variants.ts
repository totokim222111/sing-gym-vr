/** Deals the variants of a situation like shuffled cards: nothing comes back until all were used, and never twice in a row. */
export class Variants {
  private decks=new Map<string,{key:string;left:string[];last?:string}>();
  constructor(private random:()=>number=Math.random){}
  draw(situation:string,options:readonly string[]):string|undefined{
    if(!options.length)return;
    const key=options.join();let deck=this.decks.get(situation);
    if(!deck||deck.key!==key){deck={key,left:[],last:deck?.last};this.decks.set(situation,deck);}
    if(!deck.left.length){
      deck.left=[...options];for(let i=deck.left.length-1;i>0;i--){const j=Math.floor(this.random()*(i+1));[deck.left[i],deck.left[j]]=[deck.left[j],deck.left[i]];}
      // Cards are dealt from the end. A new round must not open with the line that closed the last one.
      const end=deck.left.length-1;if(end>0&&deck.left[end]===deck.last)[deck.left[0],deck.left[end]]=[deck.left[end],deck.left[0]];
    }
    return deck.last=deck.left.pop()!;
  }
}
/** Recorded ids of one situation: `push-1`, `push-2` ... or a single recording named after the situation. */
export const recorded=(ids:readonly string[],situation:string)=>ids.filter(id=>id===situation||id.startsWith(situation+'-')&&/^\d+$/.test(id.slice(situation.length+1)));
