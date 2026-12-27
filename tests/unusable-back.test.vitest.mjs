/**
 *
 *	@Project: @cldmv/digby-ext-health
 *	@Filename: tests/unusable-back.test.vitest.mjs
 *	@Date: 2026-12-24T00:38:53-08:00 (1798101533)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-24T00:38:53-08:00 (1798101533)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/* A problem that had gone quiet and comes back with an entry health can't use is not gone (digby#138). */

import { describe, expect, it } from "vitest";
import { gathered } from "../src/lib/gathered.mjs";
import { goneSince } from "../src/lib/gone.mjs";
import { finding, follow, iso, read } from "./helpers/track-fixtures.mjs";

const unusable = (code = "server.listener", subject = "10.0.10.11:53/udp") => read("server", [], { bad: 1, broken: [{ code, subject }] });
const one = (result) => result.open[0];

describe("an unusable entry after quiet", () => {
	it("row 1: reported, gone, then unusable: seen at the weight that counts, and no longer gone", () => {
		const run = follow();
		run.step(0, [read("server", [finding()])]);
		expect(goneSince(one(run.step(1, [read("server")])))).toBe(iso(1));
		const back = run.step(5, [unusable()]);
		expect(one(back).seen).toEqual({ weight: "outage", since: iso(5) });
		expect([goneSince(one(back)), one(back).held, one(back).reason, back.save]).toEqual([null, { weight: "outage", since: iso(0) }, "taken", []]);
		expect(one(run.step(6, [unusable()])).seen, "from that moment, not from every round").toEqual({ weight: "outage", since: iso(5) });
	});

	it("row 2: it stays open while unusable, and the ten minutes start anew when it goes", () => {
		const run = follow();
		run.step(0, [read("server", [finding()])]);
		run.step(1, [read("server")]);
		run.step(5, [unusable()]);
		expect(run.step(30, [unusable()]).ended).toEqual([]);
		expect(run.step(31, [read("server")]).open.map(goneSince)).toEqual([iso(31)]);
		expect(run.step(40, [read("server")]).ended).toEqual([]);
		expect(run.step(42, [read("server")]).ended.map((o) => o.ended)).toEqual([iso(31)]);
	});

	it("row 3: a lower weight that was read stays as it was", () => {
		const run = follow();
		run.step(0, [read("server", [finding()])]);
		run.step(1, [read("server", [finding({ weight: "note" })])]);
		expect(one(run.step(2, [unusable()])).seen).toEqual({ weight: "note", since: iso(1) });
	});

	it("row 5: read as lower just before it went quiet: what still counts is what it comes back at", () => {
		const run = follow();
		run.step(0, [read("server", [finding()])]);
		run.step(1, [read("server", [finding({ weight: "note" })])]);
		run.step(2, [read("server")]);
		const back = one(run.step(3, [unusable()]));
		expect([back.seen, back.held]).toEqual([
			{ weight: "outage", since: iso(3) },
			{ weight: "outage", since: iso(0) }
		]);
	});

	it("row 4: the strangers, all gone and then only unusable ones", () => {
		const run = follow();
		const stranger = finding({ code: "server.stranger", subject: "10.0.10.9", reason: "outside" });
		run.step(0, [gathered(read("server", [stranger]))]);
		run.step(1, [gathered(read("server"))]);
		const back = one(run.step(5, [gathered(unusable("server.stranger", "10.0.10.9"))]));
		expect([back.subject, back.seen, back.values.count]).toEqual(["strangers", { weight: "outage", since: iso(5) }, 1]);
	});
});
