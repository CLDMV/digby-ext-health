/**
 *
 *	@Project: @cldmv/digby-ext-health
 *	@Filename: tests/page-order.test.vitest.mjs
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

/* A page opened offline with nothing saved, and a finding that arrives while the page is open. */

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { lineBox, lines, lineText, openPage, section, titles, when } from "./helpers/page.mjs";
import { ANN, finding, NOW } from "./helpers/parts.mjs";

const listener = (subject, more = {}) => finding("server.listener", subject, more);

let h = null;
let page = null;

beforeAll(async () => {
	vi.useFakeTimers({ toFake: ["Date", "setInterval", "clearInterval"] });
	vi.setSystemTime(new Date(NOW));
	h = await openPage();
});
afterAll(async () => {
	await h?.close();
	vi.useRealTimers();
});

describe("the page, from nothing", () => {
	// First: the device may hold nothing yet.
	it("row 17: opened offline with nothing saved it can't tell, back online it can", async () => {
		h.r.setOnline(false);
		page = await h.r.render("health.main");
		await h.calm();
		expect(lines(page)).toEqual(["unread"]);
		expect(lineText(page, "unread")).toBe("This device can't reach Digby and has nothing saved to show. Check the connection, then try again.");
		expect(lineBox(page, "unread").querySelector("button")?.textContent).toBe("Try again");
		expect(section(page, "open").hidden).toBe(true);
		h.r.setOnline(true);
		h.r.suspend();
		h.r.resume();
		await h.calm();
		expect(lines(page)).toEqual(["fine"]);
		h.r.unmount(page);
	});

	it("row 30: an outage that opens later stands above the risk that was there", async () => {
		await h.report([listener("risk.example.com")]);
		page = await h.r.render("health.main");
		await h.calm();
		// No whole list from here on, which would come sorted: the new row is read by id and lands at the end.
		h.r.stub("health.list", (filter) => {
			if (!filter?.ids) throw new Error("refused by the test");
			return h.t.as(ANN).invoke("health.list", filter);
		});
		await h.report([listener("risk.example.com"), listener("outage.example.com", { weight: "outage" })]);
		await when(page, () => titles(page, "open").length === 2);
		await h.calm();
		expect(titles(page, "open")).toEqual(["outage.example.com doesn't answer.", "risk.example.com doesn't answer."]);
		h.r.unmount(page);
	});
});
