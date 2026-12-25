/**
 *
 *	@Project: @cldmv/digby-ext-health
 *	@Filename: src/lib/standing.mjs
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
 * What the top of the page says. "We can't tell" never looks like "all fine": `fine` is said only when no other line is.
 */

const COUNTING = Object.freeze(["load", "write", "clearing"]);

/** Every line there is, in the order they stand in. */
export const LINES = Object.freeze([
	"denied",
	"problems",
	"problems-outage",
	"loading",
	"unread",
	"failed",
	"broken",
	"stale",
	"stale-start",
	"stopped",
	"stopped-start",
	"starting",
	"unanswered",
	...COUNTING.map((kind) => `failing.${kind}`),
	"failing.telling",
	"failing.other",
	"differs",
	"quiet",
	"fine"
]);

/** The lines that offer to try again. */
export const RETRIES = Object.freeze(["unread", "failed", "broken"]);

/** Why a part couldn't be checked, as the key of a text and what goes into it. */
function reason({ state, why, bad }) {
	if (state === "missing") return { key: "why.missing", params: {} };
	if (state === "read") return { key: "why.bad", params: { count: bad } };
	return { key: why === "missing" ? "why.failed-missing" : `why.${why}`, params: {} };
}

/**
 * The parts that didn't answer, or not all of it.
 * @param {object[]} parts - as `health.checks` gives them
 * @returns {Array<{ name: string, since: string|null, why: { key: string, params: object } }>}
 */
export function unanswered(parts) {
	return parts
		.filter(({ state, bad }) => state !== "absent" && !(state === "read" && bad === 0))
		.map((part) => ({ name: part.name, since: part.since, why: reason(part) }));
}

const line = (key, tone, params = {}) => ({ key, tone, params });

/** Whether rummage says that it couldn't read a row again: what it holds may be old. */
const old = (row) => row.$action?.state === "stale";

/** One line for each kind of failure in Digby's own check, both announcements as one. */
function failures(failing) {
	const lines = COUNTING.filter((kind) => failing.includes(kind)).map((kind) => line(`failing.${kind}`, kind === "clearing" ? "warn" : "error"));
	if (failing.some((kind) => kind.startsWith("announcement of"))) lines.push(line("failing.telling", "warn"));
	const other = failing.filter((kind) => !COUNTING.includes(kind) && !kind.startsWith("announcement of"));
	if (other.length > 0) lines.push(line("failing.other", "error", { kind: other.join(", ") }));
	return lines;
}

/**
 * @param {object} sources
 * @param {{ state: string, row?: object, first: boolean, refused: boolean }} sources.checks - `state` is `loading`,
 *   `shown`, `unread`, `failed`, `denied` or `broken`; `first` while no ask has settled; `refused` after a failed one
 * @param {{ state: string, rows?: object[], groups: object, first: boolean, refused: boolean }} sources.findings -
 *   `groups` as `grouped`
 * @returns {{ fine: boolean, lines: Array<{ key: string, tone: string, params: object }>, reread: boolean,
 *   unsure: boolean, show: { findings: boolean, parts: boolean } }} `reread`: the two answers don't agree. `unsure`: the
 *   server hasn't confirmed what the page has, so it is asked again soon. `show`: which sections of the page have
 *   something to stand on
 */
export function standing({ checks, findings }) {
	const sources = [checks, findings];
	if (sources.some((source) => source.state === "denied")) {
		return { fine: false, lines: [line("denied", "neutral")], reread: false, unsure: true, show: { findings: false, parts: false } };
	}
	const any = (state) => sources.some((source) => source.state === state);
	const lines = [];
	const shown = checks.state === "shown";
	const { row } = checks;
	const listed = findings.state === "shown";
	const { things, outages, pressing, acknowledged } = findings.groups;
	const rows = findings.rows ?? [];

	if (listed && things > 0) {
		lines.push(outages > 0 ? line("problems-outage", "error", { count: things, outages }) : line("problems", "warn", { count: things }));
	}
	const unconfirmed = shown && (old(row) || (listed && rows.some(old)) || sources.some((source) => source.state === "shown" && source.refused));
	const waiting = sources.some((source) => source.first);
	if (any("loading") || (unconfirmed && waiting)) lines.push(line("loading", "neutral"));
	if (any("unread")) lines.push(line("unread", "warn"));
	if (any("failed")) lines.push(line("failed", "error"));
	if (any("broken")) lines.push(line("broken", "error"));
	if (unconfirmed && !waiting) lines.push(row.finished ? line("stale", "warn", { at: row.finished }) : line("stale-start", "warn"));
	if (shown) {
		if (!unconfirmed && row.stopped) {
			lines.push(row.finished ? line("stopped", "error", { at: row.finished }) : line("stopped-start", "error"));
		} else if (!unconfirmed && row.finished === null) lines.push(line("starting", "neutral"));
		const count = unanswered(row.parts).length;
		if (count > 0) lines.push(line("unanswered", "warn", { count }));
		lines.push(...failures(row.failing));
	}
	const reread = shown && listed && typeof row.open === "number" && row.open !== pressing;
	if (reread) lines.push(line("differs", "neutral"));
	if (lines.length === 0 && acknowledged.length > 0) lines.push(line("quiet", "neutral", { count: acknowledged.length }));
	if (lines.length === 0) lines.push(line("fine", "success"));

	const drawn = (source) => source.state === "shown" || source.state === "broken";
	const unsure = unconfirmed || sources.some((source) => source.refused);
	return { fine: lines[0].key === "fine", lines, reread, unsure, show: { findings: drawn(findings), parts: drawn(checks) } };
}
