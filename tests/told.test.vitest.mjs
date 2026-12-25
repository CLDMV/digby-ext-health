/**
 *
 *	@Project: @cldmv/digby-ext-health
 *	@Filename: tests/told.test.vitest.mjs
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

/* An acknowledgement covers what the person was shown, and nothing worse. */

import { describe, expect, it } from "vitest";
import { acknowledgement, counts, outgrown } from "../src/lib/acknowledged.mjs";

const NOW = Date.parse("2026-12-24T12:00:00.000Z");
const until = "2026-12-30T12:00:00.000Z";
const ask = (told, weight) => acknowledgement({ reason: "known", until, weight: told }, { now: NOW, weight, by: null });

describe("what an acknowledgement covers", () => {
	it("row 20: the lower of what the person saw and what counts, and a row says when it was outgrown", () => {
		/* seen, counts when the server hears of it, stored */
		const cases = [
			["risk", "outage", "risk"],
			["note", "outage", "note"],
			["outage", "risk", "risk"],
			["risk", "risk", "risk"],
			[undefined, "outage", "outage"]
		];
		for (const [told, weight, expected] of cases) {
			const what = `saw ${told}, is ${weight}`;
			const given = ask(told, weight);
			expect(given, what).toEqual({ reason: "known", until, by: null, weight: expected });
			const hidden = told === undefined || told === weight || weight === "risk";
			expect([counts({ weight, acknowledged: given }, NOW), outgrown({ weight, acknowledged: given }, NOW)], what).toEqual([hidden, !hidden]);
		}
		for (const told of ["none", "worst", null, 3]) expect(ask(told, "risk"), String(told)).toEqual({ refused: "weight" });
		expect(acknowledgement({ until: null, weight: "worst" }, { now: NOW, weight: "risk", by: null }), "taking back needs no weight").toBeNull();
		const old = { weight: "outage", acknowledged: ask("risk", "outage") };
		expect(outgrown(old, Date.parse(until)), "run out").toBe(false);
		expect(outgrown({ weight: "outage", acknowledged: null }, NOW), "never acknowledged").toBe(false);
	});
});
