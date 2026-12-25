/**
 *
 *	@Project: @cldmv/digby-ext-health
 *	@Filename: tests/grouped.test.vitest.mjs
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

/* In which section and below which cause each finding stands. */

import { describe, expect, it } from "vitest";
import { grouped } from "../src/lib/grouped.mjs";

const NOW = Date.parse("2026-12-24T12:00:00.000Z");
const at = (hour) => `2026-12-24T${String(hour).padStart(2, "0")}:00:00.000Z`;
const found = (id, more = {}) => ({ id, code: "server.listener", subject: id, weight: "risk", since: at(10), ended: null, cause: null, acknowledged: null, ...more });
const known = (weight = "risk", ms = 5000) => ({ reason: "known", until: new Date(NOW + ms).toISOString(), by: null, weight });
const ids = (list) => list.map(({ finding, cause }) => [finding.id, cause?.id ?? null]);

describe("grouped", () => {
	it("row 8: each consequence right after its cause, the groups counted, the order not that of the rows", () => {
		const rows = [
			found("d", { cause: "c" }),
			found("b", { since: at(9) }),
			found("c", { weight: "note", cause: "a", since: at(11) }),
			found("a"),
			found("n", { weight: "note" }),
			found("z", { weight: "outage", since: at(11) })
		];
		const result = grouped(rows, NOW);
		expect(ids(result.open)).toEqual([
			["z", null],
			["b", null],
			["a", null],
			["c", "a"],
			["d", "c"],
			["n", null]
		]);
		expect([result.things, result.outages, result.pressing]).toEqual([3, 1, 4]);
		expect(result.acknowledged).toEqual([]);
		expect(result.ends).toBe(Infinity);
	});

	it("row 8: below an acknowledged cause a heavier consequence stands by itself", () => {
		const cause = found("cause", { acknowledged: known() });
		const same = found("same", { cause: "cause" });
		const worse = found("worse", { cause: "cause", weight: "outage" });
		const result = grouped([cause, same, worse], NOW);
		expect(ids(result.open)).toEqual([["worse", null]]);
		expect(ids(result.acknowledged)).toEqual([
			["cause", null],
			["same", "cause"]
		]);
		expect(result.acknowledged.map((entry) => entry.acknowledgement?.reason ?? null)).toEqual(["known", null]);
		expect([result.things, result.outages, result.pressing, result.ends]).toEqual([1, 1, 3, 5000]);
	});

	it("row 8: what is over, the latest end first", () => {
		const rows = [found("early", { weight: "none", ended: at(10) }), found("late", { weight: "none", ended: at(11) })];
		const result = grouped(rows, NOW);
		expect(ids(result.over)).toEqual([
			["late", null],
			["early", null]
		]);
		expect([result.open, result.things, result.pressing]).toEqual([[], 0, 0]);
	});

	it("row 9: two with the same code and subject, one over and one open, both appear", () => {
		const rows = [found("old", { subject: "x", weight: "none", ended: at(10) }), found("new", { subject: "x" })];
		const result = grouped(rows, NOW);
		expect([ids(result.open), ids(result.over)]).toEqual([[["new", null]], [["old", null]]]);
	});
});
