/**
 *
 *	@Project: @cldmv/digby-ext-health
 *	@Filename: src/view/health/main.mjs
 *	@Date: 2026-12-23T23:47:18-08:00 (1798098438)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-23T23:47:18-08:00 (1798098438)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/*
 * The page: how Digby stands, what is open, what couldn't be checked, what somebody knows about, what is over. It reads
 * the two sources and puts what `src/lib` says about them into primitives, each built once and changed in place.
 * A finding gets the buttons the server says the person may use; nothing moves before the server has answered.
 */

import { self } from "@cldmv/rummage/runtime";
import { newcomers, outgrown } from "../../lib/acknowledged.mjs";
import { createAlarm, pause } from "../../lib/alarm.mjs";
import { abridged } from "../../lib/gathered.mjs";
import { goneSince } from "../../lib/gone.mjs";
import { grouped } from "../../lib/grouped.mjs";
import { answered, broke, copied, failed, landed, source } from "../../lib/source.mjs";
import { LINES, RETRIES, standing, unanswered } from "../../lib/standing.mjs";
import { inline, wording } from "../../lib/wording.mjs";

const TYPES = { checks: "health", findings: "health-finding" };
const VARIANTS = { outage: "error", risk: "warn", note: "info" };

const element = (tag, className) => {
	const node = document.createElement(tag);
	if (className) node.className = className;
	return node;
};

/** A text of a row, as an element: what it holds can come from anybody, and a string would be cut to one line. */
function line(text) {
	const node = element("span", "health-text");
	node.textContent = text;
	return node;
}

/**
 * @param {HTMLElement} host — the shell-provided mount element
 * @param {object} ctx — the scoped renderer context
 * @param {object} mount — the view's mount
 * @param {object} changes — what became of the changes sent, over all visits (`lib/changes.mjs`)
 */
export function render(host, ctx, mount, changes) {
	const { data, net, ui, i18n, own } = ctx;
	const { modal } = self;
	const t = (key, params) => i18n.t(`health.${key}`, params);
	const clock = new Intl.DateTimeFormat(i18n.locale(), { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
	const time = (iso) => clock.format(new Date(iso));
	const said = (finding) => wording(finding, (key, params) => i18n.t(key, params));
	/** That somebody knew about a finding before these addresses joined it; null if none did. */
	function joined(finding) {
		const added = newcomers(finding, Date.now());
		if (added.length === 0) return null;
		const { shown, more } = abridged(added);
		return t("row.added", { count: added.length, shown: inline(shown), more, reason: finding.acknowledged.reason });
	}

	const sources = { checks: source({ always: true }), findings: source() };
	let asks = 0;
	/** Whether the page has asked for the disagreement it shows now. */
	let reread = false;
	const alarm = createAlarm({ set: (fn, ms) => setTimeout(fn, ms), clear: (timer) => clearTimeout(timer), ring });
	mount.subscriptions.push(() => alarm.stop());

	/** The open form. */
	let form = null;
	mount.subscriptions.push(() => form?.close());

	const findingOf = (id) => sources.findings.rows.find((row) => row.id === id);
	function send(name, id, args) {
		changes.sending(name, id);
		paint();
		return data.records(TYPES.findings).intent(name, id, args);
	}
	/** For a button: what can't even be saved on this device is said like a refusal. */
	const press = (name, id, args) => send(name, id, args).catch((error) => changes.refused(id, error.message));

	// A handler looks its finding up when it runs: rummage keeps a row, and its listeners, while the row looks the same.
	function acknowledge(id) {
		if (!findingOf(id)) return;
		form?.close();
		form = own.acknowledge.open({
			ui,
			t,
			time,
			describe: (finding) => said(finding).page,
			find: () => (mount.isLive() ? findingOf(id) : undefined),
			ask: (text) => modal.confirm(text, { title: t("form.title"), confirmLabel: t("form.worse-yes") }),
			send: (found, args) => send("acknowledge", found, args)
		});
	}
	const takeBack = (id) => press("acknowledge", id, { until: null });
	async function close(id) {
		if (!(await modal.confirm(t("close-ask"), { title: t("close"), confirmLabel: t("close") }))) return;
		if (mount.isLive() && findingOf(id)?.may?.close) await press("close", id, {});
	}

	const button = (label, onClick) => ui.button({ label, variant: "secondary", size: "sm", onClick });

	/** What a person can do with one finding, as `may` says. */
	function actions({ finding, acknowledgement }) {
		const { id, may = {} } = finding;
		return [
			may.acknowledge && (acknowledgement ? button(t("again"), () => takeBack(id)) : button(t("acknowledge"), () => acknowledge(id))),
			may.close && !changes.closing(id) && button(t("close"), () => close(id)),
			may.why && line(t(`row.${may.why}`))
		].filter(Boolean);
	}

	const root = element("div", "hui-page health-view");
	const header = ui.pageHeader({ title: t("displayName") });
	const heading = header.querySelector("h1");
	heading.tabIndex = -1;
	root.append(header);

	const lines = new Map(
		LINES.map((key) => {
			const box = element("div");
			box.dataset.line = key;
			box.hidden = true;
			const notice = ui.notice({ text: "", tone: "neutral" });
			box.append(notice);
			if (RETRIES.includes(key)) box.append(ui.actionButton({ label: t("retry"), run: () => again(box) }));
			root.append(box);
			return [key, { box, notice }];
		})
	);

	/** `going`: an over one has nothing left to do about it, and nothing to wait for. */
	function findingList(meta, { going = true } = {}) {
		return ui.rowList({
			getId: ({ finding }) => finding.id,
			leading: ({ cause }) => (cause ? line("↳") : null),
			title: ({ finding }) => line(said(finding).page),
			meta: ({ finding }) => line(meta(finding)),
			trailing: ({ finding }) => (VARIANTS[finding.weight] ? ui.badge({ text: t(`weight.${finding.weight}`), variant: VARIANTS[finding.weight] }) : null),
			details: (entry) => {
				const { finding, cause, acknowledgement } = entry;
				const refusal = changes.refusal(finding.id);
				const notSaved = refusal === undefined ? [] : [line(t("row.refused", { message: refusal }))];
				if (!going) return notSaved.length > 0 ? notSaved : null;
				// The steps would read as if a repair hadn't worked.
				const gone = goneSince(finding);
				const texts = [
					gone ? t("row.gone", { at: time(gone) }) : said(finding).steps,
					finding.unchecked && t("row.unchecked", { at: time(finding.unchecked) }),
					cause && t("row.follows", { cause: said(cause).page }),
					acknowledgement && t("row.acknowledged", { reason: acknowledgement.reason, at: time(acknowledgement.until) }),
					outgrown(finding, Date.now()) && t("row.outgrown", { reason: finding.acknowledged.reason }),
					joined(finding)
				];
				return [...texts.filter(Boolean).map(line), ...notSaved, ...actions(entry)];
			}
		});
	}
	const since = (finding) => t("row.since", { at: time(finding.since) });
	const lasted = (finding) => t("row.lasted", { from: time(finding.since), to: time(finding.ended) });

	/** A section under a heading, or folded away behind one that a person opens. */
	function section(name, list, { folded = false, after = null } = {}) {
		const box = element(folded ? "details" : "section");
		box.dataset.section = name;
		box.hidden = true;
		const title = element(folded ? "summary" : "h2");
		title.textContent = folded ? "" : t(`section.${name}`);
		box.append(title, list, ...(after ? [after] : []));
		root.append(box);
		return {
			show(count, visible) {
				if (folded) title.textContent = t(`section.${name}`, { count });
				box.hidden = !(visible && count > 0);
			},
			list
		};
	}

	const meaning = element("p");
	meaning.textContent = t("why.meaning");
	const parts = ui.rowList({
		getId: ({ name }) => name,
		title: ({ name }) => line(t(`part.${name}`)),
		meta: ({ since: from }) => (from ? line(t("row.since", { at: time(from) })) : null),
		details: ({ why }) => [line(t(why.key, why.params))]
	});

	const sections = {
		open: section("open", findingList(since)),
		unanswered: section("unanswered", parts, { after: meaning }),
		acknowledged: section("acknowledged", findingList(since), { folded: true }),
		over: section("over", findingList(lasted, { going: false }), { folded: true })
	};

	/** Draws what came from one source; if that throws, the page says so and draws the rest. */
	function draw(name, fill) {
		try {
			return fill();
		} catch (error) {
			console.error("[digby-ext-health] the page couldn't be drawn:", error);
			sources[name] = broke(sources[name]);
			return null;
		}
	}

	function paint() {
		if (!mount.isLive()) return;
		const now = Date.now();
		const groups =
			draw("findings", () => {
				const made = grouped(sources.findings.rows, now);
				for (const name of ["open", "acknowledged", "over"]) sections[name].list.setItems(made[name]);
				return made;
			}) ?? grouped([], now);
		const missing =
			draw("checks", () => {
				const listed = unanswered(sources.checks.rows[0]?.parts ?? []);
				sections.unanswered.list.setItems(listed);
				return listed;
			}) ?? [];

		const row = sources.checks.rows[0];
		const verdict = standing({ checks: { ...sources.checks, row }, findings: { ...sources.findings, groups } });

		for (const name of ["open", "acknowledged", "over"]) sections[name].show(groups[name].length, verdict.show.findings);
		form?.update();
		sections.unanswered.show(missing.length, verdict.show.parts);
		for (const [key, { box, notice }] of lines) {
			const found = verdict.lines.find((one) => one.key === key);
			box.hidden = !found;
			if (!found) continue;
			const { at } = found.params;
			notice.setTone(found.tone);
			const text = t(`line.${key}`, at ? { ...found.params, at: time(at) } : found.params);
			// Written again, a screen reader would say it again after every answer.
			if (notice.textContent !== text) notice.setText(text);
		}

		alarm.within([pause({ again: row?.again, refused: verdict.unsure, differs: verdict.reread }), groups.ends]);
		if (!verdict.reread) reread = false;
		else if (!reread) {
			reread = true;
			ask();
		}
	}

	/** Asks the server for both. Answers false if either failed. */
	async function ask() {
		const turn = ++asks;
		const results = await Promise.all(
			Object.entries(TYPES).map(async ([name, type]) => {
				const { version } = sources[name];
				try {
					const rows = await data.query(type, { refresh: "server" });
					if (turn === asks) sources[name] = answered(sources[name], rows, version);
					return true;
				} catch (error) {
					if (turn === asks) sources[name] = failed(sources[name], error, true);
					return false;
				}
			})
		);
		paint();
		return results.every(Boolean);
	}

	/** "Try again": the button draws itself anew, so the focus goes back to it, or to the heading if its line is gone. */
	async function again(box) {
		const ok = await ask();
		setTimeout(() => {
			const at = document.activeElement;
			if (!mount.isLive() || (at && at !== document.body && !box.contains(at))) return;
			(box.hidden ? heading : box.querySelector("button"))?.focus();
		}, 0);
		return ok;
	}

	function ring() {
		// Painted first: that ends an acknowledgement on time, also with no connection.
		paint();
		if (mount.isLive()) ask();
	}

	for (const [name, type] of Object.entries(TYPES)) {
		mount.subscriptions.push(
			data.watch(type, {}, (rows) => {
				if (!mount.isLive()) return;
				sources[name] = landed(sources[name], rows);
				paint();
			})
		);
		const { version } = sources[name];
		data.query(type).then(
			(rows) => {
				sources[name] = copied(sources[name], rows, version);
				paint();
			},
			(error) => {
				sources[name] = failed(sources[name], error, false);
				paint();
			}
		);
	}
	mount.subscriptions.push(changes.watch(paint));
	// rummage reads again by itself then, but only an answer to the page's own ask ends "can't confirm".
	mount.subscriptions.push(
		net.onChange((online) => {
			if (online && mount.isLive()) ask();
		})
	);
	document.addEventListener(
		"visibilitychange",
		() => {
			if (document.visibilityState === "visible") ask();
		},
		{ signal: mount.signal }
	);

	host.replaceChildren(root);
	paint();
	ask();
}
