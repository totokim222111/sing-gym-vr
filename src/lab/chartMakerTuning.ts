import { resolveTuning, tuningLimits, tuningRanges, type PresetName, type Tuning } from '../chartgen/settings';
import type { Difficulty } from '../songs/library';

export function mountTuning(root: HTMLElement, preset: HTMLInputElement, change: () => void) {
  let edits: Partial<Record<PresetName, Partial<Record<Difficulty, Partial<Tuning>>>>> = {};
  const selected = () => preset.value as PresetName;
  const resetFields: ((t: Tuning) => void)[] = [];
  let level: Difficulty = 'normal';

  function update<K extends keyof Tuning>(key: K, value: Tuning[K]) {
    const values = (edits[selected()] ??= {});
    const current = (values[level] ??= {});
    current[key] = value;
    change();
  }

  function group(title: string) {
    const group = document.createElement('fieldset');
    const legend = document.createElement('legend');
    legend.textContent = title;
    const fields = document.createElement('div');
    fields.className = 'tuning-fields';
    group.append(legend, fields);
    root.append(group);
    return fields;
  }

  function number(root: HTMLElement, label: string, min: number, max: number, step: number) {
    const field = document.createElement('label');
    const el = document.createElement('input');
    el.type = 'number';
    el.inputMode = step < 1 ? 'decimal' : 'numeric';
    el.min = String(min);
    el.max = String(max);
    el.step = String(step);
    field.append(label, el);
    root.append(field);
    return el;
  }

  function scalar(root: HTMLElement, key: keyof typeof tuningLimits, label: string, percent = false) {
    const multiplier = percent ? 100 : 1;
    const [min, max] = tuningLimits[key];
    const el = number(root, label, min * multiplier, max * multiplier, key === 'mpm' ? 0.1 : 1);
    el.id = 'tune-' + key;
    el.oninput = () => { if (el.value && el.validity.valid) update(key, el.valueAsNumber / multiplier); };
    el.onblur = sync;
    resetFields.push((t) => { el.value = String(Math.round(t[key] * multiplier * 10) / 10); });
  }

  function range(root: HTMLElement, key: keyof typeof tuningRanges, unit: string) {
    const [min, max] = tuningRanges[key];
    const a = number(root, '최소 ' + unit, min, max, 1);
    const b = number(root, '최대 ' + unit, min, max, 1);
    a.id = 'tune-' + key + '-min';
    b.id = 'tune-' + key + '-max';
    a.oninput = b.oninput = () => {
      if (!a.value || !b.value || !a.validity.valid || !b.validity.valid) return;
      const low = a.valueAsNumber, high = b.valueAsNumber;
      if (low <= high) update(key, [low, high]);
    };
    a.onblur = b.onblur = sync;
    resetFields.push((t) => { a.value = String(t[key][0]); b.value = String(t[key][1]); });
  }

  function mix(root: HTMLElement, key: 'bodyMix' | 'punchMix', labels: readonly string[]) {
    const fields = labels.map((label, i) => {
      const el = number(root, label, 0, 100, 1);
      el.id = `tune-${key}-${i}`;
      return el;
    });
    for (const el of fields) {
      el.oninput = () => {
        if (!fields.every((field) => field.value && field.validity.valid)) return;
        const [a, b, c, d] = fields.map((field) => field.valueAsNumber);
        if (a + b + c + d > 0) update(key, [a, b, c, d]);
      };
      el.onblur = sync;
    }
    resetFields.push((t) => fields.forEach((el, i) => { el.value = String(t[key][i]); }));
  }

  const body = group('몸 동작');
  scalar(body, 'mpm', '기본 분당 횟수');
  mix(group('몸 동작 구성 (%)'), 'bodyMix', ['스쿼트', '위빙', '스텝', '가드']);
  const squat = group('스쿼트와 좌우 이동');
  range(squat, 'squatBeats', '버티기(박)');
  scalar(squat, 'squatGap', '스쿼트 사이(초)');
  scalar(squat, 'weaveMs', '좌우 전환(밀리초)');
  scalar(squat, 'weaveMax', '위빙 연속 최대');
  scalar(squat, 'stepMax', '스텝 연속 최대');
  const combos = group('콤보');
  range(combos, 'comboLength', '타수');
  scalar(combos, 'repeats', '반복 횟수');
  scalar(combos, 'sameHandMax', '같은 손 연속 최대');
  scalar(combos, 'comboBodyChance', '끝에 몸 동작 붙이기(%)', true);
  mix(group('펀치 구성 (%)'), 'punchMix', ['스트레이트', '훅', '올려치기', '내려치기']);
  const pacing = group('강약과 휴식');
  scalar(pacing, 'intensity', '강약 세기(%)', true);
  scalar(pacing, 'shortRest', '짧은 휴식(박)');
  scalar(pacing, 'midRest', '중간 휴식(박)');

  function sync() {
    const values = resolveTuning({ preset: selected(), tuning: edits[selected()] }, level);
    for (const set of resetFields) set(values);
  }

  preset.onchange = () => { sync(); change(); };
  return {
    restore(saved?:{tuning?:Partial<Record<Difficulty,Partial<Tuning>>>}) {edits={};if(saved?.tuning) edits[selected()]=structuredClone(saved.tuning);sync();},
    select(d: Difficulty) { level = d; sync(); },
    settings: () => ({ preset: selected(), tuning: edits[selected()] }),
  };
}
