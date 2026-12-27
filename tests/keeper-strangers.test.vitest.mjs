/**
 *
 *	@Project: @cldmv/digby-ext-health
 *	@Filename: tests/keeper-strangers.test.vitest.mjs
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

/* Many strangers over many rounds (digby#170, rows 2 to 6 and 12; digby#138, row 13). The keeper, the reader and `track` are the real ones. */

import { describe, expect, it } from "vitest";
import { createKeeper } from "../src/lib/keeper.mjs";
import { PARTS } from "../src/lib/parts.mjs";
import { createReader } from "../src/lib/read.mjs";
import { createReports } from "../src/lib/reports.mjs";

const START = Date.parse("2026-12-24T12:00:00.000Z");
const MINUTE = 60_000;

const stranger = (address, more = {}) => ({
	code: "server.stranger",
	subject: address,
	weight: "outage",
	since: new Date(START - MINUTE).toISOString(),
	reason: "outside",
	values: { address, listeners: ["lan"], asked: 7 },
	link: "server",
	...more
});
const at = (...last) => last.map((number) => stranger(`10.0.10.${number}`));

/** A store and a clock of the test's, and a `server` that answers what the test says. */
function harness() {
	const h = { time: START, ids: 0, db: new Map(), says: [], writes: 0, told: [] };
	const keeper = createKeeper({
		reader: createReader({
			parts: PARTS,
			call: (owner) => (owner === "@cldmv/digby-ext-server" ? structuredClone(h.says) : []),
			after: () => ({ done: new Promise(() => {}), cancel() {} }),
			installed: () => undefined
		}),
		reports: createReports({ raised: () => [], degraded: () => null }),
		store: {
			all: async () => [...h.db.values()].map((row) => structuredClone(row)),
			get: async (key) => (h.db.has(key) ? structuredClone(h.db.get(key)) : null),
			write: async (items) => {
				h.writes++;
				for (const item of items) h.db.set(item.id, { ...h.db.get(item.id), ...structuredClone(item.fields), id: item.id });
			}
		},
		announce: { checks: () => {}, findings: (ids) => h.told.push(ids) },
		saved: (fn) => fn(),
		id: () => `id-${++h.ids}`,
		now: () => h.time,
		log: () => {}
	});
	/** A round in which `server` says this, `after` milliseconds after the one before. */
	h.round = async (says, after = 10_000) => {
		h.time += after;
		h.says = says;
		await keeper.round();
	};
	h.open = () => keeper.now().open;
	h.ended = () => keeper.now().ended;
	return h;
}

describe("the keeper with strangers", () => {
	it("row 2: one, joined by a second, then the first leaves: the same finding, written once", async () => {
		const h = harness();
		const seen = [];
		for (const says of [at(9), at(9, 1), at(1)]) {
			await h.round(says);
			seen.push(h.open().map((one) => [one.id, one.subject, one.reason, one.values.count]));
		}
		expect(seen).toEqual([[["id-1", "strangers", "outside", 1]], [["id-1", "strangers", "several", 2]], [["id-1", "strangers", "outside", 1]]]);
		expect(h.writes).toBe(1);
	});

	it("row 3: three, two, one, then none: open until the last has been gone for 10 minutes, then one end", async () => {
		const h = harness();
		for (const says of [at(1, 2, 3), at(1, 2), at(2), []]) await h.round(says);
		await h.round([], 9 * MINUTE);
		expect(h.open().map((one) => one.id)).toEqual(["id-1"]);
		await h.round([], 2 * MINUTE);
		expect([h.open(), h.ended().map((one) => one.id)]).toEqual([[], ["id-1"]]);
		expect([...h.db.keys()]).toEqual(["id-1"]);
	});

	it("row 4: 64 addresses, then 64 others: the same finding, nothing over", async () => {
		const h = harness();
		const sixtyFour = (net) => Array.from({ length: 64 }, (_, index) => stranger(`10.0.${net}.${index + 1}`));
		await h.round(sixtyFour(10));
		await h.round(sixtyFour(11));
		await h.round(sixtyFour(11), 11 * MINUTE);
		expect([h.open().map((one) => [one.id, one.values.count]), h.ended()]).toEqual([[["id-1", 64]], []]);
	});

	it("row 5: the only stranger's entry is unusable for 11 minutes, then fine: never over", async () => {
		const h = harness();
		await h.round(at(1));
		const unusable = [stranger("10.0.10.1", { weight: "nonsense" })];
		await h.round(unusable);
		await h.round(unusable, 11 * MINUTE);
		await h.round(at(1));
		expect([h.open().map((one) => one.id), h.ended()]).toEqual([["id-1"], []]);
	});

	it("row 6: the same three in another order and asking more announce nothing", async () => {
		const h = harness();
		await h.round(at(1, 2, 3));
		for (let index = 1; index <= 5; index++) {
			const says = at(1, 2, 3).map((one) => ({ ...one, values: { ...one.values, asked: 7 + index } }));
			await h.round(index % 2 ? says.reverse() : says, MINUTE);
		}
		expect([h.told, h.writes]).toEqual([[], 1]);
	});

	it("row 12: a third joins two: the open pages are told, and nothing is written", async () => {
		const h = harness();
		await h.round(at(1, 2));
		await h.round(at(1, 2, 3));
		expect([h.told, h.writes, h.open().map((one) => one.values.count)]).toEqual([[["id-1"]], 1, [3]]);
	});

	it("row 13: gone, then back with an unusable entry: the open pages are told once of each, and nothing is written", async () => {
		const h = harness();
		const unusable = [stranger("10.0.10.1", { weight: "nonsense" })];
		await h.round(at(1));
		await h.round([]);
		await h.round(unusable);
		await h.round(unusable, MINUTE);
		await h.round(unusable, MINUTE);
		expect([h.told, h.writes]).toEqual([[["id-1"], ["id-1"]], 1]);
	});
});
