/**
 *
 *	@Project: @cldmv/digby-ext-health
 *	@Filename: tests/alarm.test.vitest.mjs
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

/* When the page looks again. */

import { describe, expect, it } from "vitest";
import { createAlarm, pause } from "../src/lib/alarm.mjs";

const DAY = 24 * 60 * 60_000;

function timers() {
	const log = { set: [], cleared: [], rang: 0 };
	const alarm = createAlarm({
		set: (fn, ms) => log.set.push({ fn, ms }),
		clear: (timer) => log.cleared.push(timer),
		ring: () => log.rang++
	});
	return { log, alarm, last: () => log.set.at(-1).ms };
}

describe("alarm", () => {
	it("row 11: the earliest wins, a new one replaces the old, never more than a day nor less than nothing", () => {
		const { log, alarm, last } = timers();
		alarm.within([5000, 2000, Infinity]);
		expect(last()).toBe(2000);
		alarm.within([7000]);
		expect([log.cleared, last()]).toEqual([[1], 7000]);
		alarm.within([30 * DAY]);
		expect(last()).toBe(DAY);
		alarm.within([-5, 100]);
		expect(last()).toBe(0);
		log.set.at(-1).fn();
		expect(log.rang).toBe(1);
		alarm.within([1]);
		expect(log.cleared, "nothing to clear after it rang").toHaveLength(3);
		alarm.stop();
		expect(log.cleared).toHaveLength(4);
	});

	it("row 11: soon when something is missing, else what the server said", () => {
		const given = { again: 900_000, refused: false, differs: false };
		expect(pause(given)).toBe(900_000);
		expect(pause({ ...given, refused: true })).toBe(30_000);
		expect(pause({ ...given, again: undefined })).toBe(30_000);
		expect(pause({ ...given, differs: true })).toBe(30_000);
	});
});
