/**
 *
 *	@Project: @cldmv/digby-ext-health
 *	@Filename: src/lib/keeper.mjs
 *	@Date: 2026-12-24T02:11:34-08:00 (1798107094)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-24T02:11:34-08:00 (1798107094)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/*
 * What happens in a round: load, ask, `track`, save, announce, clear up. What is over, and how long an ended one is
 * still needed, is `track`'s answer.
 *
 * A round runs inside one action, which rummage may take back or start again. So a write and an announcement count only
 * once `saved` says so; until then the next round makes them up, also when nothing has changed.
 */

import { inherited, outlives } from "./acknowledged.mjs";
import { appFindings } from "./app.mjs";
import { causeOf } from "./cause.mjs";
import { pressing, readDate } from "./entry.mjs";
import { gathered } from "./gathered.mjs";
import { PARTS } from "./parts.mjs";
import { partResult } from "./read.mjs";
import { emptied, fromRow, toFields } from "./stored.mjs";
import { about, track } from "./track.mjs";

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const CHECKS_EVERY = 5 * MINUTE;
const FINDINGS_EVERY = MINUTE;
const KEPT = 90 * DAY;
const BATCH = 200;
/** Rows cleared in one round: two writes each, one batch. */
const CLEARED = BATCH / 2;
/** Without a finished round for this long, the check has stopped. */
const STOPPED_AFTER = 15 * MINUTE;
/** The parts `checks` lists. */
const NAMES = [...PARTS.map((part) => part.name), "app"];
const DEPLOY = "app.deploy";

/** Whether something last done at `last` is due again. A clock that was put back makes it due. */
const due = (last, at, every) => last === null || at < last || at - last >= every;

/**
 * @param {object} deps
 * @param {{ round: (now: number) => Promise<object[]> }} deps.reader
 * @param {() => Promise<{ raised: unknown, degraded: unknown, failed: unknown }>} deps.reports
 * @param {{ all: () => Promise<object[]>, get: (id: string) => Promise<object|null>, write: (items: object[]) => Promise<unknown> }} deps.store
 * @param {{ checks: () => unknown, findings: (ids: string[]) => unknown }} deps.announce
 * @param {(fn: () => void) => void} deps.saved - calls `fn` once the open action is saved, never if it is taken back
 * @param {() => string} deps.id
 * @param {() => number} deps.now
 * @param {(line: string) => void} deps.log
 */
export function createKeeper({ reader, reports, store, announce, saved, id, now, log }) {
	/** What was loaded, then what `track` gave last: with `parts` once a round has run. */
	let memory = null;
	let running = null;
	let stopped = false;
	let finished = null;
	let unreadable = 0;
	let cleared = null;
	const made = now();
	/** The occurrences still to be written, by id. */
	const pending = new Map();
	/** Closed deployment problems: subject to the time of closing. */
	const resolved = new Map();
	/** What has failed and not worked since, so that it is logged once. */
	const broken = new Set();
	/** What the last saved announcement of the checks said, and when. */
	let toldParts = null;
	let toldAt = null;
	/** What each open finding showed in the last round, the ids still to be announced, and when that was last saved. */
	let marks = new Map();
	const untold = new Set();
	let findingsAt = null;

	function failed(kind, error) {
		if (broken.has(kind)) return;
		broken.add(kind);
		log(`digby-ext-health: ${kind} failed: ${error?.message ?? error}`);
	}

	const worked = (kind) => broken.delete(kind);

	/** Runs one step of a round; a failure is logged and stops nothing. */
	async function attempt(kind, step) {
		try {
			await step();
			worked(kind);
		} catch (error) {
			failed(kind, error);
		}
	}

	const close = (subject, at) => resolved.set(subject, Date.parse(at));

	function load(rows) {
		const open = [];
		const ended = [];
		/** When each deployment problem was last closed, as stored. */
		const closings = new Map();
		unreadable = 0;
		for (const row of rows) {
			const read = fromRow(row);
			if (!read) {
				unreadable++;
				continue;
			}
			let { occurrence } = read;
			const { code, subject } = occurrence;
			const closedAt = code === DEPLOY ? readDate(read.closed?.at) : null;
			if (closedAt !== null) {
				if (!(closings.get(subject) > closedAt)) closings.set(subject, closedAt);
				// Closed, but its end wasn't stored any more: it ends as of the closing. What rummage raises now is another one.
				if (occurrence.ended === null) {
					[occurrence] = track({ open: [occurrence], ended: [] }, [], { now: closedAt, id, resolved: [subject] }).ended;
					pending.set(occurrence.id, occurrence);
				}
			}
			(occurrence.ended === null ? open : ended).push(occurrence);
		}
		// One that is still open was opened after the closing: a new report under the same id.
		for (const { code, subject } of open) if (code === DEPLOY) closings.delete(subject);
		// One closed while the rows were being read is newer than what they say.
		for (const [subject, at] of closings) if (!resolved.has(subject)) resolved.set(subject, at);
		return { open, ended };
	}

	/** A closed subject is forgotten once rummage no longer lists it and nothing is open, or lists it as raised anew. */
	function forget(raised) {
		if (!Array.isArray(raised)) return;
		for (const [subject, closedAt] of resolved) {
			const listed = raised.find((problem) => problem?.id === subject);
			const gone = listed ? Date.parse(listed.raisedAt) > closedAt : !memory.open.some((open) => open.code === DEPLOY && open.subject === subject);
			if (gone) resolved.delete(subject);
		}
	}

	/** An open occurrence whose part no result is about belongs to a part that no longer exists. */
	function withGone(round) {
		const answered = new Set(round.map((result) => result.part));
		for (const occurrence of memory.open) {
			const part = about(occurrence);
			if (answered.has(part)) continue;
			answered.add(part);
			round.push(partResult(part, "absent"));
		}
		return round;
	}

	/** Each occurrence still to be written takes its latest form; one `track` has dropped stays as it was. */
	function hold(result) {
		const all = new Map([...result.open, ...result.ended].map((occurrence) => [occurrence.id, occurrence]));
		for (const key of result.save) pending.set(key, all.get(key));
		for (const key of pending.keys()) if (all.has(key)) pending.set(key, all.get(key));
	}

	async function write() {
		const waiting = [...pending];
		for (let from = 0; from < waiting.length && !stopped; from += BATCH) {
			const chunk = waiting.slice(from, from + BATCH);
			const items = [];
			/** The stored rows, read at most once, for a new one that may take over an acknowledgement. */
			let rows = null;
			for (const [key, occurrence] of chunk) {
				const row = await store.get(key);
				// A removed record can't be written any more.
				if (row?.deletedAt) {
					pending.delete(key);
					continue;
				}
				const fields = toFields(occurrence);
				// Only with the create: a later write could undo what a person did since.
				if (!row && outlives(occurrence.code)) {
					rows ??= await store.all();
					const given = inherited(occurrence, rows, now());
					if (given) fields.acknowledged = given;
				}
				items.push({ op: row ? "update" : "create", id: key, fields });
			}
			if (stopped || items.length === 0) continue;
			await store.write(items);
			saved(() => {
				for (const [key, occurrence] of chunk) if (pending.get(key) === occurrence) pending.delete(key);
			});
		}
	}

	function partsNow() {
		return NAMES.map((name) => {
			const { state, since, why, bad } = memory.parts[name];
			return { name, state, since, why, bad };
		});
	}

	/** How many open findings need somebody. */
	const openNow = () => memory.open.filter((occurrence) => pressing(occurrence.held.weight)).length;

	async function tellChecks(at) {
		const parts = JSON.stringify([partsNow().map(({ state, why, bad }) => [state, why, bad]), [...broken], openNow()]);
		if (parts === toldParts && !due(toldAt, at, CHECKS_EVERY)) return;
		await announce.checks();
		saved(() => {
			toldParts = parts;
			toldAt = at;
		});
	}

	/** Collects the open findings that show something else than a round ago, apart from those a write announces. */
	function mark(save) {
		const written = new Set(save);
		const next = new Map();
		for (const open of memory.open) {
			const { id: key, reason, values, link, seen, since, unchecked } = open;
			const shown = JSON.stringify([reason, values, link, seen.weight, since, unchecked, causeOf(open, memory.open)?.id ?? null]);
			next.set(key, shown);
			if (marks.has(key) && marks.get(key) !== shown && !written.has(key)) untold.add(key);
		}
		marks = next;
	}

	async function tellFindings(at) {
		if (untold.size === 0 || !due(findingsAt, at, FINDINGS_EVERY)) return;
		const ids = [...untold];
		await announce.findings(ids);
		saved(() => {
			findingsAt = at;
			for (const key of ids) untold.delete(key);
		});
	}

	/** Removes what ended long ago, names emptied first. Only the field `ended` decides, so unusable rows go too. */
	async function clearUp(at) {
		if (!due(cleared, at, DAY)) return;
		const rows = await store.all();
		const old = rows.filter((row) => {
			const ended = readDate(row.ended);
			return ended !== null && at - ended > KEPT;
		});
		const some = old.slice(0, CLEARED);
		if (stopped) return;
		if (some.length > 0) {
			await store.write(
				some.flatMap((row) => [
					{ op: "update", id: row.id, fields: emptied() },
					{ op: "delete", id: row.id }
				])
			);
		}
		if (old.length === some.length) saved(() => (cleared = at));
	}

	async function once() {
		if (!memory) {
			let rows;
			try {
				rows = await store.all();
			} catch (error) {
				failed("load", error);
				return;
			}
			worked("load");
			memory = load(rows);
		}
		const at = now();
		const [results, reported] = await Promise.all([reader.round(at), reports()]);
		if (stopped) return;
		forget(reported.raised);
		const round = withGone([...results.map(gathered), appFindings(reported)]);
		const result = track(memory, round, { now: at, id, resolved: [...resolved.keys()] });
		memory = result;
		hold(result);
		mark(result.save);
		if (pending.size > 0) await attempt("write", write);
		if (!stopped) await attempt("clearing", () => clearUp(at));
		if (!stopped) await attempt("announcement of the checks", () => tellChecks(at));
		if (!stopped) await attempt("announcement of findings", () => tellFindings(at));
		finished = now();
	}

	return {
		/** Never two rounds at once. */
		round() {
			running ??= once().finally(() => (running = null));
			return running;
		},
		/** What is open and what has ended, with the ended ones still to be written; null before the first round. */
		now() {
			if (!memory?.parts) return null;
			const known = new Set([...memory.open, ...memory.ended].map((occurrence) => occurrence.id));
			const waiting = [...pending.values()].filter((occurrence) => occurrence.ended !== null && !known.has(occurrence.id));
			return { open: memory.open, ended: [...memory.ended, ...waiting] };
		},
		/**
		 * How the check itself stands. `failing` names what failed and hasn't worked since. `stopped` is decided here,
		 * because a device's clock may be wrong. `again` is how long a page that hears nothing waits before it asks.
		 */
		checks() {
			const done = finished !== null;
			const quietFor = now() - (finished ?? made);
			const stopped = quietFor >= STOPPED_AFTER;
			let again = 30_000;
			if (done) again = stopped ? CHECKS_EVERY : Math.min(STOPPED_AFTER, Math.max(1000, STOPPED_AFTER - quietFor));
			return {
				id: "health",
				finished: done ? new Date(finished).toISOString() : null,
				unreadable,
				failing: [...broken],
				parts: done ? partsNow() : [],
				stopped,
				again,
				open: done ? openNow() : null
			};
		},
		close,
		/** A round that is still running writes and announces nothing any more. */
		stop() {
			stopped = true;
		}
	};
}
