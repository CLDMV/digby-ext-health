/**
 *
 *	@Project: @cldmv/digby-ext-health
 *	@Filename: src/view/health/acknowledge.mjs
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
 * The form for "I know about this": a reason and the last day. It stays open while the page changes under it, says what
 * happened to its finding, and saves nothing for one that is over or that the page can't see any more.
 */

import { acknowledgement, outlives, REASON_LENGTH } from "../../lib/acknowledged.mjs";
import { joined, meanwhile } from "../../lib/meanwhile.mjs";
import { days, endOf } from "../../lib/until.mjs";
import { named } from "../../lib/wording.mjs";

const HAPPENED = { lost: "warn", over: "info", worse: "warn", joined: "info", taken: "info" };

const element = (tag) => document.createElement(tag);

/** Changed only when it differs: written again, a screen reader would say it again. */
function write(node, text) {
	if (node.textContent !== text) node.textContent = text;
}

/**
 * @param {object} page - what the page gives the form
 * @param {object} page.ui
 * @param {(key: string, params?: object) => string} page.t
 * @param {(iso: string) => string} page.time
 * @param {(finding: object) => string} page.describe - the finding in words
 * @param {() => object|undefined} page.find - the finding as the page has it now
 * @param {(text: string) => Promise<boolean>} page.ask - a question to answer before saving
 * @param {(id: string, args: { reason: string, until: string, weight: string, addresses?: string[] }) => Promise<unknown>} page.send
 * @returns {{ update: () => void, close: () => void }} `update` after the page has changed
 */
export function open({ ui, t, time, describe, find, ask, send }) {
	const opened = find();
	const range = days(Date.now());
	/** The weight the person knows of: the one they opened the form for, or said yes to since. */
	let known = opened.weight;
	/** The addresses the person is shown: whoever joins while the form is open isn't covered. */
	const shown = opened.values?.addresses && [...opened.values.addresses];

	const body = element("div");
	const subject = element("p");
	const intro = element("p");
	const first = outlives(opened.code) ? t("form.intro-outlives") : t("form.intro");
	intro.textContent = shown ? `${first} ${t("form.intro-joins")}` : first;
	body.append(subject, intro);

	const notes = Object.fromEntries(
		Object.entries(HAPPENED).map(([key, tone]) => {
			const box = element("div");
			box.dataset.happened = key;
			box.hidden = true;
			const notice = ui.notice({ text: "", tone });
			box.append(notice);
			body.append(box);
			return [key, { box, notice }];
		})
	);

	const reason = ui.textInput({ multiline: true, rows: 3, maxLength: REASON_LENGTH, onInput: () => clear("reason") });
	const until = ui.dateField({ value: range.usual, min: range.first, max: range.last, clearable: false, ariaLabel: t("form.until"), onChange: () => clear("until") });
	const fields = {
		reason: { control: reason, row: ui.formRow({ label: t("form.reason"), control: reason, hint: t("form.reason-hint"), required: true }), hint: t("form.reason-hint") },
		until: { control: until, row: ui.formRow({ label: t("form.until"), control: until }), hint: "" }
	};
	body.append(fields.reason.row, fields.until.row);

	function clear(name) {
		const { control, row, hint } = fields[name];
		control.removeAttribute("aria-invalid");
		row.setHint(hint);
	}

	function refuse(name) {
		const { control, row } = fields[name];
		row.setHint(t(`form.refused.${name}`));
		control.setAttribute("aria-invalid", "true");
		control.focus();
	}

	const weight = (finding) => t(`weight.${finding.weight}`);

	function said(key, finding) {
		if (key === "joined") {
			const added = joined(opened, finding);
			return t("form.joined", { count: added.length, ...named(added) });
		}
		return t(`form.${key}`, params(key, finding));
	}

	function params(key, finding) {
		if (key === "worse") return { weight: weight(finding) };
		if (key === "taken") return { reason: finding.acknowledged.reason, at: time(finding.acknowledged.until) };
		return undefined;
	}

	function update() {
		const current = find();
		if (current) write(subject, describe(current));
		const happened = meanwhile(opened, current, Date.now());
		for (const [key, { box, notice }] of Object.entries(notes)) {
			box.hidden = !happened.includes(key);
			if (box.hidden) continue;
			const text = said(key, current);
			if (notice.textContent !== text) notice.setText(text);
		}
	}

	async function save() {
		let finding;
		for (;;) {
			update();
			finding = find();
			const happened = meanwhile({ ...opened, weight: known }, finding, Date.now());
			const never = happened.find((key) => key === "lost" || key === "over");
			// The sheet says it beside Save.
			if (never) throw new Error(t(`form.${never}`));
			if (!happened.includes("worse")) break;
			// While the question is open the finding can change again, so it is looked at again after a yes.
			const asked = finding.weight;
			if (!(await ask(t("form.worse-ask", { weight: weight(finding) })))) return false;
			known = asked;
		}
		// `until` is never null: that would take an acknowledgement back. `weight`: a change made offline arrives later.
		const request = { reason: reason.value, until: until.value ? new Date(endOf(until.value)).toISOString() : "", weight: finding.weight };
		if (shown) request.addresses = shown;
		const { refused } = acknowledgement(request, { now: Date.now(), weight: finding.weight, by: null });
		if (refused) {
			refuse(refused);
			return false;
		}
		return send(finding.id, request);
	}

	const sheet = ui.sheet({ title: t("form.title"), mode: "edit", recordId: opened.id, edit: () => ({ body, save }) });
	update();
	sheet.open();
	return { update, close: () => sheet.close() };
}
