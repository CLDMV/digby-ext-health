/**
 *
 *	@Project: @cldmv/digby-ext-health
 *	@Filename: src/lib/acknowledged.mjs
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
 * Is an acknowledgement allowed, what does it cover, does it count now, and does a new finding start with one.
 */

import { nameOf, rank, readDate } from "./entry.mjs";
import { fromRow } from "./stored.mjs";

export const REASON_LENGTH = 500;
export const LONGEST = 30 * 24 * 60 * 60_000;
/** The most addresses a request may name, and the most characters of one. */
const SHOWN_MOST = 500;
const SHOWN_LENGTH = 200;
/** The codes of what can be meant that way, so that it stays known also after it was over and came back. */
const OUTLIVES = Object.freeze(["server.stranger"]);

/** Whether an acknowledgement of this code is taken over by the next occurrence. */
export const outlives = (code) => OUTLIVES.includes(code);

/**
 * What an address is covered as: an IPv6 address as its first 64 bits, because a phone changes the rest about daily,
 * anything else as it is. So is a link-local one (fe80::/10): it stays the same on a device, and all of them share those
 * bits. IPv6 comes as the server writes it, eight groups.
 */
function networkOf(address) {
	const text = String(address);
	const groups = text.split(":");
	if (/^fe[89ab][0-9a-f]$/i.test(groups[0])) return text;
	return groups.length === 8 ? `${groups.slice(0, 4).join(":")}::/64` : text;
}

/** What a list of addresses covers: each network once. */
export const networks = (addresses) => [...new Set(addresses.map(networkOf))].sort();

/** The addresses that none of `covers` takes in; none if there are no addresses. */
export function uncovered(addresses, covers) {
	if (!Array.isArray(addresses)) return [];
	const covered = new Set(covers);
	return addresses.filter((address) => !covered.has(networkOf(address)));
}

const isShown = (list) => Array.isArray(list) && list.length <= SHOWN_MOST && list.every((item) => typeof item === "string" && item.length <= SHOWN_LENGTH);

/**
 * What to store for a request: the acknowledgement, null to take it back (`until: null`), or `{ refused }` with the
 * name of the field that is wrong.
 * @param {{ reason?: unknown, until?: unknown, weight?: unknown, addresses?: unknown }} request - `weight` is how serious
 *   the person saw it. Only the lower of the two is acknowledged: nobody knows about what they weren't told. Without it,
 *   what counts now. `addresses` are those the person was shown; without them, those of the finding
 * @param {{ now: number, weight: string, by: string|null, addresses?: unknown }} context - `weight` is what counts now,
 *   `addresses` those of the finding. Only a finding that has them gets `covers`
 */
export function acknowledgement({ reason, until, weight: told, addresses: shown }, { now, weight, by, addresses }) {
	if (until === null) return null;
	if (told !== undefined && rank(told) < rank("note")) return { refused: "weight" };
	const time = readDate(until);
	if (time === null || time <= now || time - now > LONGEST) return { refused: "until" };
	const text = typeof reason === "string" ? reason.trim() : "";
	if (text === "" || text.length > REASON_LENGTH) return { refused: "reason" };
	const made = { reason: text, until, by, weight: told !== undefined && rank(told) < rank(weight) ? told : weight };
	if (!Array.isArray(addresses)) return made;
	if (shown !== undefined && !isShown(shown)) return { refused: "addresses" };
	made.covers = networks(shown ?? addresses);
	return made;
}

/** Whether there is an acknowledgement that hasn't run out. */
function lasting(given, now) {
	const until = readDate(given?.until);
	return until !== null && until > now;
}

/** Whether a weight is more than an acknowledgement was given for. */
export const worse = (weight, given) => rank(weight) > rank(given.weight);

/**
 * Whether a finding's acknowledgement counts: it hasn't run out, the finding hasn't become worse than it was, and every
 * address is covered.
 */
export function acknowledged(finding, now) {
	const given = finding.acknowledged;
	return lasting(given, now) && !worse(finding.held.weight, given) && uncovered(finding.values?.addresses, given.covers).length === 0;
}

/** The same for a finding as `health.list` gives it, at the time `now` of whoever asks. */
export const counts = (finding, now) =>
	acknowledged({ held: { weight: finding.weight }, values: finding.values, acknowledged: finding.acknowledged }, now);

/** Whether a finding from `health.list` has an acknowledgement that hasn't run out and it is worse than that now. */
export const outgrown = (finding, now) => lasting(finding.acknowledged, now) && worse(finding.weight, finding.acknowledged);

/** The addresses of a finding from `health.list` that joined since an acknowledgement that hasn't run out. */
export const newcomers = (finding, now) =>
	lasting(finding.acknowledged, now) ? uncovered(finding.values?.addresses, finding.acknowledged.covers) : [];

/** When a stored occurrence was over; one that isn't over yet is later than any that is. */
const overAt = (occurrence) => (occurrence.ended === null ? Infinity : readDate(occurrence.ended));

/** The later of two stored rows: the one that was over later, then the one that began later. */
function later(a, b) {
	const [first, second] = [overAt(a.occurrence), overAt(b.occurrence)];
	if (first !== second) return second > first ? b : a;
	return readDate(b.occurrence.since) > readDate(a.occurrence.since) ? b : a;
}

/**
 * The acknowledgement a new occurrence starts with, or null. It is that of the latest stored occurrence with the same
 * code and subject, whole, if it hasn't run out; older ones don't count, so taking it back ends it. Whether it counts is
 * `acknowledged`'s answer, as for any other. While one of that code and subject can't be used, nothing is taken over.
 * @param {{ id: string, code: string, subject: string }} occurrence - the new one
 * @param {object[]} rows - the stored rows
 * @param {number} now - milliseconds
 */
export function inherited(occurrence, rows, now) {
	if (!outlives(occurrence.code)) return null;
	const name = nameOf(occurrence.code, occurrence.subject);
	let latest = null;
	for (const row of rows) {
		if (row.id === occurrence.id || nameOf(row.code, row.subject) !== name) continue;
		const read = fromRow(row);
		// Nobody can tell whether it is the latest, or whether it was taken back there.
		if (!read) return null;
		latest = latest ? later(latest, read) : read;
	}
	return lasting(latest?.acknowledged, now) ? latest.acknowledged : null;
}
