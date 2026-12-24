/**
 *
 *	@Project: @cldmv/digby-ext-health
 *	@Filename: tests/acknowledged.test.vitest.mjs
 *	@Date: 2026-12-24T02:15:30-08:00 (1798107330)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-24T02:15:30-08:00 (1798107330)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/* Which acknowledgements are allowed, and when one counts. */

import { describe, expect, it } from "vitest";
import { acknowledged, acknowledgement } from "../src/lib/acknowledged.mjs";

const NOW = Date.parse("2026-12-24T12:00:00.000Z");
const iso = (time) => new Date(time).toISOString();
const DAY = 24 * 60 * 60_000;

const finding = (weight, given = { until: iso(NOW + DAY), weight: "risk" }) => ({ held: { weight }, acknowledged: given });

describe("acknowledgements", () => {
	it("row 3: counts until its date, and not for a finding that became worse", () => {
		expect(acknowledged(finding("risk"), NOW), "before the date").toBe(true);
		expect(acknowledged(finding("risk"), NOW + 2 * DAY), "after the date").toBe(false);
		expect(acknowledged(finding("outage"), NOW), "risk to outage").toBe(false);
		expect(acknowledged(finding("risk"), NOW), "back to risk").toBe(true);
		expect(acknowledged(finding("note"), NOW), "a lower weight").toBe(true);
		expect(acknowledged(finding("risk", null), NOW), "none").toBe(false);
	});

	it("row 4: a wrong reason or date is refused by name, and until null takes it back", () => {
		const ask = (reason, until) => acknowledgement({ reason, until }, { now: NOW, weight: "risk", by: "p_ada" });
		const soon = iso(NOW + DAY);
		expect(ask("    ", soon)).toEqual({ refused: "reason" });
		expect(ask("x".repeat(501), soon)).toEqual({ refused: "reason" });
		expect(ask("known", iso(NOW - 1000))).toEqual({ refused: "until" });
		expect(ask("known", iso(NOW + 30 * DAY + 60_000))).toEqual({ refused: "until" });
		expect(ask("known", undefined)).toEqual({ refused: "until" });
		expect(ask("known", "next week")).toEqual({ refused: "until" });
		expect(ask("  known  ", iso(NOW + 30 * DAY))).toEqual({ reason: "known", until: iso(NOW + 30 * DAY), by: "p_ada", weight: "risk" });
		expect(ask("x".repeat(500), soon)).toMatchObject({ weight: "risk" });
		expect(ask(undefined, null)).toBeNull();
	});
});
