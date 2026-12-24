/**
 *
 *	@Project: @cldmv/digby-ext-health
 *	@Filename: src/lib/cause.mjs
 *	@Date: 2026-12-24T00:38:53-08:00 (1798101533)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-24T00:38:53-08:00 (1798101533)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/*
 * Is a finding only a consequence of another one. The table is data, in the order in which causes win.
 */

import { nameOf, rank } from "./entry.mjs";
import { partNamed, partOf } from "./parts.mjs";

const BY_DATE = ["expired", "early"];

const freeze = (value) => {
	if (value && typeof value === "object") Object.values(value).forEach(freeze);
	return Object.freeze(value);
};

export const CAUSES = freeze([
	{ cause: { code: "app.degraded", subject: "part" }, covers: [{ part: "subject" }, { code: "health.source", subject: "same" }] },
	{
		cause: { code: "resolver.outside" },
		covers: [
			{ code: "resolver.forwarders" },
			{ code: "resolver.encrypted" },
			{ code: "resolver.fallback" },
			{ code: "resolver.ready" },
			{ code: "resolver.trust", reasons: ["fetching"] },
			{ code: "resolver.zone", values: { internet: true } },
			{ code: "networks.source", values: { source: "tailscale" } },
			{ code: "networks.tailnet", values: { source: "tailscale" } },
			{ code: "transfer.stale", values: { internet: true } }
		]
	},
	{
		cause: { code: "resolver.clock" },
		covers: [
			{ code: "resolver.encrypted", reasons: BY_DATE },
			{ code: "resolver.fallback", reasons: BY_DATE },
			{ code: "server.certificate", reasons: BY_DATE },
			{ code: "networks.source", reasons: BY_DATE },
			{ code: "transfer.key", reasons: ["clock"] }
		]
	},
	{ cause: { code: "resolver.intercepted" }, covers: [{ code: "resolver.ready" }] },
	{ cause: { code: "resolver.loop" }, covers: [{ code: "resolver.forwarders" }, { code: "networks.setup-differs" }] },
	{ cause: { code: "resolver.encrypted" }, covers: [{ code: "resolver.fallback" }] },
	{
		cause: { code: "networks.source", values: { source: "router" } },
		covers: [{ part: "networks", except: "networks.source", values: { source: "router" } }]
	},
	{ cause: { code: "transfer.expired" }, covers: [{ code: "transfer.stale", subject: "same" }] }
]);

const hasValues = (wanted, finding) => Object.entries(wanted ?? {}).every(([key, value]) => finding.values?.[key] === value);

/** Whether a match takes a code. Without a cause's subject, "the part it names" is any asked part. */
function takes(match, code, subject) {
	if (match.code !== undefined) return code === match.code;
	if (code === match.except) return false;
	const part = partOf(code);
	if (match.part !== "subject") return part === match.part;
	return subject === undefined ? partNamed(part) !== null : part === subject;
}

/** Whether `other` is a cause of `occurrence` by one line of the table. */
function covered(line, other, occurrence) {
	if (other.code !== line.cause.code) return false;
	if (line.cause.subject === "part" && partNamed(other.subject) === null) return false;
	if (!hasValues(line.cause.values, other)) return false;
	if (rank(other.held.weight) < rank("risk")) return false;
	if (nameOf(other.code, other.subject) === nameOf(occurrence.code, occurrence.subject)) return false;
	return line.covers.some(
		(match) =>
			takes(match, occurrence.code, other.subject) &&
			(match.subject !== "same" || occurrence.subject === other.subject) &&
			(match.reasons === undefined || match.reasons.includes(occurrence.reason)) &&
			hasValues(match.values, occurrence)
	);
}

const byName = (a, b) => (nameOf(a.code, a.subject) < nameOf(b.code, b.subject) ? -1 : 1);

/**
 * @param {object} occurrence - open or over
 * @param {object[]} open - the open occurrences
 * @returns {object|null} the occurrence that causes this one. A cause counts only while it is held at `risk` or worse
 */
export function causeOf(occurrence, open) {
	for (const line of CAUSES) {
		const found = open.filter((other) => covered(line, other, occurrence)).sort(byName)[0];
		if (found) return found;
	}
	return null;
}

/**
 * Every circle in a table of causes.
 * @param {ReadonlyArray<{ cause: { code: string }, covers: ReadonlyArray<object> }>} table
 * @returns {string[][]} each circle as its codes, starting at the lowest
 */
export function circles(table) {
	const codes = new Set(table.flatMap((line) => [line.cause.code, ...line.covers.flatMap((match) => match.code ?? [])]));
	const next = new Map([...codes].map((code) => [code, new Set()]));
	for (const line of table) {
		for (const match of line.covers) {
			for (const code of codes) if (takes(match, code)) next.get(line.cause.code).add(code);
		}
	}
	const found = [];
	const walk = (path) => {
		for (const code of [...next.get(path.at(-1))].sort()) {
			if (code === path[0]) found.push(path);
			else if (code > path[0] && !path.includes(code)) walk([...path, code]);
		}
	};
	for (const code of [...codes].sort()) walk([code]);
	return found;
}
