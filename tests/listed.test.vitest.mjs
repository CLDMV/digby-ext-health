/**
 *
 *	@Project: @cldmv/digby-ext-health
 *	@Filename: tests/listed.test.vitest.mjs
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

/* Which findings a caller sees, with what. */

import { describe, expect, it } from "vitest";
import { listed } from "../src/lib/listed.mjs";
import { toFields } from "../src/lib/stored.mjs";

const NOW = Date.parse("2026-12-24T12:00:00.000Z");
const DAY = 24 * 60 * 60_000;
const iso = (time) => new Date(time).toISOString();

const occurrence = (key, code, subject, more = {}) => ({
	id: key,
	part: code.split(".")[0],
	code,
	subject,
	seen: { weight: "risk", since: iso(NOW - 60_000) },
	held: { weight: "risk", since: iso(NOW - 60_000) },
	since: iso(NOW - 60_000),
	ended: null,
	falls: [],
	reason: null,
	values: null,
	link: null,
	unchecked: null,
	...more
});
const stored = (o, more = {}) => ({ ...toFields(o), id: o.id, rowVersion: 3, ...more });
const over = (days) => ({ ended: iso(NOW - days * DAY), held: { weight: "none", since: iso(NOW - days * DAY) } });

describe("listed", () => {
	it("row 17: memory counts, the row gives version and acknowledgement, and filters are checked", () => {
		const given = { reason: "known", until: iso(NOW + DAY), by: null, weight: "risk" };
		const a = occurrence("a", "server.listener", "a.example.com", { values: { n: 2 }, since: iso(NOW - 5 * 60_000) });
		const b = occurrence("b", "server.listener", "b.example.com", { held: { weight: "outage", since: iso(NOW) } });
		const c = occurrence("c", "server.listener", "c.example.com", over(0));
		const d = occurrence("d", "server.certificate", "dns.example.com", { reason: "expired" });
		const e = occurrence("e", "resolver.clock", "clock");
		const old = occurrence("f", "server.listener", "f.example.com", over(10));
		const rows = [
			stored({ ...a, values: { n: 1 } }, { acknowledged: given }),
			stored({ ...c, ...{ ended: null, held: a.held } }),
			stored(d),
			stored(e),
			stored(old)
		];
		const memory = { open: [a, b, d, e], ended: [c] };
		const ask = (filter, context = {}) => listed(filter, { rows, memory, now: NOW, ...context });
		const idsOf = (filter) => ask(filter).findings.map((item) => item.id);

		const all = ask().findings;
		expect(all.map((item) => item.id), "outage first, then by since and name, ended last").toEqual(["b", "a", "e", "d", "c"]);
		const byId = Object.fromEntries(all.map((item) => [item.id, item]));
		expect(byId.a.values, "values from memory").toEqual({ n: 2 });
		expect(byId.a.rowVersion).toBe(3);
		expect(byId.a.acknowledged).toEqual(given);
		expect(byId.a.counts).toBe(true);
		expect(byId.b, "not stored yet").not.toHaveProperty("rowVersion");
		expect(byId.b.counts).toBe(false);
		expect(byId.c.ended, "over in memory, open in the row").toBe(iso(NOW));
		expect(byId.c.weight).toBe("none");
		expect(byId.d.cause).toBe("e");
		expect(byId.d.seen).toEqual(d.seen);
		expect(byId.d.part).toBe("server");

		const certificates = ask({ codes: ["server.certificate"] }).findings;
		expect(certificates.map((item) => [item.id, item.cause]), "the cause is filtered out").toEqual([["d", "e"]]);
		expect(idsOf({ ids: ["a", "e"] })).toEqual(["a", "e"]);
		expect(idsOf({ days: 30 })).toEqual(["b", "a", "e", "d", "c", "f"]);
		expect(idsOf({ days: 0 })).toEqual(["b", "a", "e", "d", "c"]);
		expect(idsOf({ days: 90, codes: undefined })).toContain("f");

		for (const [filter, name] of [
			[{ codes: "server.listener" }, "codes"],
			[{ ids: [1] }, "ids"],
			[{ days: 91 }, "days"],
			[{ days: -1 }, "days"],
			[{ days: "7" }, "days"],
			[{ other: 1 }, "other"],
			["all", "filter"]
		]) {
			expect(ask(filter), JSON.stringify(filter)).toEqual({ refused: name });
		}

		const first = ask({}, { memory: null }).findings;
		expect(first.map((item) => item.id).sort()).toEqual(["a", "c", "d", "e"]);
		for (const item of first) expect(item.seen).toBeNull();
	});
});
