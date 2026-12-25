/**
 *
 *	@Project: @cldmv/digby-ext-health
 *	@Filename: tests/page-actions.test.vitest.mjs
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

/* What a person does on the page: acknowledging, taking it back, and what the form says meanwhile. One renderer for all
   rows; each uses subjects of its own. */

import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { answer, buttonsOf, DOWN, field, form, happened, hint, press, rowFor, save, sent, type, writes } from "./helpers/actions.mjs";
import { ACKNOWLEDGE, grant, VIEW, writeGrants } from "./helpers/grants.mjs";
import { lines, openPage, section, titles, when } from "./helpers/page.mjs";
import { ANN, finding, NOW, person, rows } from "./helpers/parts.mjs";

const listener = (subject, more = {}) => finding("server.listener", subject, more);
const EVE = person("eve");

let h = null;
let page = null;

beforeAll(async () => {
	vi.useFakeTimers({ toFake: ["Date", "setInterval", "clearInterval"] });
	vi.setSystemTime(new Date(NOW));
	grant({ p_eve: [VIEW, ACKNOWLEDGE] });
	h = await openPage({ who: EVE, roles: writeGrants });
});
afterEach(async () => {
	if (page) h.r.unmount(page);
	page = null;
	h.r.setOnline(true);
	h.r.resume();
	grant({ p_eve: [VIEW, ACKNOWLEDGE] });
	await h.calm();
	await h.clear();
	h.calls.mockClear();
});
afterAll(async () => {
	await h?.close();
	vi.useRealTimers();
});

/** The page with these findings, its first reads done. */
async function open(findings) {
	await h.report(findings);
	page = await h.r.render("health.main");
	await h.calm();
	return page;
}
const shown = (name, subject) => rowFor(page, name, DOWN(subject));
const stored = (subject) => rows(h.t).find((row) => row.data.subject === subject);
/** The end of the day `count` days from now, where this device is. */
const endIn = (count) => {
	const now = new Date();
	return new Date(new Date(now.getFullYear(), now.getMonth(), now.getDate() + count + 1).getTime() - 1);
};

async function openForm(subject) {
	press(shown("open", subject), "I know about this");
	await when(document.body, () => form() !== null);
}
const closed = () => when(document.body, () => form() === null);

describe("what a person does on the page", () => {
	it("row 4: acknowledging folds the finding with reason and day, and taking it back opens it again", async () => {
		await open([listener("a.example.com")]);
		expect(buttonsOf(shown("open", "a.example.com"))).toEqual(["I know about this"]);
		await openForm("a.example.com");
		type("A new server is ordered.");
		save();
		await closed();
		await sent(h);
		const until = endIn(7);
		expect(stored("a.example.com").data.acknowledged).toEqual({ reason: "A new server is ordered.", until: until.toISOString(), by: "p_eve", weight: "risk" });
		await when(page, () => shown("acknowledged", "a.example.com") !== undefined && shown("open", "a.example.com") === undefined);
		const row = shown("acknowledged", "a.example.com");
		const at = new Intl.DateTimeFormat("en-us", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }).format(until);
		expect(row.textContent).toContain(`“A new server is ordered.”, until ${at}`);
		expect(buttonsOf(row)).toEqual(["Count it as open again"]);

		press(row, "Count it as open again");
		await sent(h, 2);
		expect(stored("a.example.com").data.acknowledged, "taken back").toBeNull();
		await when(page, () => shown("open", "a.example.com") !== undefined);
		expect(section(page, "acknowledged").hidden).toBe(true);
	});

	it("row 5: without a reason the field says so and nothing is sent", async () => {
		await open([listener("b.example.com")]);
		await openForm("b.example.com");
		expect(hint()).toBe("For example: “New certificate is ordered.”");
		type("   ");
		save();
		expect(hint()).toBe("Write a short reason.");
		expect(field().getAttribute("aria-invalid")).toBe("true");
		await h.calm();
		expect(writes(h)).toEqual([]);
		type("Known.");
		expect(hint()).toBe("For example: “New certificate is ordered.”");
		save();
		await closed();
		await sent(h);
		expect(stored("b.example.com").data.acknowledged).toMatchObject({ reason: "Known." });
	});

	it("row 6: a finding that isn't stored yet has no button and says why", async () => {
		h.t.storage.raw.exec("create trigger no_write before insert on store__records when new.record_type = 'health-finding' begin select raise(abort, 'no'); end");
		try {
			await open([listener("c.example.com")]);
			const row = shown("open", "c.example.com");
			expect(buttonsOf(row)).toEqual([]);
			expect(row.textContent).toContain("Digby hasn't saved this yet. The button comes once it has.");
		} finally {
			h.t.storage.raw.exec("drop trigger no_write");
		}
		await h.round();
		await when(page, () => shown("open", "c.example.com")?.textContent.includes("I know about this") === true);
		expect(shown("open", "c.example.com").textContent).not.toContain("hasn't saved");
	});

	it("row 8: a finding that ends while the form is open is said, can't be saved, and the text stays", async () => {
		await open([listener("d.example.com")]);
		await openForm("d.example.com");
		type("Being looked at.");
		expect(happened()).toEqual([]);
		await h.end();
		await when(document.body, () => form() === null || happened().length > 0);
		expect(form(), "the form is still there").not.toBeNull();
		expect(happened()).toEqual(["over"]);
		expect(form().textContent).toContain("This is over by now.");
		save();
		await h.calm();
		expect(writes(h)).toEqual([]);
		expect(field().value).toBe("Being looked at.");
		h.r.unmount(page);
		page = null;
		expect(form(), "leaving the page takes the form with it").toBeNull();
	});

	it("row 16: a problem that is gone says so in place of what to do, and still counts as open", { timeout: 10_000 }, async () => {
		await open([listener("l.example.com")]);
		expect(shown("open", "l.example.com").textContent).toContain("Restart the DNS server.");
		await h.report([]);
		const at = new Intl.DateTimeFormat("en-us", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }).format(new Date());
		// What only changes in memory is announced once a minute.
		await h.round(61_000);
		await when(page, () => shown("open", "l.example.com")?.textContent.includes("hasn't seen") === true);
		const row = shown("open", "l.example.com");
		expect(row.textContent).toContain(`Digby hasn't seen this since ${at}. It stays here for a while in case it comes back.`);
		expect(row.textContent).not.toContain("Restart the DNS server.");
		expect(lines(page)).toEqual(["problems"]);
		expect(buttonsOf(row)).toEqual(["I know about this"]);
		await h.report([listener("l.example.com")], 61_000);
		await when(page, () => shown("open", "l.example.com")?.textContent.includes("Restart the DNS server.") === true);
		expect(shown("open", "l.example.com").textContent).not.toContain("hasn't seen");
	});

	it("row 9: offline the finding stays where it is, and a change the server refuses is said at it", { timeout: 10_000 }, async () => {
		await open([listener("e.example.com"), listener("f.example.com")]);
		h.r.setOnline(false);
		await openForm("e.example.com");
		type("Known.");
		save();
		await closed();
		await h.calm();
		expect(shown("open", "e.example.com"), "still open until the server has answered").toBeDefined();
		expect(shown("acknowledged", "e.example.com")).toBeUndefined();
		h.r.setOnline(true);
		await when(page, () => shown("acknowledged", "e.example.com") !== undefined);
		await h.calm();

		h.calls.mockClear();
		await openForm("f.example.com");
		type("Known.");
		grant({ p_eve: [VIEW] });
		save();
		await closed();
		await sent(h);
		expect(stored("f.example.com").data.acknowledged ?? null).toBeNull();
		await when(page, () => shown("open", "f.example.com")?.textContent.includes("Not saved: ") === true);
	});

	it("row 17: a refusal that arrives after the person has left the page is said when they come back", { timeout: 10_000 }, async () => {
		await open([listener("m.example.com")]);
		h.r.setOnline(false);
		await openForm("m.example.com");
		type("Known.");
		save();
		await closed();
		await h.calm();
		h.r.unmount(page);
		page = null;
		grant({ p_eve: [VIEW] });
		h.r.setOnline(true);
		await sent(h);

		page = await h.r.render("health.main");
		await h.calm();
		await when(page, () => shown("open", "m.example.com")?.textContent.includes("Not saved: ") === true);
	});

	it("row 10: the form saves its own finding after the list has changed its order", async () => {
		await open([listener("g.example.com"), listener("h.example.com")]);
		await openForm("h.example.com");
		type("This one.");
		await h.report([listener("g.example.com"), listener("h.example.com"), listener("i.example.com", { weight: "outage" })]);
		// Coming back to the foreground reads the whole list again, in the server's order.
		h.r.suspend();
		h.r.resume();
		await h.calm();
		expect(titles(page, "open")[0]).toBe(DOWN("i.example.com"));
		save();
		await closed();
		await sent(h);
		expect(stored("h.example.com").data.acknowledged).toMatchObject({ reason: "This one." });
		for (const other of ["g.example.com", "i.example.com"]) expect(stored(other).data.acknowledged ?? null, other).toBeNull();
	});

	it("row 13: one that got worse is asked about before it is saved, and one acknowledged meanwhile is said", { timeout: 10_000 }, async () => {
		await open([listener("j.example.com"), listener("k.example.com")]);
		await openForm("j.example.com");
		type("Known.");
		await h.report([listener("j.example.com", { weight: "outage" }), listener("k.example.com")]);
		await when(document.body, () => happened().includes("worse"));
		expect(form().textContent).toContain("It says now: “Affects devices now”.");
		save();
		await h.calm();
		expect(form(), "Save asks first").not.toBeNull();
		expect(writes(h)).toEqual([]);
		await when(document.body, () => answer("Cancel") !== undefined);
		answer("Cancel").click();
		await when(document.body, () => answer("Cancel") === undefined);
		await h.calm();
		expect(writes(h), "not saved after a no").toEqual([]);
		expect(field().value).toBe("Known.");
		save();
		await when(document.body, () => answer("Yes, I know") !== undefined);
		answer("Yes, I know").click();
		await closed();
		await sent(h);
		expect(stored("j.example.com").data.acknowledged).toMatchObject({ weight: "outage" });

		await openForm("k.example.com");
		type("Mine.");
		const until = endIn(2).toISOString();
		await h.t.as(ANN).invoke("records.apply", { recordType: "health-finding", op: "intent", intent: "acknowledge", id: stored("k.example.com").id, args: { reason: "Ann knows.", until } });
		await when(document.body, () => happened().includes("taken"));
		expect(form().textContent).toContain("“Ann knows.”");
		expect(field().value).toBe("Mine.");
	});

	it("row 21: what got worse before the server heard of it stays open, and its row says that somebody knew", { timeout: 10_000 }, async () => {
		await open([listener("n.example.com")]);
		h.r.setOnline(false);
		await openForm("n.example.com");
		type("Known.");
		save();
		await closed();
		await h.report([listener("n.example.com", { weight: "outage" })]);
		h.r.setOnline(true);
		await sent(h);
		expect(stored("n.example.com").data, "what the person saw").toMatchObject({ held: { weight: "outage" }, acknowledged: { reason: "Known.", weight: "risk" } });
		await when(page, () => shown("open", "n.example.com")?.textContent.includes("Somebody knew about this before it got worse: “Known.”") === true);
		expect(shown("acknowledged", "n.example.com")).toBeUndefined();
		expect(buttonsOf(shown("open", "n.example.com"))).toEqual(["I know about this"]);
	});

	it("row 22: who may no longer see it is not told that it is over, and nothing is saved", { timeout: 10_000 }, async () => {
		await open([listener("o.example.com")]);
		await openForm("o.example.com");
		type("Known.");
		grant({});
		// Coming back to the foreground asks the server.
		h.r.suspend();
		h.r.resume();
		await when(document.body, () => happened().length > 0);
		await h.calm();
		expect(happened()).toEqual(["lost"]);
		save();
		await h.calm();
		expect(writes(h)).toEqual([]);
		expect(form().querySelector(".hui-sheet__error").textContent).toContain("Nothing can be saved here.");
		expect(field().value).toBe("Known.");
	});
});
