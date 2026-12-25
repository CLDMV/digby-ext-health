/**
 *
 *	@Project: @cldmv/digby-ext-health
 *	@Filename: tests/page-viewer.test.vitest.mjs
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

/* The page of somebody who may only read: everything is there, and nothing can be done. */

import { _resetAdminRaise } from "@cldmv/rummage/admin-raise";
import { scratchDir } from "@cldmv/rummage/testing";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { DOWN, raise, rowFor } from "./helpers/actions.mjs";
import { openPage, rowsOf, section, when } from "./helpers/page.mjs";
import { ANN, finding, NOW, person } from "./helpers/parts.mjs";

let h = null;

beforeAll(async () => {
	vi.useFakeTimers({ toFake: ["Date", "setInterval", "clearInterval"] });
	vi.setSystemTime(new Date(NOW));
	_resetAdminRaise();
	const data = scratchDir("health-data-");
	raise(data, "deploy-1", "rolled back", NOW);
	h = await openPage({ who: person("dave"), data });
});
afterAll(async () => {
	await h?.close();
	vi.useRealTimers();
});

describe("the page of somebody who only reads", () => {
	it("row 11: no button anywhere, and everything is readable", async () => {
		await h.report([finding("server.listener", "a.example.com"), finding("server.listener", "b.example.com")]);
		const [first] = (await h.t.as(ANN).invoke("health.list")).filter((item) => item.subject === "b.example.com");
		const args = { reason: "Known.", until: "2026-12-30T12:00:00.000Z" };
		await h.t.as(ANN).invoke("records.apply", { recordType: "health-finding", op: "intent", intent: "acknowledge", id: first.id, args });
		const page = await h.r.render("health.main");
		await h.calm();
		await when(page, () => rowsOf(page, "open").length === 2 && rowsOf(page, "acknowledged").length === 1);
		expect(rowFor(page, "open", DOWN("a.example.com"))).toBeDefined();
		expect(rowFor(page, "acknowledged", DOWN("b.example.com")).textContent).toContain("“Known.”");
		expect(section(page, "open").textContent).toContain("An administrator can mark this as sorted out.");
		expect(page.querySelectorAll(".hui-rows__row button")).toHaveLength(0);
		h.r.unmount(page);
	});
});
