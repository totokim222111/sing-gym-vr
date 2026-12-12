export const partnerPresets=[
  {angle:0,label:'나란히'},
  {angle:75,label:'옆모습'},
  {angle:105,label:'비스듬히'},
  {angle:140,label:'마주보기'},
] as const;

export interface PartnerSettings {
  partnerEnabled:boolean;
  /** Degrees inwards from the player's forward direction, on either side. */
  partnerAngle:number;
  partnerSide:'left'|'right';
  partnerSize:number;
}

export const partnerDefaults:Readonly<PartnerSettings>={
  partnerEnabled:true,partnerAngle:105,partnerSide:'right',partnerSize:100,
};

const snap=(value:unknown,min:number,max:number,fallback:number)=>
  typeof value==='number'&&Number.isFinite(value)?Math.max(min,Math.min(max,Math.round(value/5)*5)):fallback;

export function readPartnerSettings(saved:Partial<PartnerSettings>):PartnerSettings{
  return {
    partnerEnabled:saved.partnerEnabled!==false,
    partnerAngle:snap(saved.partnerAngle,0,140,partnerDefaults.partnerAngle),
    partnerSide:saved.partnerSide==='left'?'left':'right',
    partnerSize:snap(saved.partnerSize,80,130,partnerDefaults.partnerSize),
  };
}
