/**
 *
 *	@Project: @cldmv/digby-ext-health
 *	@Filename: tests/page-close.test.vitest.mjs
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

/* Closing a deployment problem on the page, beside an earlier one with the same subject that is over. */

import { _resetAdminRaise } from "@cldmv/rummage/admin-raise";
import { scratchDir } from "@cldmv/rummage/testing";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { buttonsOf, press, raise, rowFor, sent, writes } from "./helpers/actions.mjs";
import { openPage, rowsOf, when } from "./helpers/page.mjs";
import { ANN, compose, JOB, MINUTE, NOW, rows, silence, writeParts } from "./helpers/parts.mjs";

const problem = (reason) => `Digby's installation reported a problem: ${reason}`;

let h = null;

beforeAll(async () => {
	vi.useFakeTimers({ toFake: ["Date", "setInterval", "clearInterval"] });
	vi.setSystemTime(new Date(NOW));
	silence();
	_resetAdminRaise();
	const data = scratchDir("health-data-");
	raise(data, "deploy-1", "first", NOW);
	const t = await compose({ roots: writeParts({ server: "leaf" }).roots, data });
	await t.scheduler.run(JOB);
	const [{ id }] = await t.as(ANN).invoke("health.list");
	await t.as(ANN).invoke("records.apply", { recordType: "health-finding", op: "intent", intent: "close", id });
	vi.setSystemTime(Date.now() + 10_000);
	await t.scheduler.run(JOB);
	await t.close();

	_resetAdminRaise();
	vi.setSystemTime(Date.now() + MINUTE);
	raise(data, "deploy-1", "second", new Date().toISOString());
	h = await openPage({ data });
});
afterAll(async () => {
	await h?.close();
	vi.useRealTimers();
});

/** The button of the confirm dialog, which is outside the page. */
const answer = (page, label) => [...document.querySelectorAll("button")].find((button) => !page.contains(button) && button.textContent === label);

describe("closing a deployment problem", () => {
	it("row 7: only the open one has the button, it asks first, it closes that one, and only once", { timeout: 10_000 }, async () => {
		const page = await h.r.render("health.main");
		await h.calm();
		await when(page, () => rowFor(page, "open", problem("second")) !== undefined && rowFor(page, "over", problem("first")) !== undefined);
		const row = rowFor(page, "open", problem("second"));
		expect(buttonsOf(row)).toEqual(["It's sorted out"]);
		expect(buttonsOf(rowFor(page, "over", problem("first")))).toEqual([]);

		press(row, "It's sorted out");
		await when(document.body, () => answer(page, "Cancel") !== undefined);
		expect(document.body.textContent).toContain("Is the update sorted out?");
		answer(page, "Cancel").click();
		await when(document.body, () => answer(page, "Cancel") === undefined);
		await h.calm();
		expect(writes(h), "cancelled").toEqual([]);

		// Offline nothing is answered yet: no second close to send.
		h.r.setOnline(false);
		press(row, "It's sorted out");
		await when(document.body, () => answer(page, "It's sorted out") !== undefined);
		answer(page, "It's sorted out").click();
		await when(page, () => buttonsOf(rowFor(page, "open", problem("second"))).length === 0);
		h.r.setOnline(true);
		await sent(h);
		expect(rows(h.t).filter((stored) => stored.data.closed), "both are closed now").toHaveLength(2);
		await h.round();
		await when(page, () => rowsOf(page, "over").length === 2);
		expect(rowsOf(page, "open")).toHaveLength(0);
		h.r.unmount(page);
	});
});
