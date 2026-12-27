/**
 *
 *	@Project: @cldmv/digby-ext-health
 *	@Filename: tests/page-new-stranger.test.vitest.mjs
 *	@Date: 2026-12-27T00:00:00-08:00 (1798358400)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-27T00:00:00-08:00 (1798358400)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/* A device that joins after "I know about this" shows on the page as new (digby#170, part B). The rows go on from one another. */

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { form, happened, press, save, sent, type, writes } from "./helpers/actions.mjs";
import { openPage, rowsOf, when } from "./helpers/page.mjs";
import { ANN, finding, MINUTE, NOW, rows } from "./helpers/parts.mjs";

const address = (last) => `10.0.10.${last}`;
const strangers = (lasts, weight = "risk") =>
	lasts.map((last) => finding("server.stranger", address(last), { weight, reason: "outside", values: { address: address(last), listeners: ["lan"], asked: 3 } }));

const ADDED = (names, verb = "was") => `Somebody knew about this before ${names} ${verb} added: “Known.”`;
const WORSE = "Somebody knew about this before it got worse: “Known.”";
const UNTIL = "2026-12-30T12:00:00.000Z";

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

const stored = () => rows(h.t).find((row) => row.data.subject === "strangers");
const only = (name) => rowsOf(page, name)[0]?.textContent ?? "";
const open = (text) => when(page, () => only("open").includes(text));
const folded = () => when(page, () => rowsOf(page, "acknowledged").length === 1 && rowsOf(page, "open").length === 0);

/** A round a minute later in which `server` reports these, and the page has what it announced. */
async function report(lasts, weight) {
	await h.report(strangers(lasts, weight), MINUTE);
	await h.calm();
}

/** How many addresses the list the page read last holds. */
async function read() {
	const answers = h.calls.mock.calls.flatMap(([command], index) => (command === "health.list" ? [h.calls.mock.results[index].value] : []));
	const lists = await Promise.all(answers);
	return lists.filter((list) => list.length > 0).at(-1)[0].values.count;
}

async function startForm() {
	press(rowsOf(page, "open")[0], "I know about this");
	await when(document.body, () => form() !== null);
	type("Known.");
}
async function saveForm() {
	const before = writes(h).length;
	save();
	await when(document.body, () => form() === null);
	await sent(h, before + 1);
}
const apply = (args) =>
	h.t.as(ANN).invoke("records.apply", { recordType: "health-finding", op: "intent", intent: "acknowledge", id: stored().id, args: { reason: "Known.", until: UNTIL, ...args } });

describe("a new device after an acknowledgement", () => {
	it("row 4: one joins while the form is open: saved for those it was opened with, open, and the new one is named", { timeout: 20_000 }, async () => {
		await report([10, 11]);
		page = await h.r.render("health.main");
		await h.calm();
		await startForm();
		expect(form().textContent).toContain("It also comes back when a new address joins. With IPv6 usually only the network counts, so a new device in a known network may go unnoticed.");
		expect(happened()).toEqual([]);
		await report([10, 11, 12]);
		expect(await read(), "the page has the third before Save").toBe(3);
		await when(document.body, () => happened().includes("joined"));
		expect(form().textContent).toContain(`${address(12)} joined since you opened this and won't be covered. To include it, close this and open it again.`);
		await saveForm();
		expect(writes(h).at(-1).args.addresses).toEqual([address(10), address(11)]);
		expect(stored().data.acknowledged.covers).toEqual([address(10), address(11)]);
		await open(ADDED(address(12)));
		expect(rowsOf(page, "acknowledged")).toHaveLength(0);
		expect(only("open")).not.toContain("got worse");
	});

	it("row 10: a second one joins: still open, both named; both leave: known again, and nothing was rewritten", { timeout: 20_000 }, async () => {
		const given = stored().data.acknowledged;
		await report([10, 11, 12, 13]);
		await open(ADDED(`${address(12)}, ${address(13)}`, "were"));
		await report([10, 11]);
		await folded();
		expect(stored().data.acknowledged).toEqual(given);
	});

	it("row 11: of 12 new ones 10 are named, and the number of the rest", { timeout: 20_000 }, async () => {
		const many = Array.from({ length: 12 }, (_, index) => index + 20);
		await report([10, 11, ...many]);
		await open(ADDED(`${many.slice(0, 10).map(address).join(", ")} and 2 more`, "were"));
		expect(only("open")).not.toContain(address(30));
		await report([10, 11]);
		await folded();
	});

	it("row 12: worse and another device: both sentences, the weight's first; acknowledging again covers what is shown", { timeout: 20_000 }, async () => {
		await report([10, 11, 12], "outage");
		await open(ADDED(address(12)));
		const text = only("open");
		expect(text).toContain(WORSE);
		expect(text.indexOf(WORSE)).toBeLessThan(text.indexOf(ADDED(address(12))));
		await startForm();
		await saveForm();
		await folded();
		expect(stored().data.acknowledged.covers).toEqual([10, 11, 12].map(address));
	});

	it("row 13: without the addresses those the list shows count, not the older ones stored; a wrong shape is refused", { timeout: 20_000 }, async () => {
		await report([10, 11, 12, 14], "outage");
		await open(ADDED(address(14)));
		expect(stored().data.values.addresses, "a new address alone isn't written").toEqual([10, 11, 12].map(address));
		await expect(apply({ addresses: address(14) })).rejects.toMatchObject({ code: "invalid-field" });
		await apply({});
		await h.calm();
		expect(stored().data.acknowledged.covers).toEqual([10, 11, 12, 14].map(address));
		await folded();
	});

	it("row 14: without the addresses one that has left isn't covered", { timeout: 20_000 }, async () => {
		await report([10, 14], "outage");
		expect(stored().data.values.addresses, "the row still has those that left").toEqual([10, 11, 12].map(address));
		await apply({});
		await h.calm();
		expect(stored().data.acknowledged.covers).toEqual([10, 14].map(address));
		await report([10, 11, 14], "outage");
		await open(ADDED(address(11)));
	});
});
