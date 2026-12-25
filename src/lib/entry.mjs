/**
 *
 *	@Project: @cldmv/digby-ext-health
 *	@Filename: src/lib/entry.mjs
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
 * Is one entry of a part's list usable, and what makes two entries the same finding. The weights, the name of a
 * finding and how a date is read are decided here for every other file.
 */

import { partOf } from "./parts.mjs";

/** Lowest first. An owner reports one of the last three; `none` means it's gone. */
export const WEIGHTS = Object.freeze(["none", "note", "risk", "outage"]);

/** Where a weight stands in WEIGHTS, -1 for anything else. */
export const rank = (weight) => WEIGHTS.indexOf(weight);

/** What one finding is known by. */
export const nameOf = (code, subject) => JSON.stringify([code, subject]);

/** Whether a weight needs somebody: `risk` or worse. */
export const pressing = (weight) => rank(weight) >= rank("risk");

/** The order of findings and occurrences, by what they are known by. */
export function byName(a, b) {
	const left = nameOf(a.code, a.subject);
	const right = nameOf(b.code, b.subject);
	return left < right ? -1 : left > right ? 1 : 0;
}

/** The order findings stand in: the heaviest first, then the oldest, then by name. */
export const inOrder = (a, b) => rank(b.weight) - rank(a.weight) || Date.parse(a.since) - Date.parse(b.since) || byName(a, b);

const SUBJECT_LENGTH = 200;
const VALUES_COUNT = 20;
const TEXT_LENGTH = 500;
const LIST_LENGTH = 50;

const WORD = "[a-z][a-z0-9]*(?:-[a-z0-9]+)*";
const CODE = new RegExp(`^${WORD}\\.${WORD}$`);
const REASON = new RegExp(`^${WORD}$`);
const DATE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})$/;

/** The time in milliseconds of an ISO date with a zone, else null. */
export function readDate(text) {
	if (typeof text !== "string" || !DATE.test(text)) return null;
	const time = Date.parse(text);
	return Number.isFinite(time) ? time : null;
}

/** A time that is never after `now`. Without a `now` it stays as it is. */
export const notAfter = (time, now) => (time > now ? now : time);

function copyItem(value) {
	if (value === null || typeof value === "boolean") return { value };
	if (typeof value === "number") return Number.isFinite(value) ? { value } : null;
	if (typeof value === "string") return value.length <= TEXT_LENGTH ? { value } : null;
	return null;
}

function copyValue(value) {
	if (!Array.isArray(value)) return copyItem(value);
	const length = value.length;
	if (length > LIST_LENGTH) return null;
	const list = [];
	for (let index = 0; index < length; index++) {
		const item = copyItem(value[index]);
		if (!item) return null;
		list.push(item.value);
	}
	return { value: list };
}

/** A copy of a usable `values` object, or null. */
function copyValues(values) {
	try {
		if (typeof values !== "object" || Array.isArray(values)) return null;
		const prototype = Object.getPrototypeOf(values);
		if (prototype !== Object.prototype && prototype !== null) return null;
		const keys = Object.keys(values);
		if (keys.length > VALUES_COUNT) return null;
		const pairs = [];
		for (const key of keys) {
			const copy = copyValue(values[key]);
			if (!copy) return null;
			pairs.push([key, copy.value]);
		}
		return Object.fromEntries(pairs);
	} catch {
		return null;
	}
}

function isObject(raw) {
	try {
		return raw !== null && typeof raw === "object" && !Array.isArray(raw);
	} catch {
		return false;
	}
}

/**
 * Read one entry of a part's list. Each property is read once, and nothing it does can throw out of here.
 * @param {string} part - the part that answered
 * @param {unknown} raw - the entry as it came
 * @param {number} [now] - a `since` after this becomes this
 * @returns {{ entry: object } | { bad: true, code: string|null, subject: string|null }} `code` and `subject` of a bad
 *   entry are given only where they are well-formed
 */
export function entry(part, raw, now) {
	if (!isObject(raw)) return { bad: true, code: null, subject: null };
	const got = {};
	let unreadable = false;
	for (const key of ["code", "subject", "weight", "since", "reason", "link", "values"]) {
		try {
			got[key] = raw[key];
		} catch {
			unreadable = true;
		}
	}
	const code = typeof got.code === "string" && CODE.test(got.code) ? got.code : null;
	const subject = typeof got.subject === "string" && got.subject.length >= 1 && got.subject.length <= SUBJECT_LENGTH ? got.subject : null;
	const bad = { bad: true, code, subject };
	if (unreadable || code === null || subject === null || partOf(code) !== part) return bad;
	if (rank(got.weight) < 1) return bad;
	const since = readDate(got.since);
	if (since === null) return bad;

	const usable = { code, subject, weight: got.weight, since: got.since };
	if (notAfter(since, now) !== since) usable.since = new Date(now).toISOString();
	if (got.reason !== undefined && got.reason !== null) {
		if (typeof got.reason !== "string" || !REASON.test(got.reason)) return bad;
		usable.reason = got.reason;
	}
	if (got.link !== undefined && got.link !== null) {
		if (typeof got.link !== "string") return bad;
		usable.link = got.link;
	}
	if (got.values !== undefined && got.values !== null) {
		const values = copyValues(got.values);
		if (values === null) return bad;
		usable.values = values;
	}
	return { entry: usable };
}
