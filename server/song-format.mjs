// src/records/chartStats.ts
const bodyCounts = () => ({
	squat: 0,
	weave: 0,
	step: 0,
	guard: 0
});
function guardTime(note, index) {
	return note.t + index * note.interval;
}
function chartStats(chart) {
	const body = bodyCounts();
	const hits = [];
	for (const note of chart.notes) if (note.k === "punch" || note.k === "slash") hits.push(note.t);
	else {
		body[note.k]++;
		if (note.k === "guard") for (let i = 0; i < note.count; i++) hits.push(guardTime(note, i));
	}
	hits.sort((a, b) => a - b);
	let peak = 0;
	for (let left = 0, right = 0; left < hits.length; left++) {
		while (right < hits.length && hits[right] < hits[left] + 10 - 1e-7) right++;
		peak = Math.max(peak, right - left);
	}
	return {
		duration: chart.duration,
		avgHPM: chart.duration > 0 ? hits.length * 60 / chart.duration : 0,
		peakHPM: peak * 6,
		body
	};
}
// src/game/playerHeight.ts
const shoulderHeight = (eye) => .875 * eye;
// src/game/punchLayout.ts
const DEFAULT_ORB_SCALE = 1.25;
const PAD_RADIUS = .16;
const orbRadius = (scale = DEFAULT_ORB_SCALE) => PAD_RADIUS * scale;
/** Authored low, mid and high rows define the height bands independently of calibration. */
function directionAtHeight(row, direction) {
	if (row === "high" && direction.startsWith("D") || row === "low" && direction.startsWith("U")) return "F";
	return direction;
}
const MAX_PUNCH_X = .3;
const PAIR_CLEARANCE = .04;
const SHELL_RADIUS = .19;
const punchHeightFloor = (dir, eye) => dir.startsWith("U") ? Math.min(shoulderHeight(eye) - .12, eye - .03 - PAD_RADIUS * 2) : .55 * eye;
/** A down strike's centre stays at least this far below shoulder height, but never under its 0.55 × eye floor. */
const DOWN_CEILING = .33;
const punchHeightCeiling = (dir, eye, radius) => Math.min(eye - .03 - radius, dir.startsWith("D") ? Math.max(shoulderHeight(eye) - DOWN_CEILING, .55 * eye) : Infinity);
const placement = {
	straight: {
		x: [.09, .15],
		y: {
			low: -.02,
			mid: .01,
			high: .04
		},
		depth: .8
	},
	hook: {
		x: [.12, .2],
		y: {
			low: -.04,
			mid: -.01,
			high: .02
		},
		depth: .72
	},
	upper: {
		x: [.08, .14],
		y: {
			low: .02,
			mid: .035,
			high: .055
		},
		depth: .72
	},
	down: {
		x: [.1, .17],
		y: {
			low: -.46,
			mid: -.42,
			high: -.38
		},
		depth: .72
	}
};
function punchPoint(note, eye, reach, scale, offsetCm = 0) {
	const family = note.dir === "F" ? "straight" : note.dir.startsWith("U") ? "upper" : note.dir.startsWith("D") ? "down" : "hook";
	const { x, y, depth } = placement[family], offset = offsetCm / 100, ceiling = eye - .03;
	const desired = shoulderHeight(eye) + offset + y[note.row];
	let actualScale = scale, center = desired;
	if (family === "upper" || family === "down") {
		const floor = punchHeightFloor(note.dir, eye);
		if (family === "down") actualScale = Math.min(scale, (ceiling - floor) / PAD_RADIUS);
		center = Math.max(floor, desired);
	}
	center = Math.min(center, punchHeightCeiling(note.dir, eye, orbRadius(actualScale)));
	return {
		x: (note.hand === "L" ? -1 : 1) * x[note.col === 0 ? 0 : 1],
		y: center,
		z: -depth * reach,
		scale: actualScale
	};
}
function squatPunchIndices(notes) {
	const indices = /* @__PURE__ */ new Map();
	let active = [];
	for (const [i, note] of notes.entries()) if (note.k === "squat") {
		active = active.filter((entry) => entry.note.t + entry.note.len >= note.t);
		active.unshift({
			note,
			index: i
		});
	} else if (note.k === "punch") {
		const owner = active.find((entry) => isSquatPunch(entry.note, note));
		if (owner) indices.set(i, owner.index);
	}
	return indices;
}
function layoutPunches(notes, eye, reach, scale, offsetCm = 0, difficulty = "normal", depth = "normal", squatEyes) {
	const owners = squatPunchIndices(notes);
	const pointAt = (note, i, size) => {
		const point = punchPoint(note, eye, reach, size, offsetCm);
		const owner = owners.get(i);
		if (owner === void 0) return point;
		const reference = squatEyes?.get(owner) ?? {
			eye,
			depth
		};
		const line = squatLine(reference.eye, difficulty, reference.depth);
		point.squatEye = squatPoseEye(reference.eye, difficulty, reference.depth);
		const chest = shoulderHeight(point.squatEye) - .06 + offsetCm / 100;
		const ceiling = line + HEAD_CLEARANCE - SQUAT_TUNNEL_SKIRT - SHELL_RADIUS * size - .025;
		point.y = Math.min(chest, ceiling);
		return point;
	};
	const points = notes.map((note, i) => note.k === "punch" ? pointAt(note, i, scale) : void 0);
	for (let i = 0; i < notes.length; i++) {
		const a = points[i];
		if (!a) continue;
		for (let j = i + 1; j < notes.length && notes[j].t - notes[i].t <= .120000001; j++) {
			const b = points[j];
			if (!b || a.x * b.x > 0) continue;
			const needed = (a.scale + b.scale) * SHELL_RADIUS + PAIR_CLEARANCE;
			const gap = Math.abs(a.x - b.x);
			if (gap >= needed) continue;
			const left = a.x < 0 ? a : b, right = a.x < 0 ? b : a, wanted = Math.min(2 * MAX_PUNCH_X, needed);
			const l = Math.min(MAX_PUNCH_X, Math.max(-left.x + (wanted - gap) / 2, wanted - MAX_PUNCH_X));
			left.x = -l;
			right.x = Math.min(MAX_PUNCH_X, Math.max(right.x, wanted - l));
			if (needed > wanted) {
				const factor = (wanted - PAIR_CLEARANCE) / (needed - PAIR_CLEARANCE);
				a.scale *= factor;
				b.scale *= factor;
			}
		}
	}
	for (let i = 0; i < notes.length; i++) {
		const n = notes[i], point = points[i];
		if (n.k === "punch" && point && point.scale !== scale) point.y = pointAt(n, i, point.scale).y;
	}
	return points;
}
function tiltForward(x, y, degrees) {
	const angle = degrees * Math.PI / 180, plane = Math.cos(angle);
	return [
		x * plane,
		y * plane,
		-Math.sin(angle)
	];
}
const DIRECTIONS = {
	F: [
		0,
		0,
		-1
	],
	U: tiltForward(0, 1, 15),
	D: tiltForward(0, -1, 35),
	L: tiltForward(-1, 0, 15),
	R: tiltForward(1, 0, 15),
	UL: tiltForward(-Math.SQRT1_2, Math.SQRT1_2, 15),
	UR: tiltForward(Math.SQRT1_2, Math.SQRT1_2, 15),
	DL: tiltForward(-Math.SQRT1_2, -Math.SQRT1_2, 35),
	DR: tiltForward(Math.SQRT1_2, -Math.SQRT1_2, 35)
};
const CORE_GLOW_DIAMETER = .7;
const diameterAngle = (ratio) => Math.asin(ratio) * 180 / Math.PI;
diameterAngle(CORE_GLOW_DIAMETER);
Object.fromEntries(Object.entries({
	wide: 88,
	normal: 82,
	narrow: 72
}).map(([key, deg]) => [key, Math.cos(deg * Math.PI / 180)]));
function allowedDirection(hand, dir) {
	return dir === "F" || dir === "U" || dir === "D" || (hand === "L" ? dir === "R" || dir === "UR" || dir === "DR" : dir === "L" || dir === "UL" || dir === "DL");
}
// src/game/bodyJudge.ts
const duckScale = {
	shallow: .75,
	normal: 1,
	deep: 1.25
};
const squatLine = (eye, difficulty, depth = "normal") => eye - (difficulty === "easy" ? .16 : .22) * duckScale[depth];
const SQUAT_TUNNEL_SKIRT = .12;
const squatPoseEye = (eye, difficulty, depth) => squatLine(eye, difficulty, depth) - .105;
const HEAD_CLEARANCE = .11;
const bodyEnd = (n) => n.t + (n.k === "squat" ? n.len : n.k === "guard" ? (n.count - 1) * n.interval : n.k === "weave" ? .25 : 0);
function inSquatPunchWindow(body, time) {
	return body?.k === "squat" && body.len >= 2 && time >= body.t + .6 - 1e-9 && time <= bodyEnd(body) - .4 + 1e-9;
}
function isSquatPunch(body, punch) {
	return inSquatPunchWindow(body, punch.t) && punch.row === "low" && (punch.dir === "F" || punch.dir === (punch.hand === "L" ? "R" : "L"));
}
const bodyUnits = (kind, len = 0) => kind === "squat" ? 2.5 + len : kind === "weave" ? 2 : kind === "step" ? 1.2 : .6;
// src/records/estimate.ts
/** Same 10 s load/MET model as RunStats, with chart contacts and fixed effort 1. */
function estimateKcal(chart, weight = 0) {
	const contacts = [];
	for (const note of chart.notes) if (note.k === "punch" || note.k === "slash") contacts.push({
		time: note.t,
		units: 1
	});
	else if (note.k === "guard") for (let i = 0; i < note.count; i++) contacts.push({
		time: guardTime(note, i),
		units: bodyUnits(note.k)
	});
	else {
		const len = note.k === "squat" ? note.len : 0;
		const time = note.t + (note.k === "weave" ? .25 : len);
		contacts.push({
			time,
			units: bodyUnits(note.k, len)
		});
	}
	contacts.sort((a, b) => a.time - b.time);
	const kg = Number.isFinite(weight) && weight > 0 ? weight : 65;
	let kcal = 0;
	let load = 0;
	let first = 0;
	let end = 0;
	for (let t = 0; t < chart.duration; t += .1) {
		while (end < contacts.length && contacts[end].time <= t) load += contacts[end++].units;
		while (first < end && contacts[first].time <= t - 10) load -= contacts[first++].units;
		const met = Math.min(11, 2.5 + 2.05 * Math.max(0, load) / 10);
		kcal += met * 3.5 * kg / 200 * (Math.min(.1, chart.duration - t) / 60);
	}
	return kcal;
}
// src/game/swordLayout.ts
const SWORD_PLANE = -.95;
const SWORD_BEAD_RATIO = .95;
const slashRadius = (scale) => SWORD_BEAD_RATIO * orbRadius(scale);
/** Distance between neighbouring lanes and between rows (m) at the default target size and 100% spread. */
const SWORD_LANE = .5;
const SWORD_ROW = .48;
/**
* The middle row sits this far below the eyes. With the row distance above, the top row is over the
* eye line and the middle row under it, so the slot at eye height stays open and the next targets
* stay in sight. No target goes below the floor height.
*/
const SWORD_MIDDLE_DROP = .34;
const SWORD_FLOOR = .45;
/** Four equal lanes: columns −2, −1, +1, +2 stand at ∓1.5 and ∓0.5 lanes. Column 0 only occurs in old charts. */
const laneOf = (col) => Math.sign(col) * (Math.abs(col) - .5);
/** `spread` scales both spacings about the field's centre (between the inner lanes, middle row). */
function slashPoint(note, eye, scale, spread = 1) {
	return {
		x: laneOf(note.col) * SWORD_LANE * spread * scale / 1.25,
		y: Math.max(SWORD_FLOOR, eye - SWORD_MIDDLE_DROP + (note.row - 1) * SWORD_ROW * spread),
		z: SWORD_PLANE,
		scale
	};
}
const cutAxes = {
	U: [0, 1],
	D: [0, -1],
	L: [-1, 0],
	R: [1, 0],
	UL: [-Math.SQRT1_2, Math.SQRT1_2],
	UR: [Math.SQRT1_2, Math.SQRT1_2],
	DL: [-Math.SQRT1_2, -Math.SQRT1_2],
	DR: [Math.SQRT1_2, -Math.SQRT1_2],
	any: [0, 0]
};
function withNoteRates(chart, notes) {
	const stats = chartStats({
		...chart,
		notes
	});
	return {
		...chart,
		notes,
		difficulty: {
			...chart.difficulty,
			avgHPM: Number(stats.avgHPM.toFixed(2)),
			peakHPM: stats.peakHPM
		}
	};
}
function continuation(n) {
	return n?.k === "slash" && n.arc === true;
}
function notesWithoutSwordArcs(chart) {
	return chart.mode === "sword" && chart.notes.some(continuation) ? chart.notes.filter((n) => !continuation(n)) : chart.notes;
}
function readChart(value) {
	return checkedChart(value, false);
}
function checkedChart(value, repairGuards) {
	const c = value;
	if (!c || c.format !== 2 || !Array.isArray(c.notes) || !(c.duration > 0) || !(c.bpm > 0) || ![
		"easy",
		"normal",
		"hard"
	].includes(c.difficulty?.id)) throw Error("format 2 채보가 필요합니다.");
	if (c.mode !== void 0 && c.mode !== "sword") throw Error("알 수 없는 모드입니다.");
	if (c.mode === "sword" && c.draft !== void 0 && c.draft !== true) throw Error("임시 채보 표기를 확인하세요.");
	const playable = notesWithoutSwordArcs(c);
	let previous = -Infinity;
	let notes;
	for (const [index, n] of playable.entries()) {
		if (!Number.isFinite(n.t) || n.t < previous || n.t < 0 || !Number.isFinite(n.b)) throw Error("노트 시각이 올바르지 않습니다.");
		previous = n.t;
		if (n.k === "slash") {
			if (c.mode !== "sword" || !["L", "R"].includes(n.hand) || ![
				-2,
				-1,
				0,
				1,
				2
			].includes(n.col) || ![
				0,
				1,
				2
			].includes(n.row) || !Object.hasOwn(cutAxes, n.dir)) throw Error("베기 방향과 위치를 확인하세요.");
		} else if (c.mode === "sword" && (n.k === "punch" || n.k === "guard")) throw Error("소드 채보에 맞지 않는 동작입니다.");
		else if (n.k === "punch") {
			if (!Object.hasOwn(DIRECTIONS, n.dir) || !["L", "R"].includes(n.hand) || ![
				"low",
				"mid",
				"high"
			].includes(n.row) || !(n.hand === "L" ? [-1, 0] : [0, 1]).includes(n.col)) throw Error("방향·손·위치가 올바르지 않은 채보입니다.");
			const direction = directionAtHeight(n.row, n.dir);
			if (!allowedDirection(n.hand, direction)) throw Error("방향·손·위치가 올바르지 않은 채보입니다.");
			if (direction !== n.dir) {
				notes ??= playable.slice();
				notes[index] = {
					...n,
					dir: direction
				};
			}
		} else if (n.k === "squat") {
			if (!Number.isFinite(n.len) || n.len < 0 || n.len > 8 || n.t + n.len > c.duration) throw Error("스쿼트 길이가 올바르지 않습니다.");
		} else if (n.k === "weave") {
			if (!["LR", "RL"].includes(n.dir)) throw Error("위빙 방향이 올바르지 않습니다.");
		} else if (n.k === "step") {
			if (!["L", "R"].includes(n.side)) throw Error("스텝 방향이 올바르지 않습니다.");
		} else if (n.k === "guard") {
			if (!Number.isInteger(n.count) || n.count < 1 || n.count > 8 || !Number.isFinite(n.interval) || n.interval <= 0 || n.interval > 2 || n.t + (n.count - 1) * n.interval > c.duration) throw Error("가드 연타가 올바르지 않습니다.");
		} else throw Error("알 수 없는 타깃입니다.");
	}
	const bodies = playable.filter((note) => note.k !== "punch" && note.k !== "slash");
	let nextBody = 0;
	let active = [];
	for (const note of playable) {
		if (note.k !== "punch") continue;
		while (bodies[nextBody]?.t <= note.t) active.push(bodies[nextBody++]);
		active = active.filter((body) => bodyEnd(body) >= note.t - 1e-9);
		if (active.some((body) => !(repairGuards && body.k === "guard") && !isSquatPunch(body, note) && (body.t >= 5 || note.t < 5))) throw Error("몸 동작 중에는 긴 스쿼트의 유지 구간에서만 낮은 직선 펀치나 훅을 배치할 수 있습니다.");
	}
	if (playable !== c.notes) return withNoteRates(c, playable);
	return notes ? {
		...c,
		notes
	} : c;
}
// src/songs/format.ts
const difficulties = [
	"easy",
	"normal",
	"hard"
];
/** Song source kinds that are imported maps (never published to the public build). */
const importedKinds = ["beatsaver", "osu"];
const origin = (value) => {
	const o = value;
	if (!o || typeof o !== "object" || typeof o.from !== "string" || o.from.length > 40 || !(o.kept >= 0 && o.kept <= 1) || ![
		"as-is",
		"thinned",
		"auto",
		"approx"
	].includes(o.kind)) throw Error("가져온 맵의 난이도 정보를 확인해 주세요.");
	const count = (v) => Number.isInteger(v) && v >= 0 && v <= 1e6;
	if (o.approx !== void 0 && (o.kind !== "approx" || !o.approx || typeof o.approx !== "object" || !count(o.approx.dropped) || !count(o.approx.snapped))) throw Error("가져온 맵의 난이도 정보를 확인해 주세요.");
	return {
		from: o.from,
		kept: o.kept,
		kind: o.kind,
		...o.approx && { approx: {
			dropped: o.approx.dropped,
			snapped: o.approx.snapped
		} }
	};
};
/** Validate the optional `source` of a song record and return a clean copy. */
function readSongSource(value) {
	const s = value;
	const shape = !!s && typeof s === "object" && typeof s.id === "string" && typeof s.mapper === "string" && s.mapper.length <= 200 && typeof s.url === "string" && !!s.levels && typeof s.levels === "object";
	const beatsaver = shape && s.kind === "beatsaver" && /^[0-9a-z]{0,12}$/.test(s.id) && typeof s.hash === "string" && /^[0-9a-f]{0,64}$/.test(s.hash) && (s.url === "" || /^https:\/\/beatsaver\.com\/maps\/[0-9a-z]{1,12}$/.test(s.url));
	const osu = shape && s.kind === "osu" && /^[0-9]{0,10}$/.test(s.id) && (s.url === "" ? s.id === "" : s.url === "https://osu.ppy.sh/beatmapsets/" + s.id && s.id !== "");
	if (!beatsaver && !osu) throw Error("가져온 맵 정보를 확인해 주세요.");
	const levels = {
		boxing: {},
		sword: {}
	};
	for (const mode of ["boxing", "sword"]) {
		const group = s.levels[mode] ?? {};
		if (typeof group !== "object") throw Error("가져온 맵의 난이도 정보를 확인해 주세요.");
		for (const [d, o] of Object.entries(group)) {
			if (!difficulties.includes(d)) throw Error("가져온 맵의 난이도 정보를 확인해 주세요.");
			levels[mode][d] = origin(o);
		}
	}
	return s.kind === "osu" ? {
		kind: "osu",
		id: s.id,
		mapper: s.mapper,
		url: s.url,
		levels
	} : {
		kind: "beatsaver",
		id: s.id,
		hash: s.hash,
		mapper: s.mapper,
		url: s.url,
		levels
	};
}
const importedSong = (meta) => !!meta?.source && typeof meta.source === "object" && importedKinds.includes(meta.source.kind);
/** A song preview start in seconds: a finite value from 0 to 15 minutes, or undefined. */
const readPreview = (value) => typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 900 ? Math.round(value * 1e3) / 1e3 : void 0;
const audioName = /^[^/\\:\x00-\x1f]+\.(mp3|ogg|m4a|wav|flac)$/i;
function songId(title) {
	return title.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-+|-+$/g, "").slice(0, 72).replace(/-+$/, "");
}
function validId(id) {
	return !!id && id === songId(id) && !/^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i.test(id);
}
function noteStats(chart) {
	const stats = chartStats(chart);
	return {
		notes: chart.notes.length,
		hpm: Number(stats.avgHPM.toFixed(2)),
		bodyMoves: Object.values(stats.body).reduce((a, b) => a + b, 0),
		peakHPM: stats.peakHPM,
		kcalPerKg: estimateKcal(chart, 1)
	};
}
// src/game/modes.ts
const layoutSlashes = (notes, eye, _reach, scale, _offsetCm, _difficulty, _depth, _squatEyes, spread = 1) => notes.map((n) => n.k === "slash" ? slashPoint(n, eye, scale, spread) : void 0);
const modes = {
	boxing: {
		title: "복싱",
		objects: "orbs",
		layout: layoutPunches,
		radius: orbRadius,
		judge: "strikeTracked",
		catalog: (song) => song,
		prefix: "chart."
	},
	sword: {
		title: "듀얼 소드",
		objects: "swords",
		layout: layoutSlashes,
		radius: slashRadius,
		judge: "strikeBlade",
		catalog: (song) => song.sword,
		prefix: "chart.sword."
	}
};
const chartFile = (mode, difficulty) => modes[mode].prefix + difficulty + ".json";
export { audioName, chartFile, importedSong, noteStats, readChart, readPreview, readSongSource, songId, validId };
