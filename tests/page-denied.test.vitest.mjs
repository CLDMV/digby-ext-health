/**
 *
 *	@Project: @cldmv/digby-ext-health
 *	@Filename: tests/page-denied.test.vitest.mjs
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

/* The page for a person who may not see health: a file of its own, since the renderer has one identity. */

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { lines, lineText, openPage } from "./helpers/page.mjs";
import { NOW, person } from "./helpers/parts.mjs";

let h = null;

beforeAll(async () => {
	vi.useFakeTimers({ toFake: ["Date", "setInterval", "clearInterval"] });
	vi.setSystemTime(new Date(NOW));
	h = await openPage({ who: person("bob") });
});
afterAll(async () => {
	await h?.close();
	vi.useRealTimers();
});

describe("the page without the right", () => {
	it("row 25: it says so, and nothing else", async () => {
		const page = await h.r.render("health.main");
		await h.calm();
		expect(lines(page)).toEqual(["denied"]);
		expect(lineText(page, "denied")).toBe("You aren't allowed to see this. Ask an administrator.");
		expect([...page.querySelectorAll("[data-section]")].filter((box) => !box.hidden)).toEqual([]);
	});
});
