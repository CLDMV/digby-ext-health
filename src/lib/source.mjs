/**
 *
 *	@Project: @cldmv/digby-ext-health
 *	@Filename: src/lib/source.mjs
 *	@Date: 2026-12-25T00:00:00-08:00 (1798185600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-25T00:00:00-08:00 (1798185600)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/*
 * Where one of the page's two sources stands, after what came from it. Every function gives a new one.
 */

/** A source nothing has come from. `always`: it has a row whenever it was ever read, so no rows mean never read. */
export const source = ({ always = false } = {}) => ({ state: "loading", rows: [], first: true, refused: false, version: 0, always });

/** Puts other rows in place. Only here does `version` rise, so a read begun before this never lands over it. */
const replaced = (from, rows, state) => ({ ...from, rows, state, version: from.version + 1 });

/** Rows came, from a watch or with an answer. After a refusal rummage drops its copy, which changes nothing. */
export function landed(from, rows) {
	if (from.state === "denied" && rows.length === 0) return from;
	return replaced(from, rows, from.always && rows.length === 0 ? "unread" : "shown");
}

/** May this read still change the rows? Not if they were replaced after it began, at `version` `since`. */
const late = (from, since) => from.version !== since;

/** The first read answered. `since` is the source's `version` when it was begun. */
export const copied = (from, rows, since) => (late(from, since) ? from : landed(from, rows));

/** An ask answered. That the server answered is always noted; its rows count as the first read's do. */
export function answered(from, rows, since) {
	const now = { ...from, refused: false, first: false };
	if (late(from, since)) return now;
	// Begun after a refusal, it is newer than that: the source opens again.
	return landed(from.state === "denied" ? { ...now, state: "loading" } : now, rows);
}

/**
 * A read or an ask failed. `asked`: it was an ask, so the server didn't confirm what the page has. What was read stays,
 * and what is still being read may land; a refusal takes the rows away instead.
 */
export function failed(from, error, asked) {
	const now = asked ? { ...from, first: false, refused: true } : from;
	if (error?.code === "PERMISSION_DENIED") return replaced(now, [], "denied");
	return now.state === "loading" ? { ...now, state: "failed" } : now;
}

/** Drawing what came from it threw. */
export const broke = (from) => ({ ...from, state: "broken" });
