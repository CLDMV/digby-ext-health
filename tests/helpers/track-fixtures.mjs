/**
 *
 *	@Project: @cldmv/digby-ext-health
 *	@Filename: tests/helpers/track-fixtures.mjs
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
 * Rounds for the tracker's rows: results as the reader gives them, and a run that feeds each result back in.
 */

import { track } from "../../src/lib/track.mjs";

export const MINUTE = 60_000;
export const T0 = Date.parse("2026-12-24T00:00:00.000Z");

/** The ISO text of a time given in minutes after T0. */
export const iso = (minute) => new Date(T0 + minute * MINUTE).toISOString();

export const finding = (over = {}) => ({
	code: "server.listener",
	subject: "10.0.10.11:53/udp",
	weight: "outage",
	since: iso(0),
	reason: "taken",
	...over
});

export const read = (part, findings = [], more = {}) => ({ part, state: "read", findings, bad: 0, unnamed: false, why: null, broken: [], ...more });

export const unread = (part, state = "failed", why = "error") => ({
	part,
	state,
	findings: [],
	bad: 0,
	unnamed: false,
	why: state === "failed" ? why : null,
	broken: []
});

/** A run of rounds: `step(minute, round, resolved)` answers the result and keeps it for the next one. */
export function follow(start = null) {
	let previous = start;
	let count = 0;
	const id = () => `id-${++count}`;
	return {
		id,
		step(minute, round, resolved = []) {
			previous = track(previous, round, { now: T0 + minute * MINUTE, id, resolved });
			return previous;
		}
	};
}
