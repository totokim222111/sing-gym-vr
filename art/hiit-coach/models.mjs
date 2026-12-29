import cast from './cast.json' with {type:'json'};
// The cast models used by the HIIT mode, read from the character project. Sources are never written.
// whole: parts that keep the triangles no camera saw, because the check does not look from straight behind.
// keep: morph targets that stay. drop: nodes left out (props and glass that cannot be seen from the mat).
const pleats = ['Pleat_front_L', 'Pleat_front_R', 'Pleat_back_L', 'Pleat_back_R'];
const arms = ['armUp_L', 'armFwd_L', 'armBack_L', 'armUp_R', 'armFwd_R', 'armBack_R'];
const faces = ['blink', 'joy', 'fun', 'aa', 'oh'];
export const models = {
  chatjip: {

    drop:/spear|flask/i, dropMaterial:/^Props$|^Blush$/, keep: faces, budget: 39000,
  },
  gemhwang: {

    keep: [...faces, 'browJoy', 'eyeJoy', 'mouthJoy', ...pleats], budget: 32000,
  },
  claude: {

    drop: /^Folio/, dropMaterial: /Optical glass|Cornea/, keep: [...faces, ...pleats, ...arms], budget: 40000,
  },
  deepseek: {

    keep: ['blinkL', 'blinkR', 'joyL', 'joyR', 'smile', 'laugh', 'aa', 'oh', 'browJoy'], budget: 41500,
    single: { part: /^White/, height: [.25, 1.05] }, air: [[/^apron/, .009], [/^petti/, -.012]],
    rename: {
      hips: 'J_Bip_C_Hips', spine: 'J_Bip_C_Spine', chest: 'J_Bip_C_Chest', upperChest: 'J_Bip_C_UpperChest', neck: 'J_Bip_C_Neck', head: 'J_Bip_C_Head',
    },
  },
  grok: {
    dropMaterial: /^(?:JacketLining|DressLining|PrintWhite|Pin)$/,
    keep: faces, budget: 42000, whole: /^Boots\/Boots$/,
  },
  // Workout outfit on the same skeleton, face and hair.
  'chatjip-gym': {drop:/spear|flask/i, dropMaterial:/^Props$|^Blush$/,keep:faces,budget:42000,whole:/^(Workout|Sneakers|Body|DolphinShorts)/},
  'grok-gym': {dropMaterial:/^Pin$/,
    keep: faces, budget: 42000,
    whole: /^(Workout|Sneakers|Body)/,
  },
  'claude-gym': {
    dropMaterial: /Optical glass|Cornea/, keep: faces, budget: 42000,
    whole: /^(Workout|Sneakers|Body)/,
  },
  'gemhwang-gym': {

    keep: [...faces, 'browJoy', 'eyeJoy', 'mouthJoy', ...pleats], budget: 42000, whole: /^(Workout|Sneakers|Body|skirt)/,
    outward: /skirt/i, // The lining takes the light of the outside, so it does not show as a dark patch where the two layers touch.
  },
  'deepseek-gym': {

    keep: ['blinkL', 'blinkR', 'joyL', 'joyR', 'smile', 'laugh', 'aa', 'oh', 'browJoy'], budget: 42000, whole: /^(Workout|Sneakers|Body)/,
    rename: null, // The same names as the everyday model, filled in below.
  },
};
for (const [side, s] of [['left', 'L'], ['right', 'R']])
  for (const part of ['Shoulder', 'UpperArm', 'LowerArm', 'Hand', 'UpperLeg', 'LowerLeg', 'Foot'])
    models.deepseek.rename[side + part] = `J_Bip_${s}_${part}`;
models['deepseek-gym'].rename = models.deepseek.rename;

// These contiguous shape groups are sampled by the sheet's reference motion driver.
for (const [id,spec] of Object.entries(models)) {
  const {file,sha256}=cast.models[id];
  spec.file=file;
  spec.sha256=sha256;
  spec.keep=[...spec.keep,'ArmPress_L','ArmPress_R','ArmSweep_L','ArmSweep_R','HemRise','HemCross',
    'DrapeLift_L','DrapeLift_R','DrapeSide','DrapeDepth','DrapeSupport'];
}
