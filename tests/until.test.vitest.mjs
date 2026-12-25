/**
 *
 *	@Project: @cldmv/digby-ext-health
 *	@Filename: tests/until.test.vitest.mjs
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

import { afterAll, describe, expect, it } from "vitest";
import { acknowledgement } from "../src/lib/acknowledged.mjs";
import { days, endOf } from "../src/lib/until.mjs";

const before = process.env.TZ;
afterAll(() => {
	if (before === undefined) delete process.env.TZ;
	else process.env.TZ = before;
});

const two = (number) => String(number).padStart(2, "0");
const written = (date) => `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
/** The calendar day `count` days after a written one. */
const after = (day, count = 1) => {
	const [year, month, date] = day.split("-").map(Number);
	return written(new Date(year, month - 1, date + count, 12));
};
const taken = (day, now) => acknowledgement({ reason: "known", until: new Date(endOf(day)).toISOString() }, { now, weight: "risk", by: null });

/* Days around the changes to and from summer time; Havana changes at midnight. */
const DATES = [
	[2027, 2, 10],
	[2027, 2, 13],
	[2027, 2, 14],
	[2027, 2, 27],
	[2027, 2, 28],
	[2026, 9, 10],
	[2026, 9, 25],
	[2026, 9, 31],
	[2026, 10, 1],
	[2026, 11, 24]
];
const TIMES = [
	[0, 0, 0, 0],
	[12, 0, 0, 0],
	[23, 59, 59, 999]
];

describe("the days an acknowledgement can last", () => {
	it("row 2: every day offered ends at its own midnight and is taken, the day after the last is not", () => {
		for (const zone of ["Europe/Berlin", "America/Havana"]) {
			process.env.TZ = zone;
			expect(new Date(2027, 0, 1).getTimezoneOffset(), `${zone} is in use`).not.toBe(new Date(2027, 6, 1).getTimezoneOffset());
			for (const date of DATES) {
				for (const time of TIMES) {
					const now = new Date(...date, ...time).getTime();
					const what = `${zone}, ${written(new Date(now))} at ${time[0]}`;
					const { first, usual, last } = days(now);
					expect(first, what).toBe(after(written(new Date(now))));
					expect(usual, what).toBe(after(written(new Date(now)), 7));
					for (let day = first; day <= last; day = after(day)) {
						const end = new Date(endOf(day));
						expect([written(end), end.getHours(), end.getMinutes(), end.getSeconds(), end.getMilliseconds()], `${what}: the end of ${day}`).toEqual([day, 23, 59, 59, 999]);
						expect(taken(day, now).refused, `${what}: ${day}`).toBeUndefined();
					}
					expect(taken(after(last), now), `${what}: after ${last}`).toEqual({ refused: "until" });
				}
			}
		}
	});

	it("row 14: the days are those where the device is, and midnight moves them on", () => {
		const now = Date.parse("2026-12-24T12:00:00.000Z");
		process.env.TZ = "UTC";
		expect(days(now).first).toBe("2026-12-25");
		expect(new Date(endOf("2026-12-26")).toISOString()).toBe("2026-12-26T23:59:59.999Z");
		process.env.TZ = "Pacific/Auckland";
		expect(days(now).first, "it is the 25th there").toBe("2026-12-26");
		expect(new Date(endOf("2026-12-26")).toISOString()).toBe("2026-12-26T10:59:59.999Z");
		const midnight = new Date(2026, 11, 26).getTime();
		expect(days(midnight - 1).first).toBe("2026-12-26");
		expect(days(midnight).first).toBe("2026-12-27");
	});
});
