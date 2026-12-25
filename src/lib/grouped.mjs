/**
 *
 *	@Project: @cldmv/digby-ext-health
 *	@Filename: src/lib/grouped.mjs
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
 * In which section, and below which cause, each finding stands.
 */

import { acknowledged } from "./acknowledged.mjs";
import { inOrder, pressing, readDate } from "./entry.mjs";
import { quiet } from "./quiet.mjs";

/** Each cause with its consequences right after it. One whose cause isn't among these stands by itself. */
function families(findings) {
	const below = new Map(findings.map((finding) => [finding.id, []]));
	const tops = [];
	for (const finding of findings) (below.get(finding.cause) ?? tops).push(finding);
	const seen = new Set();
	const walk = (finding, cause, family) => {
		if (seen.has(finding.id)) return;
		seen.add(finding.id);
		family.push({ finding, cause });
		for (const next of below.get(finding.id)) walk(next, finding, family);
	};
	return [...tops, ...findings]
		.map((top) => {
			const family = [];
			walk(top, null, family);
			return family;
		})
		.filter((family) => family.length > 0);
}

/**
 * @param {object[]} findings - as `health.list` gives them
 * @param {number} now - milliseconds
 * @returns {{ open: object[], acknowledged: object[], over: object[], pressing: number, things: number, outages: number,
 *   ends: number }} each list holds `{ finding, cause, acknowledgement }`, `acknowledgement` being the finding's own if
 *   it counts. `things` and `outages` count the causes in `open` with what follows from them. `ends` is the time until
 *   the next acknowledgement runs out, in milliseconds, or Infinity
 */
export function grouped(findings, now) {
	const going = findings.filter((finding) => finding.ended === null).sort(inOrder);
	const byId = new Map(going.map((finding) => [finding.id, finding]));
	const silent = new Set(going.filter((finding) => quiet(finding, byId, now)));
	const own = (finding) => acknowledged({ held: { weight: finding.weight }, acknowledged: finding.acknowledged }, now);
	const entry = ({ finding, cause }) => ({ finding, cause, acknowledgement: own(finding) ? finding.acknowledged : null });

	const open = families(going.filter((finding) => !silent.has(finding)));
	const things = open.filter((family) => family.some(({ finding }) => pressing(finding.weight)));
	const over = findings.filter((finding) => finding.ended !== null).sort((a, b) => Date.parse(b.ended) - Date.parse(a.ended) || inOrder(a, b));

	return {
		open: open.flat().map(entry),
		acknowledged: families(going.filter((finding) => silent.has(finding)))
			.flat()
			.map(entry),
		over: over.map((finding) => ({ finding, cause: null, acknowledgement: null })),
		pressing: going.filter((finding) => pressing(finding.weight)).length,
		things: things.length,
		outages: things.filter((family) => family.some(({ finding }) => finding.weight === "outage")).length,
		ends: Math.min(...going.filter(own).map((finding) => readDate(finding.acknowledged.until) - now))
	};
}
