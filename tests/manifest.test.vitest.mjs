/**
 *
 *	@Project: @cldmv/digby-ext-health
 *	@Filename: tests/manifest.test.vitest.mjs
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

/* What the manifest declares. */

import { describe, expect, it } from "vitest";
import manifest from "../rummage.manifest.mjs";

describe("manifest", () => {
	it("row 18: the record type, the live state and the two permissions, nothing public", () => {
		const type = manifest.records["health-finding"];
		expect(type.scope).toBe("org");
		expect(type.drive).toBe(false);
		expect(type.history).toEqual({ keep: 1 });
		expect(type.title, "no name of anything in the title").not.toMatch(/\{(subject|values)/);
		expect(manifest.state).toEqual({ health: { scope: "org", read: "health.checks" } });
		expect(Object.keys(manifest.permissions).sort()).toEqual(["digby.health.acknowledge", "digby.health.view"]);
		expect(manifest).not.toHaveProperty("public");
	});
});
