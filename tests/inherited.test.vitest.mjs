/**
 *
 *	@Project: @cldmv/digby-ext-health
 *	@Filename: tests/inherited.test.vitest.mjs
 *	@Date: 2026-12-27T00:00:00-08:00 (1798358400)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-27T00:00:00-08:00 (1798358400)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/* Which acknowledgement a new occurrence starts with (digby#169, rows 2 to 5 and 13 to 15). */

import { describe, expect, it } from "vitest";
import * as ack from "../src/lib/acknowledged.mjs";

const NOW = Date.parse("2026-12-24T12:00:00.000Z");
const DAY = 24 * 60 * 60_000;
const ago = (days) => new Date(NOW - days * DAY).toISOString();
const ahead = (days) => new Date(NOW + days * DAY).toISOString();
const [A, B] = ["10.0.10.1", "10.0.10.2"];

const given = (more = {}) => ({ reason: "known", until: ahead(10), by: "p_ada", weight: "risk", covers: [A, B], ...more });
const fresh = (code = "server.stranger", subject = "strangers") => ({ id: "new", code, subject });
/** A stored row of an occurrence that was over two days ago. */
const row = (id, acknowledged, more = {}) => ({
	id,
	code: "server.stranger",
	subject: "strangers",
	held: { weight: "none", since: ago(2) },
	since: ago(3),
	ended: ago(2),
	falls: [],
	reason: null,
	values: null,
	link: null,
	acknowledged,
	...more
});
const inherited = (occurrence, rows, now = NOW) => ack.inherited?.(occurrence, rows, now);

describe("what a new occurrence starts with", () => {
	it("row 2: a listener that fails again starts with nothing", () => {
		const listener = { code: "server.listener", subject: "a.example.com" };
		expect(inherited(fresh(listener.code, listener.subject), [row("one", given(), listener)])).toBe(null);
		expect([ack.outlives?.("server.stranger"), ack.outlives?.("server.listener")]).toEqual([true, false]);
	});

	it("row 3: after the day has passed nothing is taken over", () => {
		const rows = [row("one", given())];
		expect(inherited(fresh(), rows, NOW + 9 * DAY)).toEqual(given());
		expect(inherited(fresh(), rows, NOW + 11 * DAY)).toBe(null);
	});

	it("row 4: one given for risk is taken over by an outage, counts for nothing there, and counts again at risk", () => {
		const got = inherited({ ...fresh(), held: { weight: "outage" } }, [row("one", given())]);
		expect(got).toEqual(given());
		const at = (weight) => ({ weight, values: { addresses: [A] }, acknowledged: got });
		expect([ack.counts(at("outage"), NOW), ack.outgrown(at("outage"), NOW), ack.counts(at("risk"), NOW)]).toEqual([false, true, true]);
	});

	it("row 5: taken back at the latest one, nothing is taken over from an older one", () => {
		const older = row("one", given(), { since: ago(9), ended: ago(8) });
		expect(inherited(fresh(), [older])).toEqual(given());
		expect(inherited(fresh(), [older, row("two", null)])).toBe(null);
		expect(inherited(fresh(), [row("two", null), older])).toBe(null);
	});

	it("row 13: one from before addresses were covered is taken over as it is, and counts for nothing on a group", () => {
		const old = { reason: "known", until: ahead(10), by: null, weight: "risk" };
		const got = inherited({ ...fresh(), values: { addresses: [A] } }, [row("one", old)]);
		expect(got).toStrictEqual(old);
		expect(ack.counts({ weight: "risk", values: { addresses: [A] }, acknowledged: got }, NOW)).toBe(false);
	});

	it("row 14: the latest is the one not over, else over last, then begun last; neither itself nor another finding", () => {
		const [first, second] = [given({ reason: "first" }), given({ reason: "second" })];
		const both = (a, b) => [inherited(fresh(), [a, b])?.reason, inherited(fresh(), [b, a])?.reason];
		expect(both(row("one", first, { ended: ago(5) }), row("two", second, { ended: ago(2) })), "over last").toEqual(["second", "second"]);
		expect(both(row("one", first, { since: ago(4) }), row("two", second, { since: ago(3) })), "begun last").toEqual(["second", "second"]);
		expect(both(row("one", first), row("two", second, { ended: null, since: ago(9) })), "not over").toEqual(["second", "second"]);
		expect(both(row("one", first, { since: ago(9) }), row("new", second, { ended: null })), "itself").toEqual(["first", "first"]);
		expect(both(row("one", first, { since: ago(9) }), row("two", second, { subject: "others" })), "another").toEqual(["first", "first"]);
	});

	it("row 15: when an earlier one can't be used, nothing is taken over; one of another finding doesn't matter", () => {
		const older = row("one", given(), { since: ago(9), ended: ago(8) });
		const unusable = (more) => row("two", null, { held: { weight: "nonsense", since: ago(2) }, ...more });
		expect(inherited(fresh(), [older, unusable()])).toBe(null);
		expect(inherited(fresh(), [unusable(), older])).toBe(null);
		expect(inherited(fresh(), [older, unusable({ subject: "others" })])).toEqual(given());
	});
});
