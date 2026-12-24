/**
 *
 *	@Project: @cldmv/digby-ext-health
 *	@Filename: tests/cause.test.vitest.mjs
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

import { describe, expect, it } from "vitest";
import { causeOf, CAUSES, circles } from "../src/lib/cause.mjs";

const occurrence = (code, more = {}) => ({
	code,
	subject: "s",
	held: { weight: "outage", since: "2026-12-24T00:00:00.000Z" },
	reason: null,
	values: null,
	...more
});

/** The code of what causes `covered`, when only `cause` is open. */
const by = (cause, covered) => causeOf(covered, [cause])?.code ?? null;

/** Each of `covered` has this cause, and none of `not` has. */
function table(line, cause, covered, not) {
	for (const one of covered) expect(by(cause, one), `${line} covers ${one.code}`).toBe(cause.code);
	for (const one of not) expect(by(cause, one), `${line} does not cover ${one.code}`).toBe(null);
}

const router = { values: { source: "router" } };
const tailscale = { values: { source: "tailscale" } };

describe("what a finding is only a consequence of", () => {
	it("row 27: each cell of the table is covered, and the same with another reason, value or subject is not", () => {
		const degraded = occurrence("app.degraded", { subject: "server" });
		table(
			"line 1",
			degraded,
			[occurrence("server.listener"), occurrence("server.certificate"), occurrence("health.source", { subject: "server" })],
			[occurrence("zones.down"), occurrence("health.source", { subject: "zones" }), occurrence("app.deploy")]
		);
		for (const subject of ["actions", "@example/other", "app", "health"]) {
			table("line 1", occurrence("app.degraded", { subject }), [], [occurrence("app.deploy"), occurrence("server.listener")]);
		}

		table(
			"line 2",
			occurrence("resolver.outside"),
			[
				occurrence("resolver.forwarders"),
				occurrence("resolver.encrypted"),
				occurrence("resolver.fallback"),
				occurrence("resolver.ready"),
				occurrence("resolver.trust", { reason: "fetching" }),
				occurrence("resolver.zone", { values: { internet: true } }),
				occurrence("networks.source", tailscale),
				occurrence("networks.tailnet", tailscale),
				occurrence("transfer.stale", { values: { internet: true } })
			],
			[
				occurrence("resolver.trust", { reason: "expired" }),
				occurrence("resolver.zone", { values: { internet: false } }),
				occurrence("resolver.zone", { values: { internet: "yes" } }),
				occurrence("resolver.zone"),
				occurrence("networks.source", router),
				occurrence("networks.tailnet", router),
				occurrence("transfer.stale", { values: { internet: false } }),
				occurrence("resolver.loop"),
				occurrence("server.certificate")
			]
		);

		const clock = occurrence("resolver.clock");
		const dated = ["resolver.encrypted", "resolver.fallback", "server.certificate", "networks.source"];
		for (const reason of ["expired", "early"]) table("line 3", clock, dated.map((code) => occurrence(code, { reason })), []);
		for (const reason of ["refused", "clock", null]) table("line 3", clock, [], dated.map((code) => occurrence(code, { reason })));
		table("line 3", clock, [occurrence("transfer.key", { reason: "clock" })], [occurrence("transfer.key", { reason: "expired" }), occurrence("resolver.ready")]);

		table("line 4", occurrence("resolver.intercepted"), [occurrence("resolver.ready")], [occurrence("resolver.forwarders")]);
		table(
			"line 5",
			occurrence("resolver.loop"),
			[occurrence("resolver.forwarders"), occurrence("networks.setup-differs")],
			[occurrence("resolver.ready"), occurrence("networks.source")]
		);
		table("line 6", occurrence("resolver.encrypted"), [occurrence("resolver.fallback")], [occurrence("resolver.ready")]);

		table(
			"line 7",
			occurrence("networks.source", router),
			["networks.setup-differs", "networks.share", "networks.tailnet"].map((code) => occurrence(code, router)),
			[
				occurrence("networks.setup-differs", tailscale),
				occurrence("networks.share"),
				occurrence("networks.source", { subject: "other", ...router }),
				occurrence("resolver.ready", router)
			]
		);
		table("line 7", occurrence("networks.source", tailscale), [], [occurrence("networks.share", router)]);

		table("line 8", occurrence("transfer.expired"), [occurrence("transfer.stale")], [occurrence("transfer.stale", { subject: "other" })]);
		expect(CAUSES.length).toBe(8);
		expect(Object.isFrozen(CAUSES) && CAUSES.every((line) => Object.isFrozen(line.covers))).toBe(true);
	});

	it("row 28: of two causes the first line wins, whatever the order of what is open", () => {
		const forwarders = occurrence("resolver.forwarders", { subject: "server" });
		const degraded = occurrence("app.degraded", { subject: "resolver" });
		const outside = occurrence("resolver.outside");
		const clock = occurrence("resolver.clock");
		const loop = occurrence("resolver.loop");
		const encrypted = occurrence("resolver.encrypted", { reason: "expired" });
		for (const open of [[degraded, outside, loop], [loop, outside, degraded]]) {
			expect(causeOf(forwarders, open), "the first line wins").toBe(degraded);
		}
		for (const open of [[outside, clock], [clock, outside]]) {
			expect(causeOf(encrypted, open), "the first line wins").toBe(outside);
		}
		expect(causeOf(forwarders, [loop, outside])).toBe(outside);

		const one = occurrence("networks.source", { subject: "a", ...router });
		const two = occurrence("networks.source", { subject: "b", ...router });
		const share = occurrence("networks.share", router);
		for (const open of [[one, two], [two, one]]) expect(causeOf(share, open), "two of one line").toBe(one);
		expect(causeOf(one, [one, two])).toBe(null);
		expect(causeOf(forwarders, [])).toBe(null);
	});

	it("row 29: a cause that is over or only a note causes nothing", () => {
		const forwarders = occurrence("resolver.forwarders");
		for (const weight of ["none", "note"]) {
			const outside = occurrence("resolver.outside", { held: { weight } });
			expect(causeOf(forwarders, [outside]), `a cause held at ${weight}`).toBe(null);
		}
		const risk = occurrence("resolver.outside", { held: { weight: "risk" } });
		expect(causeOf(forwarders, [risk])).toBe(risk);
		const over = occurrence("resolver.forwarders", { held: { weight: "none" } });
		expect(causeOf(over, [risk]), "one that is over can still be asked about").toBe(risk);
	});

	it("row 30: there is no circle in the table, and circles of two and of three steps are found", () => {
		expect(circles(CAUSES)).toEqual([]);
		const line = (cause, ...covered) => ({ cause: { code: cause }, covers: covered.map((code) => ({ code })) });
		const two = [line("a.one", "a.two"), line("a.two", "a.one")];
		expect(circles(two)).toEqual([["a.one", "a.two"]]);
		const both = [...two, line("b.one", "b.two"), line("b.two", "b.three"), line("b.three", "b.one", "a.one")];
		expect(circles(both), "direct ones only").toEqual([
			["a.one", "a.two"],
			["b.one", "b.two", "b.three"]
		]);
		expect(circles([line("c.one", "c.one")])).toEqual([["c.one"]]);
		expect(circles([{ cause: { code: "d.one" }, covers: [{ part: "d" }] }])).toEqual([["d.one"]]);
		expect(circles([{ cause: { code: "d.one" }, covers: [{ part: "d", except: "d.one" }] }, line("d.two", "d.one")])).toEqual([["d.one", "d.two"]]);
		expect(circles([])).toEqual([]);
	});
});
