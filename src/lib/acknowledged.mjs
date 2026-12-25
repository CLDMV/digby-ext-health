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
 * Is an acknowledgement allowed, and does it count now.
 */

import { rank, readDate } from "./entry.mjs";

export const REASON_LENGTH = 500;
export const LONGEST = 30 * 24 * 60 * 60_000;

/**
 * What to store for a request: the acknowledgement, null to take it back (`until: null`), or `{ refused }` with the
 * name of the field that is wrong.
 * @param {{ reason?: unknown, until?: unknown }} request
 * @param {{ now: number, weight: string, by: string|null }} context - `weight` is what counts now
 */
export function acknowledgement({ reason, until }, { now, weight, by }) {
	if (until === null) return null;
	const time = readDate(until);
	if (time === null || time <= now || time - now > LONGEST) return { refused: "until" };
	const text = typeof reason === "string" ? reason.trim() : "";
	if (text === "" || text.length > REASON_LENGTH) return { refused: "reason" };
	return { reason: text, until, by, weight };
}

/** Whether a finding's acknowledgement counts: it hasn't run out, and the finding hasn't become worse than it was. */
export function acknowledged(finding, now) {
	const given = finding.acknowledged;
	if (!given) return false;
	const until = readDate(given.until);
	return until !== null && until > now && rank(finding.held.weight) <= rank(given.weight);
}
