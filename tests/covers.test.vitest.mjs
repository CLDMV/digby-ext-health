/**
 *
 *	@Project: @cldmv/digby-ext-health
 *	@Filename: tests/covers.test.vitest.mjs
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

/* An acknowledgement of many addresses covers those the person was shown, and a new one isn't among them (digby#170, part B). */

import { describe, expect, it } from "vitest";
import * as ack from "../src/lib/acknowledged.mjs";
import { grouped } from "../src/lib/grouped.mjs";
import { listed } from "../src/lib/listed.mjs";
import { meanwhile } from "../src/lib/meanwhile.mjs";
import { quiet } from "../src/lib/quiet.mjs";
import { toFields } from "../src/lib/stored.mjs";

const NOW = Date.parse("2026-12-24T12:00:00.000Z");
const UNTIL = "2026-12-30T12:00:00.000Z";
const [A, B, C, D] = ["10.0.10.1", "10.0.10.2", "10.0.10.3", "10.0.10.4"];

/** The acknowledgement a person makes who was shown `shown`, of a finding stored with `addresses`. */
const take = (shown, addresses = shown) =>
	ack.acknowledgement({ reason: "known", until: UNTIL, addresses: shown }, { now: NOW, weight: "risk", by: null, addresses });
const group = (addresses, given, weight = "risk") => ({ weight, values: { addresses }, acknowledged: given });
const counted = (addresses, given) => ack.counts(group(addresses, given), NOW);
const added = (addresses, given, weight) => ack.newcomers?.(group(addresses, given, weight), NOW);

describe("what an acknowledgement of many addresses covers", () => {
	it("row 1: one that joins isn't covered, nor the one after it, and those are named", () => {
		const given = take([A, B]);
		expect([counted([A, B], given), added([A, B], given)]).toEqual([true, []]);
		expect([counted([A, B, C], given), added([A, B, C], given)]).toEqual([false, [C]]);
		expect([counted([A, B, C, D], given), added([A, B, C, D], given)]).toEqual([false, [C, D]]);
	});

	it("row 2: of an IPv6 address the first 64 bits count, of an IPv4 address all of it", () => {
		const given = take(["2001:db8:0:1:0:0:0:5", A]);
		expect(given.covers).toEqual([A, "2001:db8:0:1::/64"]);
		expect(counted(["2001:db8:0:1:aaaa:bbbb:cccc:dddd", A], given), "another address in the same network").toBe(true);
		expect(counted(["2001:db8:0:2:0:0:0:5"], given), "another network").toBe(false);
		expect(counted([B], given), "the IPv4 address beside it").toBe(false);
		const opened = { weight: "risk", ended: null, acknowledged: null, values: { addresses: ["2001:db8:0:1:0:0:0:5"] } };
		const now = (address) => meanwhile(opened, { ...opened, values: { addresses: [address] } }, NOW);
		expect(now("2001:db8:0:1:0:0:0:6"), "the form, another address in the network").toEqual([]);
		expect(now("2001:db8:0:2:0:0:0:5"), "the form, another network").toEqual(["joined"]);
	});

	it("row 3: one that leaves and comes back is still covered", () => {
		const given = take([A, B]);
		expect(counted([B], given)).toBe(true);
		expect(counted([A, B], given)).toBe(true);
		expect(given.covers).toEqual([A, B]);
	});

	it("row 4: a link-local address is covered whole: a second one is new", () => {
		const [first, second] = ["fe80:0:0:0:0:0:0:1", "febf:0:0:0:0:0:0:2"];
		const beside = "fe80:0:0:0:0:0:0:2";
		const given = take([first]);
		expect([counted([first], given), added([first], given)]).toEqual([true, []]);
		expect([counted([first, beside], given), added([first, beside], given)]).toEqual([false, [beside]]);
		expect(added([first, second], given)).toEqual([second]);
		expect(given.covers).toEqual([first]);
	});

	it("row 5: one that joins and leaves for good: it counts again, and nothing was changed", () => {
		const given = take([A, B]);
		const made = structuredClone(given);
		expect(counted([A, B, C], given)).toBe(false);
		expect(counted([A, B], given)).toBe(true);
		expect(given).toEqual(made);
	});

	it("row 6: one without covers doesn't count for many addresses, and counts as before for anything else", () => {
		const old = { reason: "known", until: UNTIL, by: null, weight: "risk" };
		expect([counted([A], old), added([A], old)]).toEqual([false, [A]]);
		for (const values of [null, { n: 1 }]) expect(ack.counts({ weight: "risk", values, acknowledged: old }, NOW)).toBe(true);
		expect(take([A], null), "a finding without addresses takes none").not.toHaveProperty("covers");
		expect(take([A], [A]).covers).toEqual([A]);
	});

	it("row 7: what was shown is covered, without it what is stored; a wrong shape is refused by name", () => {
		expect(take([A], [A, B]).covers).toEqual([A]);
		expect(take(undefined, [B, A]).covers).toEqual([A, B]);
		const many = (count, length = 8) => Array.from({ length: count }, (_, index) => String(index).padStart(length, "0"));
		for (const wrong of [A, null, [7], [null], many(501), [...many(1), "x".repeat(201)]]) expect(take(wrong, [A])).toEqual({ refused: "addresses" });
		expect(take(many(500, 200), [A]).covers).toHaveLength(500);
		expect(ack.acknowledgement({ addresses: 7, until: null }, { now: NOW, weight: "risk", by: null, addresses: [A] })).toBeNull();
	});

	it("row 8: worse and another address are told apart, and nothing is said once it has run out", () => {
		const given = take([A]);
		const both = (addresses, weight, now = NOW) => {
			const finding = group(addresses, given, weight);
			return [ack.outgrown(finding, now), ack.newcomers?.(finding, now)];
		};
		expect(both([A, B], "outage")).toEqual([true, [B]]);
		expect(both([A, B], "risk")).toEqual([false, [B]]);
		expect(both([A], "outage")).toEqual([true, []]);
		expect(both([A, B], "outage", Date.parse(UNTIL))).toEqual([false, []]);
	});

	it("row 9: with another address it is open for `grouped` and `quiet`, `meanwhile` says nothing of it, and `listed` doesn't count it", () => {
		const given = take([A]);
		const found = { id: "a", code: "server.stranger", subject: "strangers", since: UNTIL, ended: null, cause: null, ...group([A, B], given) };
		expect(quiet(found, new Map([["a", found]]), NOW)).toBe(false);
		const sections = grouped([found], NOW);
		expect([sections.open.length, sections.open[0]?.acknowledgement ?? null, sections.acknowledged.length, sections.ends]).toEqual([1, null, 0, Infinity]);
		expect(meanwhile({ ...found, acknowledged: null }, found, NOW)).toEqual([]);
		expect(meanwhile({ ...found, acknowledged: null }, { ...found, values: { addresses: [A] } }, NOW)).toEqual(["taken"]);
		const occurrence = {
			id: "a",
			part: "server",
			code: "server.stranger",
			subject: "strangers",
			seen: { weight: "risk", since: UNTIL },
			held: { weight: "risk", since: UNTIL },
			since: "2026-12-24T11:00:00.000Z",
			ended: null,
			falls: [],
			reason: null,
			values: { addresses: [A, B] },
			link: null,
			unchecked: null
		};
		const rows = [{ ...toFields(occurrence), id: "a", rowVersion: 1, acknowledged: given }];
		expect(listed(null, { rows, memory: null, now: NOW }).findings.map((finding) => finding.counts)).toEqual([false]);
	});
});
