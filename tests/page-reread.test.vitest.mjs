/**
 *
 *	@Project: @cldmv/digby-ext-health
 *	@Filename: tests/page-reread.test.vitest.mjs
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

/*
 * The rows where only the page's own ask may turn them green, in a file of their own. After a failed read of a type that
 * is watched, rummage keeps a 2 s timer that reads it again, and a later success doesn't stop it: such a timer can stand
 * in for the page. So no row with a failing read of a whole list or of the checks may come before these. Row 24 refuses
 * one read itself and stands last.
 */

import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { lines, openPage, titles, when } from "./helpers/page.mjs";
import { ANN, finding, MINUTE, NOW } from "./helpers/parts.mjs";

const listener = (subject, more = {}) => finding("server.listener", subject, more);
const DOWN = (subject) => `${subject} doesn't answer.`;

let h = null;
let page = null;

beforeAll(async () => {
	vi.useFakeTimers({ toFake: ["Date", "setInterval", "clearInterval"] });
	vi.setSystemTime(new Date(NOW));
	h = await openPage();
});
afterEach(async () => {
	if (page) h.r.unmount(page);
	page = null;
	for (const command of ["health.list", "health.checks"]) h.r.stub(command, null);
	await h.clear();
});
afterAll(async () => {
	await h?.close();
	vi.useRealTimers();
});

const open = async () => (page = await h.r.render("health.main"));
const refuse = () => {
	throw new Error("refused by the test");
};
const comeBack = () => {
	h.r.suspend();
	h.r.resume();
};

describe("the page asking by itself", () => {
	it("row 21: a page that hears nothing asks again when the server said to", async () => {
		const real = await h.t.as(ANN).invoke("health.checks");
		let asked = 0;
		let second;
		const again = new Promise((resolve) => (second = resolve));
		h.r.stub("health.checks", () => {
			if (++asked === 1) return { ...real, again: 1 };
			second();
			return { ...real, again: 900_000, failing: ["write"] };
		});
		await open();
		await again;
		await when(page, () => lines(page).includes("failing.write"));
		expect(lines(page)).toEqual(["failing.write"]);
	});

	it("row 20: back after 16 minutes without a round, it says the check stopped, until a round", async () => {
		await open();
		await h.calm();
		// What the rows before announced is read now, so that coming back brings only what the page asks itself.
		await h.r.catchUp();
		await h.calm();
		vi.setSystemTime(Date.now() + 16 * MINUTE);
		comeBack();
		await h.calm();
		expect(lines(page)).toEqual(["stopped"]);
		await h.round();
		await when(page, () => !lines(page).includes("stopped"));
		await h.calm();
		expect(lines(page)).toEqual(["fine"]);
	});

	it("row 24: a list that lacks what the checks count is read once more", async () => {
		await open();
		await h.calm();
		expect(lines(page)).toEqual(["fine"]);
		let reads = 0;
		// What is read by id is lost, and so is the next list: the page has heard the checks and not the finding.
		h.r.stub("health.list", (filter) => {
			if (filter?.ids) refuse();
			return ++reads > 5 ? h.t.as(ANN).invoke("health.list") : [];
		});
		await h.report([listener("new.example.com")]);
		await when(page, () => reads > 0);
		await h.calm();
		expect(reads, "asked once for the disagreement").toBe(1);
		expect(lines(page)).toEqual(["differs"]);
		h.r.stub("health.list", null);
		comeBack();
		await h.calm();
		expect(titles(page, "open")).toEqual([DOWN("new.example.com")]);
		expect(lines(page)).toEqual(["problems"]);
	});
});
