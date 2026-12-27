/**
 *
 *	@Project: @cldmv/digby-ext-health
 *	@Filename: tests/page-known.test.vitest.mjs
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

/* The form says whether the acknowledgement also counts after a pause (digby#169, row 11). */

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { DOWN, form, press } from "./helpers/actions.mjs";
import { openPage, rowsOf, when } from "./helpers/page.mjs";
import { finding, NOW } from "./helpers/parts.mjs";

let h = null;

beforeAll(async () => {
	vi.useFakeTimers({ toFake: ["Date", "setInterval", "clearInterval"] });
	vi.setSystemTime(new Date(NOW));
	h = await openPage();
});
afterAll(async () => {
	await h?.close();
	vi.useRealTimers();
});

/** The form's introduction for the open finding that `wanted` picks. */
async function introduction(wanted) {
	const page = await h.r.render("health.main");
	await h.calm();
	const rows = rowsOf(page, "open");
	expect(rows).toHaveLength(2);
	press(rows.find(wanted), "I know about this");
	await when(document.body, () => form() !== null);
	const text = [...form().querySelectorAll("p")].map((node) => node.textContent).find((one) => one.startsWith("It stays in the list"));
	h.r.unmount(page);
	await when(document.body, () => form() === null);
	return text;
}
const isListener = (row) => row.querySelector(".hui-rows__title").textContent === DOWN("a.example.com");

describe("the form's introduction", () => {
	it("row 11: strangers stay known after a pause, a listener doesn't", { timeout: 20_000 }, async () => {
		const address = "10.0.10.10";
		await h.report([
			finding("server.stranger", address, { reason: "outside", values: { address, listeners: ["lan"], asked: 3 } }),
			finding("server.listener", "a.example.com")
		]);
		expect(await introduction((row) => !isListener(row))).toBe(
			"It stays in the list, but no longer counts as open until the day you choose, also if it goes away for a while. If it gets worse, it comes back at once. It also comes back when a new address joins. With IPv6 usually only the network counts, so a new device in a known network may go unnoticed."
		);
		expect(await introduction(isListener)).toBe(
			"It stays in the list, but no longer counts as open until the day you choose. If it gets worse, or goes away and comes back, it counts as open again."
		);
	});
});
