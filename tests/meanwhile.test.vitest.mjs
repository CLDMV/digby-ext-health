/**
 *
 *	@Project: @cldmv/digby-ext-health
 *	@Filename: tests/meanwhile.test.vitest.mjs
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

import { describe, expect, it } from "vitest";
import { meanwhile } from "../src/lib/meanwhile.mjs";

const NOW = Date.parse("2026-12-24T12:00:00.000Z");
const given = { reason: "known", until: "2026-12-30T12:00:00.000Z", by: "p_ada", weight: "risk" };
const finding = (more = {}) => ({ weight: "risk", ended: null, acknowledged: null, ...more });

describe("what happened while the form was open", () => {
	it("row 12: over, no longer to be seen, worse, and acknowledged in the meantime", () => {
		const cases = [
			["nothing", finding(), finding(), []],
			["not in the list any more", finding(), undefined, ["lost"]],
			["over", finding(), finding({ ended: "2026-12-24T11:00:00.000Z", weight: "outage", acknowledged: given }), ["over"]],
			["worse", finding(), finding({ weight: "outage" }), ["worse"]],
			["better", finding(), finding({ weight: "note" }), []],
			["taken", finding(), finding({ acknowledged: given }), ["taken"]],
			["taken before the form", finding({ acknowledged: given }), finding({ acknowledged: { ...given } }), []],
			["replaced", finding({ acknowledged: given }), finding({ acknowledged: { ...given, reason: "other" } }), ["taken"]],
			["one that has run out", finding(), finding({ acknowledged: { ...given, until: "2026-12-24T11:00:00.000Z" } }), []],
			["one for less than it is now", finding(), finding({ weight: "outage", acknowledged: given }), ["worse"]],
			["both", finding(), finding({ weight: "outage", acknowledged: { ...given, weight: "outage" } }), ["worse", "taken"]]
		];
		for (const [what, opened, current, expected] of cases) expect(meanwhile(opened, current, NOW), what).toEqual(expected);
	});
});
