import * as T from 'three';

/** Flat floor projections. Negative space between the heel and forefoot reads at a glance. */
export function stepArrow(){
  const arrow=new T.Shape();
  arrow.moveTo(-.40,.065);arrow.lineTo(.09,.065);arrow.lineTo(.055,.215);
  arrow.lineTo(.40,0);arrow.lineTo(.055,-.215);arrow.lineTo(.09,-.065);
  arrow.lineTo(-.33,-.065);arrow.closePath();
  return new T.ShapeGeometry(arrow);
}

export function footprints(){
  const contours:T.Shape[]=[];
  for(const side of [-1,1]){
    const x=side*.145;
    const toe=new T.Shape();
    toe.moveTo(x-side*.035,-.02);
    toe.bezierCurveTo(x-side*.075,.055,x-side*.072,.19,x+side*.015,.20);
    toe.bezierCurveTo(x+side*.098,.194,x+side*.079,.070,x+side*.038,-.009);
    toe.lineTo(x-side*.035,-.02);contours.push(toe);
    const heel=new T.Shape();
    heel.moveTo(x-side*.035,-.055);heel.lineTo(x+side*.037,-.049);
    heel.bezierCurveTo(x+side*.074,-.16,x+side*.014,-.208,x-side*.036,-.165);
    heel.bezierCurveTo(x-side*.055,-.137,x-side*.054,-.095,x-side*.035,-.055);
    contours.push(heel);
  }
  return new T.ShapeGeometry(contours,8).rotateX(-Math.PI/2);
}

