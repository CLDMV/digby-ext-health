/**
 *
 *	@Project: @cldmv/digby-ext-health
 *	@Filename: src/lib/quiet.mjs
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
 * Does an acknowledgement keep a finding out of the open ones now: its own, or that of a cause above it.
 */

import { counts } from "./acknowledged.mjs";
import { rank } from "./entry.mjs";

/**
 * @param {object} finding - as `health.list` gives it
 * @param {Map<string, object>} byId - the open findings
 * @param {number} now - milliseconds
 */
export function quiet(finding, byId, now) {
	const seen = new Set();
	for (let at = finding; at && !seen.has(at.id); at = byId.get(at.cause)) {
		seen.add(at.id);
		if (counts(at, now) && rank(finding.weight) <= rank(at.acknowledged.weight)) return true;
	}
	return false;
}
