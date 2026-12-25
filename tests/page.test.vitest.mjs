/**
 *
 *	@Project: @cldmv/digby-ext-health
 *	@Filename: tests/page.test.vitest.mjs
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

/* The page on a real host. One renderer for all rows: each mounts the page anew and leaves nothing open. */

import { readFileSync } from "node:fs";
import { loadJsonv } from "@cldmv/rummage/jsonv";
import { clearRedrawFindings, settledRedrawFindings, unboundDisplays } from "@cldmv/rummage/testing";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { lineBox, lines, lineText, LONG, openPage, rowsOf, section, STEPS, titles, when } from "./helpers/page.mjs";
import { ANN, finding, MINUTE, NOW, say } from "./helpers/parts.mjs";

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
	h.r.setOnline(true);
	h.r.resume();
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

describe("the page", () => {
	// First: nothing may have read the list yet.
	it("row 16: a refused list is an error with a way to try again, never green", async () => {
		await h.report([listener("a.example.com")]);
		h.r.stub("health.list", refuse);
		await open();
		await h.calm();
		expect(lines(page)).toEqual(["failed"]);
		expect(section(page, "open").hidden).toBe(true);
		const button = lineBox(page, "failed").querySelector("button");
		expect(button.textContent).toBe("Try again");
		h.r.stub("health.list", null);
		const heading = page.querySelector("h1");
		// Focus changes nothing in the DOM, so `when` would not see it.
		const focused = new Promise((resolve) => heading.addEventListener("focus", resolve, { once: true }));
		button.click();
		await when(page, () => titles(page, "open").length === 1 && lines(page).join() === "problems");
		await focused;
		expect(document.activeElement).toBe(heading);
		expect(heading.textContent).toBe("What needs attention");
	});

	it("row 14: an outage and a risk, the line, the order, and the weights in words", async () => {
		await open();
		await h.calm();
		await h.report([listener("risk.example.com"), listener("outage.example.com", { weight: "outage" })]);
		await when(page, () => titles(page, "open").length === 2 && lines(page).join() === "problems-outage");
		expect(titles(page, "open")).toEqual([DOWN("outage.example.com"), DOWN("risk.example.com")]);
		expect(lineText(page, "problems-outage")).toBe("2 things need attention, and one of them affects your devices now.");
		expect(rowsOf(page, "open").map((row) => row.querySelector(".hui-badge")?.textContent ?? null)).toEqual(["Affects devices now", "Needs attention"]);
		expect(section(page, "open").querySelector("h2").textContent).toBe("Open");
	});

	it("row 15: green only while all seven answer, and the one that doesn't is named", async () => {
		await open();
		await h.calm();
		expect(lines(page)).toEqual(["fine"]);
		expect(lineText(page, "fine")).toBe("Everything works.");
		say("zones", "throws");
		await h.round();
		await when(page, () => lines(page).includes("unanswered"));
		await h.calm();
		expect(lines(page)).toEqual(["unanswered"]);
		expect(titles(page, "unanswered")).toEqual(["Your domains"]);
		expect(section(page, "unanswered").hidden).toBe(false);
		expect(section(page, "unanswered").textContent).toContain("It answered with an error.");
		expect(section(page, "unanswered").querySelector("p").textContent).toBe("That doesn't mean it is broken, only that nobody knows.");
	});

	it("row 22: markup in a subject and a value is shown as text", async () => {
		const subject = "<img src=x onerror=alert(1)>";
		const note = "<img src=y onerror=alert(2)>";
		await h.report([listener(subject, { reason: "markup", values: { note } })]);
		await open();
		await h.calm();
		expect(titles(page, "open")).toEqual([`${subject} says ${note}`]);
		expect(page.querySelectorAll("img")).toHaveLength(0);
	});

	it("row 23: a round that changes a value keeps the rows, what was opened and the focus", async () => {
		const counted = (note) => listener("a.example.com", { reason: "counted", values: { note } });
		await h.report([listener("over.example.com")]);
		await h.end();
		await h.report([counted(1)]);
		await open();
		await h.calm();
		const [row] = rowsOf(page, "open");
		const over = section(page, "over");
		const summary = over.querySelector("summary");
		expect(over.hidden).toBe(false);
		over.open = true;
		summary.focus();
		clearRedrawFindings();
		const written = [];
		const observer = new MutationObserver((records) => written.push(...records));
		observer.observe(lineBox(page, "problems"), { subtree: true, childList: true, characterData: true });
		await h.report([counted(2)], 2 * MINUTE);
		await when(page, () => titles(page, "open")[0] === "a.example.com failed 2 times.");
		await h.calm();
		expect(rowsOf(page, "open")[0]).toBe(row);
		expect(over.open).toBe(true);
		expect(document.activeElement).toBe(summary);
		expect(await settledRedrawFindings()).toEqual([]);
		expect(unboundDisplays(page)).toEqual([]);
		observer.disconnect();
		expect(written.length, "the line at the top isn't written again").toBe(0);
	});

	it("row 29: a long text and long steps stand in full, in elements that wrap", async () => {
		await h.report([listener("a.example.com", { reason: "long" })]);
		await open();
		await h.calm();
		const [row] = rowsOf(page, "open");
		expect(titles(page, "open")).toEqual([LONG.replace("{subject}", "a.example.com")]);
		expect(row.querySelector(".hui-rows__details .health-text")?.textContent).toBe(STEPS);
		const css = readFileSync(new URL("../src/styles/health.css", import.meta.url), "utf8");
		expect(css).toMatch(/\.health-view \.health-text \{[^}]*white-space: normal;/);
	});

	it("row 18: gone offline after green, the page says it can't confirm, and since when", async () => {
		await open();
		await h.calm();
		expect(lines(page)).toEqual(["fine"]);
		h.r.setOnline(false);
		await h.calm();
		expect(lines(page)).toEqual(["stale"]);
		expect(lineText(page, "stale")).toMatch(/^This device can't confirm the state right now\. You see what Digby said at .*\d.*\.$/);
	});

	it("row 27: offline, a failed ask leaves what is there, with no error", async () => {
		await h.report([listener("a.example.com")]);
		await open();
		await h.calm();
		h.r.setOnline(false);
		await h.calm();
		const before = h.calls.mock.calls.filter(([command]) => command === "health.list").length;
		comeBack();
		await h.calm();
		expect(h.calls.mock.calls.filter(([command]) => command === "health.list").length, "it asked").toBeGreaterThan(before);
		expect(lines(page)).toEqual(["problems", "stale"]);
		expect(titles(page, "open")).toEqual([DOWN("a.example.com")]);
	});

	it("row 28: a refused ask says stale until one succeeds, also with the same answers", async () => {
		await h.report([listener("a.example.com")]);
		await open();
		await h.calm();
		h.r.stub("health.list", refuse);
		h.r.stub("health.checks", refuse);
		comeBack();
		await h.calm();
		expect(lines(page)).toEqual(["problems", "stale"]);
		expect(titles(page, "open")).toEqual([DOWN("a.example.com")]);
		h.r.stub("health.list", null);
		h.r.stub("health.checks", null);
		comeBack();
		await h.calm();
		expect(lines(page)).toEqual(["problems"]);
	});

	it("row 32: back online the page asks at once, so nothing stays unconfirmed", async () => {
		await open();
		await h.calm();
		h.r.setOnline(false);
		comeBack();
		await h.calm();
		expect(lines(page)).toEqual(["stale"]);
		// rummage reads again by itself now; only the page's own ask can end this.
		h.r.setOnline(true);
		await h.calm();
		expect(lines(page)).toEqual(["fine"]);
	});

	it("row 33: a finding that got worse and couldn't be read again isn't passed off as current", async () => {
		await h.report([listener("a.example.com")]);
		await open();
		await h.calm();
		expect(lines(page)).toEqual(["problems"]);
		h.r.stub("health.list", (filter) => (filter?.ids ? refuse() : h.t.as(ANN).invoke("health.list")));
		await h.report([listener("a.example.com", { weight: "outage" })]);
		await when(page, () => lines(page).includes("stale"));
		expect(lines(page)).toEqual(["problems", "stale"]);
	});

	it("row 34: a part that can't be read for long is said in words, by its name", async () => {
		say("zones", "throws");
		await h.round();
		await h.round(11 * MINUTE);
		await open();
		await h.calm();
		expect(lines(page)).toEqual(["problems", "unanswered"]);
		expect(titles(page, "open")).toEqual(["“Your domains” has given no usable answer for at least 10 minutes, so nobody knows whether it works."]);
		expect(rowsOf(page, "open")[0].textContent).toContain("Restart Digby.");
	});

	it("row 35: each consequence names what it follows from, also the second one", async () => {
		say("resolver", [finding("resolver.outside", "internet"), finding("resolver.forwarders", "a"), finding("resolver.ready", "b")]);
		await h.round();
		await open();
		await h.calm();
		const follows = rowsOf(page, "open").map((row) => row.textContent.includes("Follows from: Digby reports “resolver.outside” for internet."));
		expect(follows).toEqual([false, true, true]);
	});

	it("row 36: what is over doesn't say what to do", async () => {
		await h.report([listener("fixed.example.com")]);
		await h.end();
		await open();
		await h.calm();
		expect(titles(page, "over")).toContain(DOWN("fixed.example.com"));
		expect(section(page, "over").textContent).not.toContain("Restart the DNS server.");
		expect(section(page, "over").querySelectorAll(".hui-rows__details")).toHaveLength(0);
	});

	it("row 19: an acknowledged one is folded away, and back when its time has passed by this page's clock", async () => {
		await h.report([listener("a.example.com")]);
		const [stored] = (await h.t.as(ANN).invoke("health.list")).filter((one) => one.ended === null);
		const until = new Date(Date.now() + 60 * MINUTE).toISOString();
		await h.t.as(ANN).invoke("records.apply", { recordType: "health-finding", op: "intent", intent: "acknowledge", id: stored.id, args: { reason: "somebody is on it", until } });
		await open();
		await h.calm();
		const folded = section(page, "acknowledged");
		expect(lines(page)).toEqual(["quiet"]);
		expect([folded.hidden, folded.open, folded.querySelector("summary").textContent]).toEqual([false, false, "Already known (1)"]);
		expect(folded.textContent).toContain("somebody is on it");
		expect(section(page, "open").hidden).toBe(true);
		// The server's answer as it was: only this page's clock has moved on.
		const frozen = await h.t.as(ANN).invoke("health.list");
		h.r.stub("health.list", () => frozen);
		vi.setSystemTime(Date.now() + 120 * MINUTE);
		comeBack();
		await h.calm();
		expect(titles(page, "open")).toEqual([DOWN("a.example.com")]);
		expect(folded.hidden).toBe(true);
	});

	it("row 26: the texts are exactly the keys the page uses", async () => {
		// Imported here, so that the other rows run without them.
		const { PARTS } = await import("../src/lib/parts.mjs");
		const { LINES, unanswered } = await import("../src/lib/standing.mjs");
		const { health } = await loadJsonv(new URL("../i18n/en-us.jsonv", import.meta.url));
		const flat = (value, at = "") => Object.entries(value).flatMap(([key, one]) => (typeof one === "string" ? [`${at}${key}`] : flat(one, `${at}${key}.`)));
		const view = ["main", "acknowledge"].map((file) => readFileSync(new URL(`../src/view/health/${file}.mjs`, import.meta.url), "utf8")).join("\n");
		const states = [
			{ state: "missing" },
			{ state: "failed", why: "error" },
			{ state: "failed", why: "shape" },
			{ state: "failed", why: "slow" },
			{ state: "failed", why: "missing" },
			{ state: "read", bad: 1 }
		];
		const used = new Set([
			// Named by the manifest, and by `wording`.
			"displayName",
			"description",
			"unknown",
			...[...view.matchAll(/\bt\("([a-zA-Z.-]+)"/g)].map((found) => found[1]),
			...LINES.map((key) => `line.${key}`),
			// Built from what `may`, `acknowledgement` and `meanwhile` answer.
			...["unsaved", "administrator"].map((why) => `row.${why}`),
			...["reason", "until"].map((field) => `form.refused.${field}`),
			...["lost", "over", "worse", "taken"].map((happened) => `form.${happened}`),
			...["outage", "risk", "note"].map((weight) => `weight.${weight}`),
			...["open", "unanswered", "acknowledged", "over"].map((name) => `section.${name}`),
			...[...PARTS.map((part) => part.name), "app"].map((name) => `part.${name}`),
			...["health.source", "app.deploy", "app.degraded"].flatMap((code) => [`finding.${code}.page`, `finding.${code}.steps`]),
			"finding.health.source.page.missing",
			...unanswered(states.map((state) => ({ name: "x", since: null, why: null, bad: 0, ...state }))).map((one) => one.why.key)
		]);
		expect(flat(health).sort()).toEqual([...used].sort());
	});
});
