/**
 *
 *	@Project: @cldmv/digby-ext-health
 *	@Filename: src/lib/read.mjs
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
 * What each part answered in one round. A part that throws, hangs or answers nonsense touches no other part, and a
 * part that hasn't answered yet isn't asked again.
 */

import { entry, nameOf } from "./entry.mjs";

const WAIT = 2000;
const ENTRIES = 500;

/** What a round says about one part: the one shape, for the asked parts and for `app`. */
export const partResult = (part, state, { findings = [], bad = 0, unnamed = false, why = null, broken = [] } = {}) => ({
	part,
	state,
	findings,
	bad,
	unnamed,
	why,
	broken
});

/** Of two findings with the same code and subject the first one counts. */
export function firstOfEach(findings) {
	const first = new Map();
	for (const found of findings) {
		const name = nameOf(found.code, found.subject);
		if (!first.has(name)) first.set(name, found);
	}
	return [...first.values()];
}

/** The result of a part of which no list was read. */
const unread = (part, state, why = null) => partResult(part.name, state, { why });

/** Whether an error says there is no leaf at the path. */
function noLeaf(error) {
	try {
		return error?.code === "not-found" && error?.field === "path";
	} catch {
		return false;
	}
}

/**
 * The reader over the parts.
 * @param {object} deps
 * @param {ReadonlyArray<{ name: string, owner: string, path: string, always: boolean }>} deps.parts
 * @param {(owner: string, path: string) => unknown} deps.call - what the leaf answered, or a promise for it
 * @param {(ms: number) => { done: Promise<unknown>, cancel: () => void }} deps.after
 * @param {(owner: string) => boolean|undefined} deps.installed
 * @returns {{ round: (now?: number) => Promise<object[]> }} one result per part, in the order of `parts`. `broken`
 *   holds the code and subject of each bad entry that could be told; `now` bounds the `since` of an entry
 */
export function createReader({ parts, call, after, installed }) {
	/** The parts whose last call hasn't settled. */
	const waiting = new Set();

	function there(owner) {
		try {
			return installed(owner);
		} catch {
			return undefined;
		}
	}

	function refused(part, error) {
		if (!noLeaf(error)) return unread(part, "failed", "error");
		const found = there(part.owner);
		if (found === false) return unread(part, "absent");
		if (found === true || part.always) return unread(part, "failed", "missing");
		return unread(part, "missing");
	}

	function listed(part, value, now) {
		let length;
		try {
			if (!Array.isArray(value)) return unread(part, "failed", "shape");
			length = value.length;
		} catch {
			return unread(part, "failed", "shape");
		}
		const usable = [];
		const broken = [];
		let bad = 0;
		let unnamed = false;
		const count = Math.min(length, ENTRIES);
		for (let index = 0; index < count; index++) {
			let item;
			try {
				item = entry(part.name, value[index], now);
			} catch {
				item = { bad: true, code: null, subject: null };
			}
			if (item.bad) {
				bad++;
				if (item.code === null || item.subject === null) unnamed = true;
				else broken.push({ code: item.code, subject: item.subject });
				continue;
			}
			usable.push(item.entry);
		}
		const findings = firstOfEach(usable);
		bad += usable.length - findings.length;
		if (length > count) {
			bad += length - count;
			unnamed = true;
		}
		return partResult(part.name, "read", { findings, bad, unnamed, broken });
	}

	const judge = (part, outcome, now) => ("error" in outcome ? refused(part, outcome.error) : listed(part, outcome.value, now));

	async function ask(part, now) {
		if (waiting.has(part.name)) return unread(part, "failed", "slow");
		waiting.add(part.name);
		const outcome = new Promise((resolve) => resolve(call(part.owner, part.path))).then(
			(value) => ({ value }),
			(error) => ({ error })
		);
		outcome.then(() => waiting.delete(part.name));
		const timer = after(WAIT);
		const first = await Promise.race([outcome, timer.done.then(() => null)]);
		timer.cancel();
		if (first === null) return unread(part, "failed", "slow");
		return judge(part, first, now);
	}

	return { round: (now) => Promise.all(parts.map((part) => ask(part, now))) };
}
