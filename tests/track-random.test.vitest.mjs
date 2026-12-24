/**
 *
 *	@Project: @cldmv/digby-ext-health
 *	@Filename: tests/track-random.test.vitest.mjs
 *	@Date: 2026-12-24T00:38:53-08:00 (1798101533)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-24T00:38:53-08:00 (1798101533)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { describe, expect, it } from "vitest";
import { createHash } from "node:crypto";
import { PARTS } from "../src/lib/parts.mjs";
import { track } from "../src/lib/track.mjs";

/*
 * 500 random days of findings that come, go and change, parts that can't be read, malformed entries and restarts.
 * After every round the result is checked against the test's own record of what was reported. Four faults are built in
 * by changing what goes into `track` or what comes out of it, to show that the checks find them.
 */

const SEED = 0x18c0ffee;
const DAYS = 500;
const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const T0 = Date.parse("2026-01-01T00:00:00.000Z");
const RANK = { none: 0, note: 1, risk: 2, outage: 3 };
const NAMES = PARTS.map((part) => part.name);
const WORDS = ["down", "listener", "stale", "source"];

/** mulberry32. Counts the draws and watches for the first eight coming round again. */
function generator(seed) {
	let state = seed >>> 0;
	const first = [];
	const last = [];
	const stats = { draws: 0, repeats: 0 };
	const random = () => {
		state = (state + 0x6d2b79f5) >>> 0;
		let t = state;
		t = Math.imul(t ^ (t >>> 15), t | 1);
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
		const value = (t ^ (t >>> 14)) >>> 0;
		stats.draws++;
		if (first.length < 8) first.push(value);
		last.push(value);
		if (last.length > 8) last.shift();
		if (stats.draws > 8 && last[7] === first[7] && last.every((one, index) => one === first[index])) stats.repeats++;
		return value / 4294967296;
	};
	return { random, stats };
}

const between = (random, low, high) => low + Math.floor(random() * (high - low + 1));
const pick = (random, list) => list[Math.floor(random() * list.length)];

function shuffled(random, list) {
	const copy = [...list];
	for (let i = copy.length - 1; i > 0; i--) {
		const j = Math.floor(random() * (i + 1));
		[copy[i], copy[j]] = [copy[j], copy[i]];
	}
	return copy;
}

const nameOf = (finding) => `${finding.code} ${finding.subject}`;

/** The course of one finding over the day: from when it has which weight and `since`. */
function course(random, length) {
	const segments = [];
	const flapping = random() < 0.4;
	const period = pick(random, [1, 5, 12, 15, 20, 45]) * MINUTE;
	const high = pick(random, ["risk", "outage"]);
	const low = pick(random, ["none", "none", "note", "risk"]);
	let time = between(random, 0, 120) * MINUTE;
	let on = true;
	while (time < length) {
		const weight = flapping ? (on ? high : low) : pick(random, ["none", "note", "risk", "outage"]);
		segments.push({ from: time, weight, since: new Date(T0 + time - between(random, -5, 60) * MINUTE).toISOString() });
		time += flapping ? period : random() < 0.6 ? between(random, 30, 900) * 1000 : between(random, 15, 180) * MINUTE;
		on = !on;
	}
	return segments;
}

const at = (segments, time) => segments.findLast((segment) => segment.from <= time);

/** The rounds of one day: what each part answers, when there is a restart, and what has been closed. */
function day(random) {
	const findings = Array.from({ length: between(random, 1, 12) }, (_, index) => {
		const part = random() < 0.12 ? "app" : pick(random, NAMES);
		const code = part === "app" ? "app.deploy" : `${part}.${pick(random, WORDS)}`;
		return {
			part,
			code,
			subject: `s${index}`,
			segments: course(random, DAY),
			closedAt: code === "app.deploy" && random() < 0.6 ? between(random, 60, 1200) * MINUTE : null
		};
	});
	const outages = new Map(
		[...NAMES, "app"].map((part) => [
			part,
			Array.from({ length: between(random, 0, 3) }, () => {
				const from = between(random, 0, 1440) * MINUTE;
				const length = random() < 0.9 ? between(random, 30, 2700) * 1000 : between(random, 45, 200) * MINUTE;
				const kind = random();
				return { from, to: from + length, state: kind < 0.7 || part === "app" ? "failed" : kind < 0.9 ? "missing" : "absent" };
			})
		])
	);

	const rounds = [];
	let time = 0;
	while (time < DAY) {
		const results = [...NAMES, "app"].map((part) => {
			const outage = outages.get(part).find((one) => one.from <= time && time < one.to);
			const result = { part, state: outage?.state ?? "read", findings: [], bad: 0, unnamed: false, why: null, broken: [] };
			if (result.state === "failed") result.why = pick(random, ["error", "slow", "shape"]);
			if (result.state !== "read") return result;
			for (const finding of findings) {
				const now = finding.part === part ? at(finding.segments, time) : undefined;
				if (!now || now.weight === "none") continue;
				const { code, subject } = finding;
				if (part !== "app" && random() < 0.02) {
					result.bad++;
					if (random() < 0.3) result.unnamed = true;
					else result.broken.push({ code, subject });
				} else {
					const weight = part === "app" ? "risk" : now.weight;
					result.findings.push({ code, subject, weight, since: now.since, values: { n: between(random, 0, 9) } });
				}
			}
			return result;
		});
		const resolved = findings.filter((finding) => finding.closedAt !== null && finding.closedAt <= time).map((finding) => finding.subject);
		rounds.push({ now: T0 + time, results, resolved, restart: rounds.length > 0 && random() < 0.01 });
		time += random() < 0.6 ? between(random, 10, 120) * 1000 : between(random, 2, 20) * MINUTE;
	}
	return rounds;
}

const FAULTS = {
	"a failed part read as an empty list": {
		round: (results) => results.map((result) => (result.state === "failed" ? { ...result, state: "read" } : result))
	},
	"held lowered to the last weight": {
		out: (before, after) => ({
			...after,
			open: after.open.map((one) => {
				const old = before?.open.find((other) => other.id === one.id);
				const dropped = old && RANK[one.held.weight] < RANK[old.held.weight];
				return dropped && one.seen.weight !== "none" ? { ...one, held: { ...one.held, weight: one.seen.weight } } : one;
			})
		})
	},
	"falls not taken over by the next occurrence": {
		out: (before, after) => ({
			...after,
			open: after.open.map((one) => (before?.open.some((other) => other.id === one.id) ? one : { ...one, falls: [] }))
		})
	},
	"below taken from the store after a restart": {
		previous: (previous) => ({ ...previous, parts: previous.parts ?? {} })
	}
};

/** A result without ids, with `save` as names. */
function nameless(result) {
	const names = new Map([...result.open, ...result.ended].map((one) => [one.id, nameOf(one)]));
	const strip = ({ id, ...rest }) => rest;
	return JSON.stringify([result.open.map(strip), result.ended.map(strip), [...NAMES, "app"].map((part) => result.parts[part]), result.save.map((id) => names.get(id))]);
}

/**
 * Run one day and check every round. Answers the first thing found wrong, or null.
 */
function check(rounds, random, seen, fault = {}) {
	let previous = null;
	let count = 0;
	const id = () => `id-${++count}`;
	const store = new Map();
	const used = new Set();
	const reports = new Map();
	const falls = new Map();
	const quick = new Map();
	let restartedAt = 0;

	for (const [index, round] of rounds.entries()) {
		const { now, results, resolved } = round;
		if (round.restart) {
			const stored = [...store.values()].map((text) => JSON.parse(text));
			previous = { open: stored.filter((one) => one.ended === null), ended: stored.filter((one) => one.ended !== null) };
			restartedAt = now;
			seen.restarts++;
		}
		let given = previous;
		if (previous && fault.previous) given = fault.previous(previous);
		const passed = fault.round ? fault.round(results) : results;
		let after = track(given, passed, { now, id, resolved });
		if (fault.out) after = fault.out(previous, after);
		const wrong = (what) => `round ${index}: ${what}`;

		const before = new Map((previous?.open ?? []).map((one) => [one.id, one]));
		const open = new Map(after.open.map((one) => [one.id, one]));
		const ended = new Map(after.ended.map((one) => [one.id, one]));
		const about = (one) => results.find((result) => result.part === (one.code === "health.source" ? one.subject : one.part));
		const closed = (one) => one.code === "app.deploy" && resolved.includes(one.subject);

		if (new Set(after.open.map(nameOf)).size !== after.open.length) return wrong("two open with one code and subject");
		for (const one of after.open) {
			if (one.held.weight === "none" || RANK[one.held.weight] < RANK[one.seen.weight]) return wrong(`held below seen: ${nameOf(one)}`);
			if (before.has(one.id)) continue;
			if (used.has(one.id)) return wrong(`an id used twice: ${one.id}`);
			used.add(one.id);
			if (one.code === "health.source") seen.sources++;
		}

		// The test's own record: what each round said about each finding that is or was open.
		for (const one of new Map([...before, ...open]).values()) {
			const result = about(one);
			let weight = null;
			if (one.code === "health.source") weight = result.state === "read" ? 0 : result.state === "failed" ? 2 : null;
			else if (result.state === "read") {
				const found = result.findings.find((finding) => nameOf(finding) === nameOf(one));
				const broken = result.broken.some((bad) => nameOf(bad) === nameOf(one));
				const unsure = result.unnamed || one.code === "app.deploy";
				// A malformed entry is there: whatever it says, the time since it went or got better starts anew.
				weight = found ? RANK[found.weight] : broken ? Infinity : unsure ? null : 0;
			}
			if (weight === null) continue;
			if (!reports.has(nameOf(one))) reports.set(nameOf(one), []);
			reports.get(nameOf(one)).push({ now, weight });
		}

		for (const one of before.values()) {
			const name = nameOf(one);
			const next = open.get(one.id) ?? ended.get(one.id);
			const result = about(one);
			const unreadable = result.state === "failed" || result.state === "missing";
			if (!next) return wrong(`lost: ${name}`);
			if (!open.has(one.id) && unreadable && !closed(one)) return wrong(`over while unread: ${name}`);
			if (unreadable && !closed(one) && one.code !== "health.source") {
				if (next.held.weight !== one.held.weight || next.seen.weight !== one.seen.weight) return wrong(`changed while unread: ${name}`);
			}
			if (RANK[next.held.weight] >= RANK[one.held.weight]) continue;
			const recent = (falls.get(name) ?? []).filter((time) => now - time < DAY);
			falls.set(name, [...recent, now]);
			if (result.state === "absent" || closed(one)) continue;
			const list = reports.get(name) ?? [];
			let since = null;
			for (let i = list.length - 1; i >= 0 && list[i].weight <= RANK[next.held.weight] && list[i].now >= restartedAt; i--) since = list[i].now;
			// Counted first and without the falls: a `track` that never takes the 6 hours is caught here too.
			if (since !== null && now - since < 6 * 60 * MINUTE) {
				const times = [...(quick.get(name) ?? []).filter((time) => now - time < DAY), now];
				quick.set(name, times);
				if (times.length > 2) return wrong(`a third short step down in a day: ${name}`);
			}
			const quiet = recent.length >= 2 ? 6 * 60 * MINUTE : 10 * MINUTE;
			if (since === null || now - since < quiet) return wrong(`held went down early: ${name}`);
			seen.drops++;
			if (recent.length >= 2) seen.long++;
		}

		if (!fault.round && !fault.out && !fault.previous) {
			const mixed = previous && {
				...previous,
				open: shuffled(random, previous.open),
				ended: shuffled(random, previous.ended)
			};
			const other = shuffled(random, results).map((result) => ({ ...result, findings: shuffled(random, result.findings) }));
			let others = count;
			const again = track(mixed, other, { now, id: () => `other-${++others}`, resolved });
			if (nameless(again) !== nameless(after)) return wrong("shuffled lists gave another result");
			const repeated = track(after, results, { now, id, resolved });
			if (repeated.save.length !== 0) return wrong("a repeated round saved something");
			if (JSON.stringify({ ...repeated, save: after.save }) !== JSON.stringify(after)) return wrong("a repeated round changed something");
		}

		for (const saved of after.save) {
			const one = open.get(saved) ?? ended.get(saved);
			if (!one) return wrong(`save names nothing: ${saved}`);
			store.set(saved, JSON.stringify(one));
		}
		previous = after;
		seen.rounds++;
	}
	return null;
}

const counters = () => ({ rounds: 0, restarts: 0, drops: 0, long: 0, sources: 0 });

describe("what health remembers, over random days", () => {
	it("row 31: 500 random days hold, and the four built-in faults are found", { timeout: 900_000 }, () => {
		const { random, stats } = generator(SEED);
		const different = new Set();
		const days = [];
		const seen = counters();
		const problems = [];
		for (let number = 0; number < DAYS; number++) {
			const rounds = day(random);
			different.add(createHash("sha256").update(JSON.stringify(rounds)).digest("hex"));
			if (days.length < 100) days.push(rounds);
			const problem = check(rounds, random, seen);
			if (problem) {
				problems.push(`day ${number}: ${problem}`);
				break;
			}
		}
		console.log(
			`track-random: seed=0x${SEED.toString(16)} days=${DAYS} different=${different.size} rounds=${seen.rounds} ` +
				`restarts=${seen.restarts} drops=${seen.drops} long=${seen.long} sources=${seen.sources} draws=${stats.draws}`
		);
		expect(problems, "random days").toEqual([]);
		expect(different.size).toBe(DAYS);
		expect([stats.repeats, stats.draws < 2 ** 32], "the generator came round").toEqual([0, true]);
		for (const [what, count] of Object.entries(seen)) expect(count, `never happened: ${what}`).toBeGreaterThan(0);

		for (const [what, fault] of Object.entries(FAULTS)) {
			let found = null;
			for (const [number, rounds] of days.entries()) {
				const problem = check(rounds, random, counters(), fault);
				if (problem) {
					found = `day ${number}: ${problem}`;
					break;
				}
			}
			console.log(`fault ${found ? "found" : "NOT FOUND"}: ${what}${found ? ` (${found})` : ""}`);
			expect(found, `not found: ${what}`).not.toBe(null);
		}
	});
});
