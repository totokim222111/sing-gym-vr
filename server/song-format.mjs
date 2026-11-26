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
	for (const note of chart.notes) if (note.k === "punch") hits.push(note.t);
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
// src/game/punchLayout.ts
/** Authored low, mid and high rows define the height bands independently of calibration. */
function directionAtHeight(row, direction) {
	if (row === "high" && direction.startsWith("D") || row === "low" && direction.startsWith("U")) return "F";
	return direction;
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
const contactAngles = {
	wide: 88,
	normal: 82,
	narrow: 72
};
const openingCos = (extra) => Object.fromEntries(Object.entries(contactAngles).map(([key, deg]) => [key, Math.cos((deg + extra) * Math.PI / 180)]));
openingCos(0);
openingCos(24);
function allowedDirection(hand, dir) {
	return dir === "F" || dir === "U" || dir === "D" || (hand === "L" ? dir === "R" || dir === "UR" || dir === "DR" : dir === "L" || dir === "UL" || dir === "DL");
}
// src/game/bodyJudge.ts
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
	for (const note of chart.notes) if (note.k === "punch") contacts.push({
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
// src/songs/format.ts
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
function readChart(value) {
	const c = value;
	if (!c || c.format !== 2 || !Array.isArray(c.notes) || !(c.duration > 0) || !(c.bpm > 0) || ![
		"easy",
		"normal",
		"hard"
	].includes(c.difficulty?.id)) throw Error("format 2 채보가 필요합니다.");
	let previous = -Infinity;
	let notes;
	for (const [index, n] of c.notes.entries()) {
		if (!Number.isFinite(n.t) || n.t < previous || n.t < 0 || !Number.isFinite(n.b)) throw Error("노트 시각이 올바르지 않습니다.");
		previous = n.t;
		if (n.k === "punch") {
			if (!Object.hasOwn(DIRECTIONS, n.dir) || !["L", "R"].includes(n.hand) || ![
				"low",
				"mid",
				"high"
			].includes(n.row) || !(n.hand === "L" ? [-1, 0] : [0, 1]).includes(n.col)) throw Error("방향·손·위치가 올바르지 않은 채보입니다.");
			const direction = directionAtHeight(n.row, n.dir);
			if (!allowedDirection(n.hand, direction)) throw Error("방향·손·위치가 올바르지 않은 채보입니다.");
			if (direction !== n.dir) {
				notes ??= c.notes.slice();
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
	const bodies = c.notes.filter((note) => note.k !== "punch");
	let nextBody = 0;
	let active = [];
	for (const note of c.notes) {
		if (note.k !== "punch") continue;
		while (bodies[nextBody]?.t <= note.t) active.push(bodies[nextBody++]);
		active = active.filter((body) => bodyEnd(body) >= note.t - 1e-9);
		if (active.some((body) => !isSquatPunch(body, note) && (body.t >= 5 || note.t < 5))) throw Error("몸 동작 중에는 긴 스쿼트의 유지 구간에서만 낮은 직선 펀치나 훅을 배치할 수 있습니다.");
	}
	return notes ? {
		...c,
		notes
	} : c;
}
export { audioName, noteStats, readChart, songId, validId };
