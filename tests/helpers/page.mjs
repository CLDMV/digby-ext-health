/**
 *
 *	@Project: @cldmv/digby-ext-health
 *	@Filename: tests/helpers/page.mjs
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
 * The page suites' setup: a DOM, the host with the stand-in parts, one renderer (rummage allows one per process), and
 * what the rows read off the page. Nothing here waits for a time.
 */

import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { composeTestRenderer, installTestDom } from "@cldmv/rummage/testing";
import { vi } from "vitest";
import { ANN, compose, DAY, JOB, MINUTE, say, silence, writeParts, writeRoles } from "./parts.mjs";

export const LONG = `The server for {subject} ${"doesn't answer on any of its addresses, ".repeat(8)}so nothing is looked up.`;
export const STEPS = `Restart the DNS server. ${"Then look at its log and check the addresses it listens on. ".repeat(6)}`;

/** The texts of the stand-in `server`, under its prefix. */
const TEXTS = {
	server: {
		finding: {
			listener: {
				page: "{subject} doesn't answer.",
				steps: "Restart the DNS server.",
				"page.long": LONG,
				"steps.long": STEPS,
				"page.markup": "{subject} says {note}",
				"page.counted": "{subject} failed {note} times."
			}
		}
	}
};

const PARTS = ["server", "resolver", "zones", "views", "transfer", "networks", "machines"];

/**
 * The host, the renderer as `who`, and the calls the page makes. `offline` takes the page off the network first. `roles`
 * writes the grant provider for somebody who isn't Ann; `data` is a database prepared before.
 */
export async function openPage({ who = ANN, stub = null, roles = writeRoles, data } = {}) {
	const dom = await installTestDom({ url: "http://digby.test/" });
	silence();
	const { dir, roots } = writeParts(Object.fromEntries(PARTS.map((part) => [part, "leaf"])));
	const server = roots[PARTS.indexOf("server")];
	mkdirSync(path.join(server, "i18n"), { recursive: true });
	writeFileSync(path.join(server, "i18n", "en-us.jsonv"), JSON.stringify(TEXTS));
	const t = await compose({ roots, data, roles: who === ANN ? undefined : roles(dir) });
	await t.scheduler.run(JOB);
	const r = await composeTestRenderer(t, { identity: who, session: "x", stub });
	const calls = vi.spyOn(window.host.ext, "invoke");

	/** One round of the job, `ms` later, and what it announces delivered. */
	const round = async (ms = 10_000) => {
		vi.setSystemTime(Date.now() + ms);
		await t.scheduler.run(JOB);
		await t.actions.idle();
	};

	return {
		t,
		r,
		calls,
		round,
		/** A round in which `server` reports these. */
		async report(findings, ms) {
			say("server", findings);
			await round(ms);
		},
		/** Every part says that all is well, until what was open is over. Not enough for what came back twice within a day. */
		async end() {
			silence();
			await round();
			await round(11 * MINUTE);
		},
		/**
		 * After each row, so that the next one starts with nothing open. What ended twice within a day counts as over only
		 * after six quiet hours, and that is forgotten a day after the last end. Under "Over" the rows' findings stay.
		 */
		async clear() {
			silence();
			await round();
			await round(6 * 60 * MINUTE + MINUTE);
			await round(DAY + MINUTE);
			const left = (await t.as(ANN).invoke("health.list")).filter((one) => one.ended === null);
			if (left.length > 0) throw new Error(`still open after the row: ${left.map((one) => `${one.code} ${one.subject}`).join(", ")}`);
		},
		/** Settles once no call of the page is under way and none followed. */
		async calm() {
			for (;;) {
				await t.actions.idle();
				const seen = calls.mock.results.length;
				await Promise.allSettled(calls.mock.results.map((result) => result.value));
				for (let index = 0; index < 20; index++) await new Promise((resolve) => setImmediate(resolve));
				if (calls.mock.results.length === seen) return;
			}
		},
		async close() {
			await r.dispose();
			await t.close();
			await dom.uninstall();
		}
	};
}

/** Settles once `test()` is true: looked at now, and on every change to the page. */
export function when(page, test) {
	if (test()) return Promise.resolve();
	return new Promise((resolve) => {
		const observer = new MutationObserver(() => {
			if (!test()) return;
			observer.disconnect();
			resolve();
		});
		observer.observe(page, { subtree: true, childList: true, attributes: true, characterData: true });
	});
}

export const lines = (page) => [...page.querySelectorAll("[data-line]")].filter((box) => !box.hidden).map((box) => box.dataset.line);
export const lineBox = (page, key) => page.querySelector(`[data-line="${key}"]`);
export const lineText = (page, key) => lineBox(page, key).querySelector(".hui-notice__text").textContent;
export const section = (page, name) => page.querySelector(`[data-section="${name}"]`);
export const rowsOf = (page, name) => [...section(page, name).querySelectorAll(".hui-rows__row")];
export const titles = (page, name) => [...section(page, name).querySelectorAll(".hui-rows__title .health-text")].map((node) => node.textContent);
