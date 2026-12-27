/**
 *
 *	@Project: @cldmv/digby-ext-health
 *	@Filename: tests/page-strangers.test.vitest.mjs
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

/* Twelve strangers on the page are one row (digby#170, rows 9 and 10). */

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { buttonsOf, form, press, save, sent, type } from "./helpers/actions.mjs";
import { lines, lineText, openPage, rowsOf, when } from "./helpers/page.mjs";
import { ANN, finding, MINUTE, NOW } from "./helpers/parts.mjs";

const strangers = (count) =>
	Array.from({ length: count }, (_, index) => {
		const address = `10.0.10.${index + 10}`;
		return finding("server.stranger", address, { weight: "outage", reason: "outside", values: { address, listeners: ["lan"], asked: 3 } });
	});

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

describe("the page with many strangers", () => {
	it("row 9: twelve are one row, one thing at the top and one \"I know about this\", which folds the row away", async () => {
		await h.report(strangers(12));
		page = await h.r.render("health.main");
		await h.calm();
		expect(rowsOf(page, "open")).toHaveLength(1);
		expect(lines(page)).toEqual(["problems-outage"]);
		expect(lineText(page, "problems-outage")).toBe("One thing needs attention, and one of them affects your devices now.");
		const [row] = rowsOf(page, "open");
		expect(buttonsOf(row)).toEqual(["I know about this"]);
		press(row, "I know about this");
		await when(document.body, () => form() !== null);
		type("These are left out on purpose.");
		save();
		await when(document.body, () => form() === null);
		await sent(h);
		await when(page, () => rowsOf(page, "acknowledged").length === 1 && rowsOf(page, "open").length === 0);
	});

	it("row 10: a thirteenth joins: it is open again, and the row names the new one", async () => {
		await h.report(strangers(13), MINUTE);
		await h.calm();
		const listed = (await h.t.as(ANN).invoke("health.list")).filter((one) => one.ended === null);
		expect(listed.map((one) => [one.subject, one.values.count, one.acknowledged?.reason])).toEqual([["strangers", 13, "These are left out on purpose."]]);
		await when(page, () => rowsOf(page, "open").length === 1 && rowsOf(page, "acknowledged").length === 0);
		expect(rowsOf(page, "open")[0].textContent).toContain("Somebody knew about this before 10.0.10.22 was added: “These are left out on purpose.”");
	});
});
