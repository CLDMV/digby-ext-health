/**
 *
 *	@Project: @cldmv/digby-ext-health
 *	@Filename: tests/stored.test.vitest.mjs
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

/* What is stored of an occurrence, and which stored rows are usable. */

import { describe, expect, it } from "vitest";
import { appFindings } from "../src/lib/app.mjs";
import { partResult } from "../src/lib/read.mjs";
import { emptied, fromRow, OWNER, toFields } from "../src/lib/stored.mjs";
import { track } from "../src/lib/track.mjs";

const START = Date.parse("2026-12-24T12:00:00.000Z");
const SHAPE = ["code", "ended", "falls", "held", "link", "reason", "since", "subject", "values"];

const VALID = Object.freeze({
	id: "a",
	code: "server.listener",
	subject: "dns.example.com",
	held: { weight: "risk", since: "2026-12-24T11:00:00.000Z" },
	since: "2026-12-24T11:00:00.000Z",
	ended: null,
	falls: [],
	reason: null,
	values: null,
	link: null
});

describe("stored", () => {
	it("row 1: what a round writes comes back equal, and it is exactly the fields of the shape", () => {
		let n = 0;
		const id = () => `id-${++n}`;
		const server = partResult("server", "read", {
			findings: [{ code: "server.listener", subject: "dns.example.com", weight: "risk", since: "2026-12-24T11:00:00.000Z", reason: "expired", values: { address: "10.0.10.2" }, link: "server.listeners" }]
		});
		const zones = partResult("zones", "failed", { why: "error" });
		const long = "x".repeat(2000);
		const app = appFindings({ raised: [{ id: "deploy-1", kind: "deploy", reason: long, at: "2026-12-24T11:00:00.000Z" }], degraded: null, failed: [] });
		const first = track({ open: [], ended: [] }, [server, zones, app], { now: START, id });
		const { open } = track(first, [server, zones, app], { now: START + 11 * 60_000, id });
		expect(open.map((o) => o.code).sort()).toEqual(["app.deploy", "health.source", "server.listener"]);
		expect(OWNER).toBe("@cldmv/digby-ext-health");
		for (const occurrence of open) {
			const fields = toFields(occurrence);
			expect(Object.keys(fields).sort()).toEqual(SHAPE);
			const row = { ...JSON.parse(JSON.stringify(fields)), id: occurrence.id, rowVersion: 1 };
			const back = fromRow(row);
			expect(back, `${occurrence.code} can be used again`).not.toBeNull();
			for (const key of SHAPE) expect(back.occurrence[key], `${occurrence.code}.${key}`).toEqual(occurrence[key]);
			expect(back.occurrence.part).toBe(occurrence.part);
			expect(back.occurrence.unchecked).toBeNull();
			expect(back.acknowledged).toBeNull();
			expect(back.closed).toBeNull();
		}
		expect(open.find((o) => o.code === "app.deploy").values.reason).toHaveLength(2000);
		expect(emptied()).toEqual({ subject: null, reason: null, values: null, link: null, acknowledged: null, closed: null });
	});

	it("row 2: a row with a wrong or missing field gives null, never an error", () => {
		expect(fromRow(VALID)).not.toBeNull();
		const without = (key) => Object.fromEntries(Object.entries(VALID).filter(([name]) => name !== key));
		const wrong = [
			...["code", "subject", "held", "since", "ended", "falls", "reason", "values", "link"].map(without),
			{ ...VALID, code: "nodot" },
			{ ...VALID, code: 5 },
			{ ...VALID, subject: "" },
			{ ...VALID, subject: 5 },
			{ ...VALID, held: { weight: "bad", since: VALID.since } },
			{ ...VALID, held: { weight: "risk", since: "yesterday" } },
			{ ...VALID, held: null },
			{ ...VALID, since: "yesterday" },
			{ ...VALID, ended: "yesterday" },
			{ ...VALID, falls: "x" },
			{ ...VALID, falls: ["x"] },
			{ ...VALID, reason: 5 },
			{ ...VALID, link: 5 },
			{ ...VALID, values: "a" },
			{ ...VALID, values: [1] },
			null,
			undefined,
			5
		];
		wrong.forEach((row, index) => expect(fromRow(row), `case ${index}`).toBeNull());
	});
});
