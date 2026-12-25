/**
 *
 *	@Project: @cldmv/digby-ext-health
 *	@Filename: tests/quiet.test.vitest.mjs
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

/* Does an acknowledgement keep a finding out of the open ones. */

import { describe, expect, it } from "vitest";
import { quiet } from "../src/lib/quiet.mjs";

const NOW = Date.parse("2026-12-24T12:00:00.000Z");
const given = (weight = "risk", until = NOW + 1000) => ({ reason: "known", until: new Date(until).toISOString(), by: null, weight });
const found = (id, weight = "risk", cause = null, acknowledged = null) => ({ id, weight, cause, acknowledged, counts: false });
const ask = (finding, others = [], now = NOW) => quiet(finding, new Map([finding, ...others].map((one) => [one.id, one])), now);

describe("quiet", () => {
	it("row 7: its own acknowledgement, to the millisecond, and not once it is heavier", () => {
		const own = found("a", "risk", null, given());
		expect(ask(own)).toBe(true);
		expect(ask(own, [], NOW + 999)).toBe(true);
		expect(ask(own, [], NOW + 1000)).toBe(false);
		expect(ask(found("a", "outage", null, given("risk")))).toBe(false);
		expect(ask(found("a"))).toBe(false);
	});

	it("row 7: that of a cause two levels up, unless the finding is heavier than what was acknowledged", () => {
		const top = found("top", "risk", null, given());
		const middle = found("middle", "risk", "top");
		expect(ask(found("low", "risk", "middle"), [middle, top])).toBe(true);
		expect(ask(found("low", "note", "middle"), [middle, top])).toBe(true);
		expect(ask(found("low", "outage", "middle"), [middle, top])).toBe(false);
	});

	it("row 7: a cause isn't quiet because of its consequence, and a circle ends", () => {
		expect(ask(found("cause"), [found("child", "risk", "cause", given())])).toBe(false);
		expect(ask(found("a", "risk", "b"), [found("b", "risk", "a")])).toBe(false);
	});
});
