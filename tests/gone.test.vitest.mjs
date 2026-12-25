/**
 *
 *	@Project: @cldmv/digby-ext-health
 *	@Filename: tests/gone.test.vitest.mjs
 *	@Date: 2026-12-25T00:00:00-08:00 (1798185600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-25T00:00:00-08:00 (1798185600)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { describe, expect, it } from "vitest";
import { goneSince } from "../src/lib/gone.mjs";

const since = "2026-12-24T11:00:00.000Z";

describe("a problem that is gone and still watched", () => {
	it("row 15: open and no longer reported, and only then", () => {
		expect(goneSince({ ended: null, seen: { weight: "none", since } })).toBe(since);
		expect(goneSince({ ended: null, seen: { weight: "note", since } }), "less, but still there").toBeNull();
		expect(goneSince({ ended: null, seen: { weight: "risk", since } })).toBeNull();
		expect(goneSince({ ended: since, seen: { weight: "none", since } }), "over").toBeNull();
		expect(goneSince({ ended: null, seen: null }), "a row that says nothing about it").toBeNull();
		expect(goneSince({ ended: null }), "a row from before").toBeNull();
	});
});
