/**
 *
 *	@Project: @cldmv/digby-ext-health
 *	@Filename: src/lib/gone.mjs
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
 * Whether an open finding's problem is gone and the finding only waits in case it comes back.
 */

/**
 * @param {object} finding - as `health.list` gives it
 * @returns {string|null} since when its part hasn't reported it, or null while it does, or once the finding is over
 */
export function goneSince({ ended, seen }) {
	return ended === null && seen?.weight === "none" ? seen.since : null;
}
