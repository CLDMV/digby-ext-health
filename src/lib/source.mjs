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

/** Rows came, from a watch or with an answer. After a refusal rummage drops its copy, which changes nothing. */
export function landed(from, rows) {
	if (from.state === "denied" && rows.length === 0) return from;
	return { ...from, rows, version: from.version + 1, state: from.always && rows.length === 0 ? "unread" : "shown" };
}

/** The first read answered. `since` is the source's `version` when it was begun: something newer stays. */
export const copied = (from, rows, since) => (from.version === since ? landed(from, rows) : from);

/** An ask answered. `since` as above. */
export function answered(from, rows, since) {
	const now = { ...from, refused: false, first: false, state: from.state === "denied" ? "loading" : from.state };
	return now.state === "loading" ? landed(now, rows) : copied(now, rows, since);
}

/**
 * A read or an ask failed. `asked`: it was an ask, so the server didn't confirm what the page has. What was read stays.
 */
export function failed(from, error, asked) {
	const now = asked ? { ...from, first: false, refused: true } : from;
	if (error?.code === "PERMISSION_DENIED") return { ...now, state: "denied", rows: [] };
	return now.state === "loading" ? { ...now, state: "failed" } : now;
}

/** Drawing what came from it threw. */
export const broke = (from) => ({ ...from, state: "broken" });
