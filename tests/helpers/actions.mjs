/**
 *
 *	@Project: @cldmv/digby-ext-health
 *	@Filename: tests/helpers/actions.mjs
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
 * What the rows about a person's actions press and read: the buttons of a finding, the form, and what was sent.
 */

import { writeFileSync } from "node:fs";
import path from "node:path";
import { rowsOf } from "./page.mjs";

export const DOWN = (subject) => `${subject} doesn't answer.`;

/** The row of a finding in a section, by its words; undefined if it isn't there. */
export const rowFor = (page, section, title) => rowsOf(page, section).find((row) => row.querySelector(".hui-rows__title").textContent === title);
export const buttonsOf = (row) => [...row.querySelectorAll("button")].map((button) => button.textContent);
export const press = (row, label) => [...row.querySelectorAll("button")].find((button) => button.textContent === label).click();

export const form = () => document.querySelector(".hui-sheet");
export const field = () => form().querySelector("textarea");
export const day = () => form().querySelector(".hui-date-field");
export const hint = () => field().closest(".hui-form-row").querySelector(".hui-form-row__hint").textContent;
/** What the form says happened: the ones it shows. */
export const happened = () => [...form().querySelectorAll("[data-happened]")].filter((box) => !box.hidden).map((box) => box.dataset.happened);
export function type(text) {
	field().value = text;
	field().dispatchEvent(new Event("input", { bubbles: true }));
}
export const save = () => form().querySelector(".hui-sheet__save").click();

/** A button of the question over the form. */
export const answer = (label) => [...document.querySelectorAll(".modal button")].find((button) => button.textContent === label);

/** The record writes the page has sent. */
export const writes = (h) => h.calls.mock.calls.filter(([command]) => command === "records.apply").map(([, mutation]) => mutation);

/** Settles once the page has sent `count` record writes and they are answered. */
export async function sent(h, count = 1) {
	while (writes(h).length < count) await new Promise((resolve) => setImmediate(resolve));
	await h.calm();
}

/** A deployment problem, as rummage's updater leaves it for the next start. */
export const raise = (data, id, reason, at) => writeFileSync(path.join(data, "admin-raise.json"), JSON.stringify([{ id, kind: "deploy", reason, at }]));
