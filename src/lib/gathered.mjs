/**
 *
 *	@Project: @cldmv/digby-ext-health
 *	@Filename: src/lib/gathered.mjs
 *	@Date: 2026-12-25T23:29:36-08:00 (1798270176)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-25T23:29:36-08:00 (1798270176)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/*
 * Which findings of a part are one problem, and what that one says. Every address the server treats as a stranger is one
 * finding, so that it is remembered, acknowledged and announced once.
 */

import { rank, readDate } from "./entry.mjs";

/** The codes that are gathered, and the subject the one finding has. */
const GATHERED = Object.freeze({ "server.stranger": "strangers" });
/** The most addresses the texts name. */
const SHOWN = 10;

/** A list of addresses as a text names it: the first ones, and how many are left out. */
export const abridged = (addresses) => ({ shown: addresses.slice(0, SHOWN), more: Math.max(0, addresses.length - SHOWN) });

const heavier = (a, b) => (rank(b.weight) > rank(a.weight) ? b : a);
const earlier = (a, b) => (readDate(b.since) < readDate(a.since) ? b : a);

/** One finding for all `members`: each is one address, its subject. */
function together(code, subject, members) {
	const addresses = members.map((member) => member.subject).sort();
	const count = addresses.length;
	const [first] = members;
	const alone = count === 1;
	const finding = {
		code,
		subject,
		weight: members.reduce(heavier).weight,
		since: members.reduce(earlier).since,
		values: { count, addresses, ...abridged(addresses) }
	};
	if (alone) finding.values.address = addresses[0];
	const reason = alone ? first.reason : "several";
	if (reason !== undefined) finding.reason = reason;
	if (first.link !== undefined) finding.link = first.link;
	return finding;
}

function gather(result, code, subject) {
	const ofCode = (one) => one.code === code;
	const members = result.findings.filter(ofCode);
	if (members.length === 0 && !result.broken.some(ofCode)) return result;
	return {
		...result,
		findings: members.length === 0 ? result.findings : [...result.findings.filter((one) => !ofCode(one)), together(code, subject, members)],
		// An entry that can't be used is one of the group too: without this the group could count as gone.
		broken: result.broken.map((one) => (ofCode(one) ? { code, subject } : one))
	};
}

/**
 * @param {object} result - one part's result, as the reader gives it
 * @returns {object} the same one if it has nothing to gather, else a new one
 */
export function gathered(result) {
	if (result.state !== "read") return result;
	return Object.entries(GATHERED).reduce((from, [code, subject]) => gather(from, code, subject), result);
}
