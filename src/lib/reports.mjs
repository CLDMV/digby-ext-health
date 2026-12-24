/**
 *
 *	@Project: @cldmv/digby-ext-health
 *	@Filename: src/lib/reports.mjs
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
 * What rummage says about itself, in the shape `appFindings` takes.
 */

/** `degraded()` answers one reason as a word, `appFindings` takes a list. */
const listedReasons = (degraded) => (degraded === null ? null : { reasons: [degraded.reason], since: degraded.since });

/** The answer of a source, undefined when it throws or its promise fails. */
const ask = (source, read) =>
	new Promise((resolve) => resolve(source()))
		.then(read)
		.catch(() => undefined);

/**
 * @param {{ raised: () => unknown, degraded: () => unknown }} sources
 * @returns {() => Promise<{ raised: unknown, degraded: unknown, failed: [] }>} `failed` is always a list: undefined
 *   would make the whole part `app` unreadable
 */
export function createReports({ raised, degraded }) {
	return async () => {
		const [problems, slow] = await Promise.all([ask(raised, (answer) => answer), ask(degraded, listedReasons)]);
		return { raised: problems, degraded: slow, failed: [] };
	};
}
