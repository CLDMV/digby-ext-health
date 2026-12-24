/**
 *
 *	@Project: @cldmv/digby-ext-health
 *	@Filename: tests/entry.test.vitest.mjs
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
import { entry } from "../src/lib/entry.mjs";

const NOW = Date.parse("2026-12-24T15:00:00.000Z");

const good = () => ({
	code: "server.listener",
	subject: "10.0.10.11:53/udp",
	weight: "outage",
	since: "2026-12-24T14:05:00Z",
	reason: "taken",
	values: { address: "10.0.10.11", port: 53, more: [1, "a", true, null] },
	link: "server/listeners"
});

const NOTHING = { bad: true, code: null, subject: null };

/** A property that answers once and throws from then on. */
function once(target, key, value) {
	let reads = 0;
	Object.defineProperty(target, key, {
		enumerable: true,
		get() {
			if (reads++) throw new Error("read twice");
			return value;
		}
	});
	return target;
}

describe("an entry of a part's list", () => {
	it("row 1: a usable entry comes out equal and as a copy, and each wrong property makes it bad", () => {
		const raw = good();
		const result = entry("server", raw, NOW);
		expect(result, "the example entry").toEqual({ entry: good() });
		expect(result.entry).not.toBe(raw);
		raw.values.port = 54;
		raw.values.more.push(2);
		raw.subject = "changed";
		expect(result, "changed afterwards").toEqual({ entry: good() });

		const { code, subject } = good();
		const many = (count) => Object.fromEntries(Array.from({ length: count }, (_, index) => [`k${index}`, index]));
		for (const weight of ["none", "bad", "", "Outage", 1, undefined, null]) {
			expect(entry("server", { ...good(), weight }, NOW), "wrong weight").toEqual({ bad: true, code, subject });
		}
		for (const since of [undefined, null, 5, "yesterday", "2026-12-24", "2026-12-24T14:05:00", "2026-13-45T99:99:99Z"]) {
			expect(entry("server", { ...good(), since }, NOW), "wrong since").toEqual({ bad: true, code, subject });
		}
		for (const reason of ["Taken", "two words", "a.b", "", 5]) {
			expect(entry("server", { ...good(), reason }, NOW), "wrong reason").toEqual({ bad: true, code, subject });
		}
		for (const link of [5, {}, false]) {
			expect(entry("server", { ...good(), link }, NOW), "wrong link").toEqual({ bad: true, code, subject });
		}
		const wrongValues = [
			"x",
			5,
			[],
			new Date(NOW),
			many(21),
			{ a: "x".repeat(501) },
			{ a: {} },
			{ a: [[1]] },
			{ a: ["x".repeat(501)] },
			{ a: Array.from({ length: 51 }, () => 1) },
			{ a: Number.NaN },
			{ a: undefined },
			{ a: () => 1 }
		];
		for (const [index, values] of wrongValues.entries()) {
			expect(entry("server", { ...good(), values }, NOW), `wrong values ${index}`).toEqual({ bad: true, code, subject });
		}
		for (const wrong of ["Server.listener", "server", "server.a.b", "server.listener_x", "server.-x", 5, undefined]) {
			expect(entry("server", { ...good(), code: wrong }, NOW), "wrong code").toEqual({ bad: true, code: null, subject });
		}
		for (const wrong of ["", "x".repeat(201), 5, undefined]) {
			expect(entry("server", { ...good(), subject: wrong }, NOW), "wrong subject").toEqual({ bad: true, code, subject: null });
		}

		const limits = { ...good(), subject: "x".repeat(200), code: "server.a-b-2", values: { ...many(18), t: "x".repeat(500), l: Array.from({ length: 50 }, () => 1) } };
		expect(entry("server", limits, NOW), "at the limits").toEqual({ entry: limits });
		const bare = { code, subject, weight: "note", since: good().since };
		expect(entry("server", bare, NOW), "without the optional ones").toStrictEqual({ entry: bare });
		expect(entry("server", { ...bare, reason: null, link: null, values: null }, NOW), "with nulls").toStrictEqual({ entry: bare });
	});

	it("row 2: whatever comes in is bad and never an error, and each property is read once", () => {
		for (const raw of [null, undefined, "server.listener", 5, true, [], [good()]]) {
			expect(entry("server", raw, NOW), "not an object").toEqual(NOTHING);
		}
		const boom = () => {
			throw new Error("no");
		};
		const hostile = new Proxy(good(), { get: boom, has: boom, ownKeys: boom, getPrototypeOf: boom });
		expect(entry("server", hostile, NOW), "a proxy that throws").toEqual(NOTHING);
		const revoked = Proxy.revocable({}, {});
		revoked.revoke();
		expect(entry("server", revoked.proxy, NOW), "a revoked proxy").toEqual(NOTHING);
		expect(entry("server", { ...good(), values: hostile }, NOW).bad, "values that throw").toBe(true);

		const { code, subject } = good();
		const wrong = once({ ...good(), weight: "nonsense" }, "code", code);
		expect(entry("server", wrong, NOW), "read twice").toEqual({ bad: true, code, subject });

		const single = {};
		for (const [key, value] of Object.entries(good())) once(single, key, value);
		expect(entry("server", single, NOW), "each property once").toEqual({ entry: good() });
		const inner = { ...good(), values: once({}, "address", "10.0.10.11") };
		expect(entry("server", inner, NOW).entry?.values, "each value once").toEqual({ address: "10.0.10.11" });
	});

	it("row 3: an entry with another part's code is bad", () => {
		const { subject } = good();
		expect(entry("server", { ...good(), code: "zones.down" }, NOW), "another part's code").toEqual({ bad: true, code: "zones.down", subject });
		expect(entry("zones", { ...good(), code: "zones.down" }, NOW).entry?.code).toBe("zones.down");
	});

	it("row 4: a since in the future becomes now", () => {
		const tomorrow = "2026-12-25T15:00:00Z";
		expect(entry("server", { ...good(), since: tomorrow }, NOW).entry.since, "a since in the future").toBe(new Date(NOW).toISOString());
		const exactly = "2026-12-24T15:00:00Z";
		expect(entry("server", { ...good(), since: exactly }, NOW).entry.since).toBe(exactly);
		expect(entry("server", { ...good(), since: tomorrow }).entry.since).toBe(tomorrow);
	});
});
