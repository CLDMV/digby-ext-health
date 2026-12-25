/**
 *
 *	@Project: @cldmv/digby-ext-health
 *	@Filename: tests/checks-more.test.vitest.mjs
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

/* What `checks` says beyond H2, and what is announced at once. */

import { describe, expect, it } from "vitest";
import { createKeeper } from "../src/lib/keeper.mjs";
import { PARTS } from "../src/lib/parts.mjs";
import { createReader } from "../src/lib/read.mjs";

const START = Date.parse("2026-12-24T12:00:00.000Z");
const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

const finding = (subject, weight = "risk") => ({ code: "server.listener", subject, weight, since: new Date(START - MINUTE).toISOString() });

function harness() {
	const h = { time: START, ids: 0, db: new Map(), server: [], told: 0, failAll: false, failWrite: false };
	const store = {
		async all() {
			if (h.failAll) throw new Error("no store");
			return [...h.db.values()].map((row) => structuredClone(row));
		},
		async get(key) {
			return h.db.has(key) ? structuredClone(h.db.get(key)) : null;
		},
		async write(items) {
			if (h.failWrite) throw new Error("disk full");
			for (const item of items) h.db.set(item.id, { ...h.db.get(item.id), ...structuredClone(item.fields), id: item.id, rowVersion: 1 });
		}
	};
	const call = (owner) => (owner === PARTS[0].owner ? structuredClone(h.server) : []);
	h.keeper = createKeeper({
		reader: createReader({ parts: PARTS, call, after: () => ({ done: new Promise(() => {}), cancel() {} }), installed: () => undefined }),
		reports: async () => ({ raised: [], degraded: null, failed: null }),
		store,
		announce: { checks: () => h.told++, findings: () => {} },
		saved: (fn) => fn(),
		id: () => `id-${++h.ids}`,
		now: () => h.time,
		log: () => {}
	});
	h.round = async () => {
		h.time += 10_000;
		await h.keeper.round();
	};
	h.at = (time) => {
		h.time = time;
		const { stopped, again } = h.keeper.checks();
		return [stopped, again];
	};
	return h;
}

describe("checks", () => {
	it("row 12: stopped after 15 minutes without a finished round, and when to ask again", async () => {
		const h = harness();
		await h.round();
		const done = h.time;
		expect(h.at(done)).toEqual([false, 15 * MINUTE]);
		expect(h.at(done + 5 * MINUTE)).toEqual([false, 10 * MINUTE]);
		expect(h.at(done + 15 * MINUTE - 1)).toEqual([false, 1000]);
		expect(h.at(done + 15 * MINUTE)).toEqual([true, 5 * MINUTE]);
		expect(h.at(done - DAY), "the clock put back").toEqual([false, 15 * MINUTE]);
	});

	it("row 12: without a first round it counts from the start", async () => {
		const h = harness();
		h.failAll = true;
		await h.round();
		expect(h.at(START + 15 * MINUTE - 1)).toEqual([false, 30_000]);
		expect(h.at(START + 15 * MINUTE)).toEqual([true, 30_000]);
		expect(h.keeper.checks().open).toBeNull();
	});

	it("row 12: open counts what is risk or worse", async () => {
		const h = harness();
		h.server = [finding("a.example.com"), finding("b.example.com", "outage"), finding("c.example.com", "note")];
		await h.round();
		for (const row of h.db.values()) row.acknowledged = { reason: "known", until: new Date(START + DAY).toISOString(), by: null, weight: "outage" };
		await h.round();
		expect(h.keeper.checks().open).toBe(2);
	});

	it("row 13: a failure and a new finding are told in their round, and nothing twice", async () => {
		const h = harness();
		h.server = [finding("a.example.com")];
		await h.round();
		await h.round();
		let told = h.told;
		h.failWrite = true;
		h.server = [finding("a.example.com", "outage")];
		await h.round();
		expect(h.keeper.checks().failing).toEqual(["write"]);
		expect(h.told, "writing started to fail").toBe(told + 1);
		told = h.told;
		await h.round();
		expect(h.told, "still failing").toBe(told);
		h.server = [finding("a.example.com", "outage"), finding("b.example.com")];
		await h.round();
		expect(h.told, "one more is open").toBe(told + 1);
	});
});
