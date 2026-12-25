/**
 *
 *	@Project: @cldmv/digby-ext-health
 *	@Filename: src/lib/until.mjs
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
 * Which days an acknowledgement can last until, and when such a day ends: days as they are where this device is. By the
 * calendar, because a day with a change to or from summer time isn't 24 hours long.
 */

import { LONGEST } from "./acknowledged.mjs";

/** The day offered at first, counted from today. */
const USUAL = 7;

const two = (number) => String(number).padStart(2, "0");
const written = (date) => `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;

/**
 * @param {string} day - `YYYY-MM-DD`
 * @returns {number} the last millisecond of that day, in milliseconds
 */
export function endOf(day) {
	const [year, month, date] = day.split("-").map(Number);
	return new Date(year, month - 1, date + 1).getTime() - 1;
}

/**
 * @param {number} now - milliseconds
 * @returns {{ first: string, usual: string, last: string }} tomorrow, the day offered at first, and the last day whose
 *   end isn't further away than an acknowledgement may last
 */
export function days(now) {
	const today = new Date(now);
	// Noon: no change of the clock moves it to another day.
	const ahead = (count) => written(new Date(today.getFullYear(), today.getMonth(), today.getDate() + count, 12));
	let count = Math.ceil(LONGEST / 86_400_000) + 1;
	while (endOf(ahead(count)) - now > LONGEST) count--;
	return { first: ahead(1), usual: ahead(USUAL), last: ahead(count) };
}
