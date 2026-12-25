/**
 *
 *	@Project: @cldmv/digby-ext-health
 *	@Filename: tests/changes.test.vitest.mjs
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

/* What became of the changes the page sent. */

import { describe, expect, it } from "vitest";
import { createChanges } from "../src/lib/changes.mjs";

describe("changes the page sent", () => {
	it("row 19: a refusal is kept until the next change or one that was taken, and a close counts as on its way until it is refused", () => {
		const changes = createChanges();
		let told = 0;
		const stop = changes.watch(() => told++);

		changes.sending("acknowledge", "a");
		expect(changes.closing("a")).toBe(false);
		changes.sending("close", "b");
		expect(changes.closing("b")).toBe(true);
		changes.refused("b", "no");
		expect([changes.closing("b"), changes.refusal("b"), changes.refusal("a"), told]).toEqual([false, "no", undefined, 1]);
		changes.sending("close", "b");
		expect([changes.closing("b"), changes.refusal("b")]).toEqual([true, undefined]);

		changes.refused("a", "no");
		changes.taken("a");
		expect([changes.refusal("a"), told]).toEqual([undefined, 3]);
		changes.taken("a");
		expect(told, "nothing to take away").toBe(3);

		stop();
		changes.refused("a", "late");
		expect([changes.refusal("a"), told]).toEqual(["late", 3]);
	});
});
