/**
 *
 *	@Project: @cldmv/digby-ext-health
 *	@Filename: src/lib/alarm.mjs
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
 * When the page has to look again.
 */

/** A timer set for more than about 24.8 days fires at once. */
const LONGEST = 24 * 60 * 60_000;
const SOON = 30_000;

/** How long until the page asks again by itself. `again` is what the server said, if it said anything yet. */
export const pause = ({ again, refused, differs }) => (refused || differs || typeof again !== "number" ? SOON : again);

/**
 * One alarm: each `within` replaces the last.
 * @param {object} deps
 * @param {(fn: () => void, ms: number) => unknown} deps.set
 * @param {(timer: unknown) => void} deps.clear
 * @param {() => void} deps.ring
 */
export function createAlarm({ set, clear, ring }) {
	let timer = null;
	const stop = () => {
		if (timer !== null) clear(timer);
		timer = null;
	};
	return {
		/** Rings once, at the earliest of these, and after a day at the latest. */
		within(times) {
			stop();
			timer = set(
				() => {
					timer = null;
					ring();
				},
				Math.max(0, Math.min(LONGEST, ...times))
			);
		},
		stop
	};
}
