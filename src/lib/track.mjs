/**
 *
 *	@Project: @cldmv/digby-ext-health
 *	@Filename: src/lib/track.mjs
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

/*
 * Which occurrence a finding is, how serious it counts, and whether it is over. Plain data in, plain data out: the
 * caller gives the time and the ids, and nothing given is changed.
 *
 * `seen` is what the owner says now. `held` is what counts: it goes up at once and goes down only after `seen` has been
 * lower for the whole quiet time. `below` says, for each step, since when `seen` has been lower than it.
 */

import { byName, nameOf, notAfter, rank, readDate, WEIGHTS } from "./entry.mjs";
import { partOf } from "./parts.mjs";

const MINUTE = 60_000;
const QUIET = 10 * MINUTE;
const QUIET_LONG = 6 * 60 * MINUTE;
const DAY = 24 * 60 * MINUTE;
const SOURCE_AFTER = 10 * MINUTE;
/** The weights `held` can stand at, highest first. */
const STEPS = WEIGHTS.slice(1).reverse();
const SOURCE = "health.source";
const DEPLOY = "app.deploy";

const iso = (time) => new Date(time).toISOString();

/** How long ago `from` was. A clock that was put back makes it 0, never less. */
const span = (from, now) => Math.max(0, now - Date.parse(from));

const lastDay = (falls, now) => falls.filter((time) => span(time, now) < DAY);

/** Ended ones with the same name stand in the order in which they ended. */
const byNameAndEnd = (a, b) => byName(a, b) || (a.ended < b.ended ? -1 : a.ended > b.ended ? 1 : 0);

/** For each step, since when `seen` has been lower than it: what `before` says, else `at`, and null where it isn't. */
function belowOf(before, weight, at) {
	const below = {};
	for (const step of STEPS) below[step] = rank(weight) < rank(step) ? (before?.[step] ?? at) : null;
	return below;
}

/** `seen` isn't known to be lower than any step. */
const NOT_LOWER = Object.freeze(belowOf(null, "outage", null));

/** `seen` and `below` once the owner says `weight`. `seen.since` moves only when the weight changes. */
function heard(occurrence, weight, at) {
	const last = occurrence.seen;
	return { seen: last.weight === weight ? last : { weight, since: at }, below: belowOf(occurrence.below, weight, at) };
}

/**
 * A stored occurrence as a restart takes it up. Nothing is known to have been lower, and what was stored of `seen` may
 * be days old or missing: only its weight counts, from now. The part follows from the code, so it needn't be stored.
 */
const restarted = (stored, at) => ({
	...stored,
	part: partOf(stored.code),
	seen: { weight: (stored.seen ?? stored.held).weight, since: at },
	below: NOT_LOWER
});

/** The part whose answer says something about an occurrence: `health.source` is about the part it names. */
export const about = (occurrence) => (occurrence.code === SOURCE ? occurrence.subject : occurrence.part);

function partState(previous, result, now) {
	const { state, why, bad } = result;
	let since = null;
	if (state !== "read") since = previous?.state === state ? previous.since : iso(now);
	return { state, since, why, bad };
}

/** The finding health itself reports for a part that can't be read. */
const source = (name, state) => ({ code: SOURCE, subject: name, weight: "risk", since: state.since, reason: state.why });

const sinceOf = (found, now) => {
	const time = readDate(found.since);
	return time === null ? null : notAfter(time, now);
};

function opened(part, found, falls, now, id) {
	const at = iso(now);
	return {
		id: id(),
		part,
		code: found.code,
		subject: found.subject,
		seen: { weight: found.weight, since: at },
		held: { weight: found.weight, since: at },
		below: belowOf(null, found.weight, at),
		since: iso(sinceOf(found, now) ?? now),
		ended: null,
		falls,
		reason: found.reason ?? null,
		values: found.values ?? null,
		link: found.link ?? null,
		unchecked: null
	};
}

/** An open occurrence after a round that says something about it: `found` is the entry, or null for "gone". */
function moved(occurrence, found, now) {
	const at = iso(now);
	const weight = found?.weight ?? "none";
	const { seen, below } = heard(occurrence, weight, at);
	let falls = lastDay(occurrence.falls ?? [], now);
	let held = occurrence.held;
	if (rank(weight) > rank(held.weight)) held = { weight, since: at };
	else {
		const quiet = falls.length >= 2 ? QUIET_LONG : QUIET;
		// The highest step `seen` has reached within the quiet time.
		const target = STEPS.find((step) => below[step] === null || span(below[step], now) < quiet) ?? "none";
		if (rank(target) < rank(held.weight)) {
			held = { weight: target, since: at };
			falls = [...falls, at];
		}
	}
	let since = occurrence.since;
	const reported = found ? sinceOf(found, now) : null;
	if (reported !== null && reported < Date.parse(since)) since = iso(reported);
	return {
		...occurrence,
		seen,
		held,
		below,
		falls,
		since,
		ended: held.weight === "none" ? below.note : null,
		reason: found ? (found.reason ?? null) : occurrence.reason,
		values: found ? (found.values ?? null) : occurrence.values,
		link: found ? (found.link ?? null) : occurrence.link,
		unchecked: null
	};
}

/** An occurrence that is over at once: its part isn't in the app, or an administrator closed it. */
function finished(occurrence, now) {
	const at = iso(now);
	const { seen, below } = heard(occurrence, "none", at);
	return {
		...occurrence,
		seen,
		held: { weight: "none", since: at },
		below,
		falls: [...lastDay(occurrence.falls ?? [], now), at],
		ended: below.note,
		unchecked: null
	};
}

/**
 * One round over what was open before.
 * @param {{ open: object[], ended: object[], parts?: object }|null} previous - the last result, or what was stored.
 *   Without `parts` it is a restart, and the stored `below` is worth nothing, nor is `seen.since`
 * @param {object[]} round - one result per part, as the reader and appFindings give them
 * @param {object} context
 * @param {number} context.now - milliseconds
 * @param {() => string} context.id - gives a new id
 * @param {string[]} [context.resolved] - subjects of `app.deploy` an administrator has closed
 * @returns {{ open: object[], ended: object[], parts: object, save: string[] }} `save` holds the ids of every
 *   occurrence that opened, changed `held` or ended
 */
export function track(previous, round, { now, id, resolved = [] }) {
	const restart = !previous?.parts;
	const closed = new Set(resolved);
	const at = iso(now);

	const results = new Map(round.map((result) => [result.part, result]));
	const parts = {};
	const reported = new Map();
	for (const result of round) {
		parts[result.part] = partState(previous?.parts?.[result.part], result, now);
		if (result.state !== "read") continue;
		for (const found of result.findings) reported.set(nameOf(found.code, found.subject), { part: result.part, found });
	}

	const closes = (finding) => finding.code === DEPLOY && closed.has(finding.subject);

	function carried(occurrence) {
		const result = results.get(about(occurrence));
		if (closes(occurrence)) return finished(occurrence, now);
		const kept = { ...occurrence, falls: lastDay(occurrence.falls ?? [], now) };
		if (!result) return kept;
		if (result.state === "absent") return finished(occurrence, now);
		if (occurrence.code === SOURCE) {
			// An open one comes back with any failure: its ten minutes were already served.
			if (result.state === "failed") return moved(occurrence, source(result.part, parts[result.part]), now);
			return result.state === "read" ? moved(occurrence, null, now) : kept;
		}
		if (result.state !== "read") return { ...kept, unchecked: occurrence.unchecked ?? at };
		const name = nameOf(occurrence.code, occurrence.subject);
		const hit = reported.get(name);
		if (hit) return moved(occurrence, hit.found, now);
		if (occurrence.code === DEPLOY) return { ...kept, unchecked: null };
		const broken = result.broken.some((bad) => nameOf(bad.code, bad.subject) === name);
		// Its entry is there and can't be used: that isn't "gone", so the quiet time starts anew after it. One that had
		// gone quiet is being said again, at a weight nobody can read: what counts, from now.
		if (broken) {
			const seen = occurrence.seen.weight === "none" ? { weight: occurrence.held.weight, since: at } : occurrence.seen;
			return { ...kept, seen, below: NOT_LOWER, unchecked: null };
		}
		if (result.unnamed) return { ...kept, unchecked: null };
		return moved(occurrence, null, now);
	}

	const open = [];
	const ended = [];
	const changed = [];
	const names = new Set();

	for (const before of previous?.open ?? []) {
		const occurrence = restart ? restarted(before, at) : before;
		names.add(nameOf(occurrence.code, occurrence.subject));
		const after = carried(occurrence);
		(after.held.weight === "none" ? ended : open).push(after);
		if (after.held.weight !== before.held.weight) changed.push(after);
	}

	const old = [];
	for (const occurrence of previous?.ended ?? []) {
		const falls = lastDay(occurrence.falls ?? [], now);
		if (falls.length > 0 || span(occurrence.ended, now) < DAY) old.push({ ...occurrence, falls });
	}

	/** A new occurrence takes over the falls of those before it with the same code and subject. */
	const fallsBefore = (name) => {
		const same = old.filter((occurrence) => nameOf(occurrence.code, occurrence.subject) === name);
		// All of them: after a clock was put back the latest `ended` isn't the newest occurrence.
		return [...new Set(same.flatMap((occurrence) => occurrence.falls))].sort();
	};

	const add = (part, found) => {
		const name = nameOf(found.code, found.subject);
		if (names.has(name) || closes(found)) return;
		names.add(name);
		const occurrence = opened(part, found, fallsBefore(name), now, id);
		open.push(occurrence);
		changed.push(occurrence);
	};

	for (const { part, found } of reported.values()) add(part, found);
	for (const result of round) {
		const state = parts[result.part];
		if (state.state === "failed" && span(state.since, now) >= SOURCE_AFTER) add("health", source(result.part, state));
	}

	open.sort(byName);
	const allEnded = [...old, ...ended].sort(byNameAndEnd);
	return { open, ended: allEnded, parts, save: changed.sort(byName).map((occurrence) => occurrence.id) };
}
