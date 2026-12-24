/**
 *
 *	@Project: @cldmv/digby-ext-health
 *	@Filename: src/lib/app.mjs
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
 * What rummage reports about itself, as the findings of the part `app`, in the shape the reader gives for the others.
 */

import { readDate } from "./entry.mjs";
import { partOwnedBy } from "./parts.mjs";
import { partResult } from "./read.mjs";

const unread = (why) => partResult("app", "failed", { why });

const dateOf = (text) => (readDate(text) === null ? null : text);

/**
 * @param {object} reports
 * @param {Array<{ id: string, kind: string, reason: string, at: string }>} [reports.raised] - the raised problems
 * @param {{ reasons: string[], since: string|null }|null} [reports.degraded]
 * @param {Array<{ id: string|null, kind: string }>} [reports.failed] - the extensions that didn't load
 * @returns {object} the part's result; `failed` when one of the three is undefined (it could not be read)
 */
export function appFindings({ raised, degraded, failed }) {
	if (raised === undefined || degraded === undefined || failed === undefined) return unread("error");
	try {
		if (!Array.isArray(raised) || !Array.isArray(failed) || typeof degraded !== "object") return unread("shape");
		const findings = [];
		let bad = 0;
		for (const problem of raised) {
			if (typeof problem?.id !== "string" || problem.id === "") {
				bad++;
				continue;
			}
			const values = { kind: problem.kind ?? null, reason: problem.reason ?? null };
			findings.push({ code: "app.deploy", subject: problem.id, weight: "risk", since: dateOf(problem.at), values });
		}
		if (degraded !== null) {
			const values = { reasons: Array.isArray(degraded.reasons) ? [...degraded.reasons] : [] };
			findings.push({ code: "app.degraded", subject: "actions", weight: "risk", since: dateOf(degraded.since), values });
		}
		const subjects = new Set();
		for (const failure of failed) {
			// A start-up that failed as a whole names no package.
			const owner = typeof failure?.id === "string" && failure.id !== "" ? failure.id : "extensions";
			const part = partOwnedBy(owner);
			const subject = part ? part.name : owner;
			if (subjects.has(subject)) continue;
			subjects.add(subject);
			findings.push({ code: "app.degraded", subject, weight: part?.always ? "outage" : "risk", since: null });
		}
		// Never unnamed: a raised problem without an id could only have been `app.deploy`, which never ends by being missing.
		return partResult("app", "read", { findings, bad });
	} catch {
		return unread("shape");
	}
}
