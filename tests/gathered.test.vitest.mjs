/**
 *
 *	@Project: @cldmv/digby-ext-health
 *	@Filename: tests/gathered.test.vitest.mjs
 *	@Date: 2026-12-25T23:29:36-08:00 (1798270176)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-25T23:29:36-08:00 (1798270176)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/* Many strangers are one finding: what comes out of one part's result (digby#170, rows 1, 7 and 8). */

import { describe, expect, it } from "vitest";
import { partResult } from "../src/lib/read.mjs";

const stranger = (address, more = {}) => ({ code: "server.stranger", subject: address, weight: "outage", since: "2026-12-24T11:00:00.000Z", reason: "outside", link: "server", values: { address, listeners: ["lan"], asked: 7 }, ...more });
const policy = { code: "server.policy", subject: "policy", weight: "risk", since: "2026-12-24T11:00:00.000Z" };
const read = (findings, more = {}) => partResult("server", "read", { findings, ...more });
const gather = async (result) => (await import("../src/lib/gathered.mjs")).gathered(result);
const freeze = (value) => {
	if (value && typeof value === "object") Object.values(value).forEach(freeze);
	return Object.freeze(value);
};

describe("gathered", () => {
	it("row 1: three strangers and the policy give the policy unchanged and one finding for the three", async () => {
		const given = freeze(
			read([stranger("10.0.10.3"), policy, stranger("10.0.10.1", { since: "2026-12-24T09:00:00.000Z" }), stranger("10.0.10.2", { reason: "recursion" })])
		);
		const { findings } = await gather(given);
		expect(findings).toHaveLength(2);
		expect(findings[0]).toBe(policy);
		expect(findings[1]).toEqual({
			code: "server.stranger",
			subject: "strangers",
			weight: "outage",
			since: "2026-12-24T09:00:00.000Z",
			reason: "several",
			link: "server",
			values: { count: 3, addresses: ["10.0.10.1", "10.0.10.2", "10.0.10.3"], shown: ["10.0.10.1", "10.0.10.2", "10.0.10.3"], more: 0 }
		});
	});

	it("row 1: one stranger keeps the server's reason and names its address", async () => {
		const [one] = (await gather(read([stranger("10.0.10.1", { reason: "recursion" })]))).findings;
		expect([one.subject, one.reason, one.values.address, one.values.count]).toEqual(["strangers", "recursion", "10.0.10.1", 1]);
	});

	it("row 5: an entry that can't be used has the group's subject", async () => {
		const given = read([], { bad: 1, broken: [{ code: "server.stranger", subject: "10.0.10.1" }, { code: "server.policy", subject: "policy" }] });
		const out = await gather(given);
		expect(out.broken).toEqual([{ code: "server.stranger", subject: "strangers" }, { code: "server.policy", subject: "policy" }]);
		expect([out.findings, out.bad]).toEqual([[], 1]);
	});

	it("row 7: what has nothing to gather comes back as it is", async () => {
		const same = [partResult("server", "failed", { why: "error" }), partResult("server", "missing"), partResult("server", "absent"), read([policy]), read([])];
		for (const given of same) expect(await gather(given)).toBe(given);
	});

	it("row 8: of 12 addresses the texts name 10, and all 12 are kept", async () => {
		const all = Array.from({ length: 12 }, (_, index) => `10.0.10.${index + 10}`);
		const [one] = (await gather(read(all.map((address) => stranger(address))))).findings;
		expect([one.values.count, one.values.shown, one.values.more, one.values.addresses]).toEqual([12, all.slice(0, 10), 2, all]);
	});
});
