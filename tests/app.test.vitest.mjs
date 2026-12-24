/**
 *
 *	@Project: @cldmv/digby-ext-health
 *	@Filename: tests/app.test.vitest.mjs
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
import { appFindings } from "../src/lib/app.mjs";

const at = "2026-12-24T10:00:00.000Z";
const reports = () => ({
	raised: [{ id: "a1", kind: "deploy-rollback-refused", reason: "the guard refused it", at }],
	degraded: { reasons: ["actions-timing-out"], since: at, deadlines: 3 },
	failed: [
		{ id: "@cldmv/digby-ext-zones", kind: "activation", error: "x" },
		{ id: "@cldmv/digby-ext-zones", kind: "load", error: "y" },
		{ id: "@cldmv/digby-ext-machines", kind: "load", error: "x" },
		{ id: "@example/other", kind: "activation", error: "x" }
	]
});

describe("what rummage reports about itself", () => {
	it("row 22: raised problems, a degraded host and extensions that failed become findings of the part app", () => {
		const part = appFindings(reports());
		expect(
			part.findings.map((found) => [found.subject, found.weight]),
			"subjects and weights"
		).toEqual([
			["a1", "risk"],
			["actions", "risk"],
			["zones", "outage"],
			["machines", "risk"],
			["@example/other", "risk"]
		]);
		expect(part).toEqual({
			part: "app",
			state: "read",
			bad: 0,
			unnamed: false,
			why: null,
			broken: [],
			findings: [
				{ code: "app.deploy", subject: "a1", weight: "risk", since: at, values: { kind: "deploy-rollback-refused", reason: "the guard refused it" } },
				{ code: "app.degraded", subject: "actions", weight: "risk", since: at, values: { reasons: ["actions-timing-out"] } },
				{ code: "app.degraded", subject: "zones", weight: "outage", since: null },
				{ code: "app.degraded", subject: "machines", weight: "risk", since: null },
				{ code: "app.degraded", subject: "@example/other", weight: "risk", since: null }
			]
		});
		const twice = reports().raised;
		expect(appFindings({ raised: [...twice, { ...twice[0], reason: "again" }], degraded: null, failed: [] }).findings, "the first of two counts").toEqual([
			part.findings[0]
		]);
		for (const name of ["server", "resolver", "zones", "views"]) {
			expect(appFindings({ raised: [], degraded: null, failed: [{ id: `@cldmv/digby-ext-${name}`, kind: "load" }] }).findings[0].weight).toBe("outage");
		}
		expect(appFindings({ raised: [], degraded: null, failed: [] }).findings).toEqual([]);
		expect(appFindings({ raised: [], degraded: null, failed: [{ id: null, kind: "init" }] }).findings[0].subject).toBe("extensions");

		for (const key of ["raised", "degraded", "failed"]) {
			const partly = appFindings({ ...reports(), [key]: undefined });
			expect([partly.state, partly.why, partly.findings], "an input that could not be read").toEqual(["failed", "error", []]);
		}
		expect(appFindings({ ...reports(), raised: null }).why).toBe("shape");
		const nameless = appFindings({ raised: [null, { kind: "x" }], degraded: null, failed: [] });
		expect([nameless.bad, nameless.unnamed, nameless.findings]).toEqual([2, false, []]);
	});
});
