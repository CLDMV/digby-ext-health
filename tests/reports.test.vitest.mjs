/**
 *
 *	@Project: @cldmv/digby-ext-health
 *	@Filename: tests/reports.test.vitest.mjs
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

/* What rummage says about itself. */

import { describe, expect, it } from "vitest";
import { appFindings } from "../src/lib/app.mjs";
import { createReports } from "../src/lib/reports.mjs";

const AT = "2026-12-24T11:00:00.000Z";
const PROBLEM = { id: "deploy-1", kind: "deploy", reason: "rolled back", at: AT, raisedAt: AT };
const BUSY = { reason: "actions-timing-out", since: AT, lastDeadlineAt: AT, deadlines: 3 };

describe("reports", () => {
	it("row 5: one source failing leaves the other, and a busy host keeps its reason", async () => {
		const noRaised = await createReports({
			raised: async () => {
				throw new Error("no");
			},
			degraded: () => BUSY
		})();
		expect(noRaised.raised).toBeUndefined();
		expect(noRaised.degraded).toEqual({ reasons: ["actions-timing-out"], since: AT });

		const noDegraded = await createReports({
			raised: async () => [PROBLEM],
			degraded: () => {
				throw new Error("no");
			}
		})();
		expect(noDegraded.degraded).toBeUndefined();
		expect(noDegraded.raised).toEqual([PROBLEM]);

		const busy = await createReports({ raised: async () => [], degraded: () => BUSY })();
		expect(busy.failed).toEqual([]);
		const app = appFindings(busy);
		expect(app.findings).toEqual([{ code: "app.degraded", subject: "actions", weight: "risk", since: AT, values: { reasons: ["actions-timing-out"] } }]);
		expect(appFindings(await createReports({ raised: async () => [], degraded: () => null })()).state).toBe("read");
	});
});
