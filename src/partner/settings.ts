export const partnerPresets=[
  {angle:0,label:'나란히'},
  {angle:75,label:'옆모습'},
  {angle:105,label:'비스듬히'},
  {angle:140,label:'마주보기'},
] as const;

/** The chibi, or one of the coaches at full height where the build has them. */
export const partnerPeople=['chibi','chatjip','gemhwang','claude','deepseek','grok','qwen'] as const;
export type PartnerPerson=typeof partnerPeople[number];
export type PartnerWho=PartnerPerson|'random';
export interface PartnerLook {who:PartnerPerson;outfit:'gym'|'casual'}
/** The coaches in turn at random, never the same one twice in a row. The chibi stays a choice of its own. */
export function drawPartner(previous?:PartnerPerson,random=Math.random):PartnerPerson{
  const rest=partnerPeople.filter(id=>id!=='chibi'&&id!==previous);
  return rest[Math.min(rest.length-1,Math.floor(random()*rest.length))];
}

/** The chibi and 지피짱 have one outfit each. */
export const changesClothes=(who:PartnerWho)=>who!=='chibi';

export interface PartnerSettings {
  partnerEnabled:boolean;
  partnerWho:PartnerWho;
  partnerOutfit:'gym'|'casual';
  /** Degrees inwards from the player's forward direction, on either side. */
  partnerAngle:number;
  partnerSide:'left'|'right';
  partnerSize:number;
}

export const partnerDefaults:Readonly<PartnerSettings>={
  partnerEnabled:true,partnerWho:'chibi',partnerOutfit:'gym',partnerAngle:105,partnerSide:'right',partnerSize:100,
};

const snap=(value:unknown,min:number,max:number,fallback:number)=>
  typeof value==='number'&&Number.isFinite(value)?Math.max(min,Math.min(max,Math.round(value/5)*5)):fallback;

export function readPartnerSettings(saved:Partial<PartnerSettings>):PartnerSettings{
  return {
    partnerEnabled:saved.partnerEnabled!==false,
    partnerWho:saved.partnerWho==='random'||partnerPeople.includes(saved.partnerWho as PartnerPerson)?saved.partnerWho!:partnerDefaults.partnerWho,
    partnerOutfit:saved.partnerOutfit==='casual'?'casual':'gym',
    partnerAngle:snap(saved.partnerAngle,0,140,partnerDefaults.partnerAngle),
    partnerSide:saved.partnerSide==='left'?'left':'right',
    partnerSize:snap(saved.partnerSize,80,130,partnerDefaults.partnerSize),
  };
}
