/**
 *
 *	@Project: @cldmv/digby-ext-health
 *	@Filename: tests/known-restart.test.vitest.mjs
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

/* "I know about this" after a restart, before health has looked for the first time (digby#170, part B). */

import { scratchDir } from "@cldmv/rummage/testing";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ANN, compose, finding, JOB, NOW, rows, say, silence, writeParts } from "./helpers/parts.mjs";

const address = (last) => `10.0.10.${last}`;
const strangers = (lasts) => lasts.map((last) => finding("server.stranger", address(last), { reason: "outside", values: { address: address(last) } }));

let t = null;

beforeEach(() => {
	// Without real intervals the job runs only when the test runs it.
	vi.useFakeTimers({ toFake: ["Date", "setInterval", "clearInterval"] });
	vi.setSystemTime(new Date(NOW));
	silence();
});
afterEach(async () => {
	await t?.close();
	t = null;
	silence();
	vi.useRealTimers();
});

const round = async () => {
	vi.setSystemTime(Date.now() + 10_000);
	await t.scheduler.run(JOB);
};
const list = () => t.as(ANN).invoke("health.list");

it("row 15: before the first round after a restart the stored addresses are covered, as the list shows them", { timeout: 20_000 }, async () => {
	const { roots } = writeParts({ server: "leaf" });
	const data = scratchDir("health-data-");
	say("server", strangers([10, 11]));
	t = await compose({ roots, data });
	await round();
	await t.close();

	// A third has joined meanwhile. Nobody has read it yet, which shows that no round has run.
	say("server", strangers([10, 11, 12]));
	t = await compose({ roots, data });
	const [before] = await list();
	expect(before.values.addresses).toEqual([10, 11].map(address));

	const args = { reason: "Known.", until: "2026-12-30T12:00:00.000Z" };
	await t.as(ANN).invoke("records.apply", { recordType: "health-finding", op: "intent", intent: "acknowledge", id: before.id, args });
	expect(rows(t).find((row) => row.id === before.id).data.acknowledged.covers).toEqual([10, 11].map(address));
	expect((await list())[0].counts).toBe(true);

	await round();
	const [after] = await list();
	expect([after.id, after.values.addresses, after.counts]).toEqual([before.id, [10, 11, 12].map(address), false]);
});
