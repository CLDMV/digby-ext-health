/**
 *
 *	@Project: @cldmv/digby-ext-health
 *	@Filename: src/lib/wording.mjs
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
 * Which text belongs to a finding. The texts are the part's own, under its i18n prefix:
 * `<part>.finding.<name>.page.<reason>` or `.page`, and the same for `.steps`. The codes of `health` and `app` have no
 * extension of their own behind them: their texts are this package's, under `health.finding.<code>`.
 */

import { abridged } from "./gathered.mjs";
import { partNamed, partOf } from "./parts.mjs";

/** How a list reads inside a text. */
export const inline = (list) => list.join(", ");

/** Addresses as a sentence names them: `shown`, and `more` for how many it leaves out. */
export function named(addresses) {
	const { shown, more } = abridged(addresses);
	return { shown: inline(shown), more };
}

/**
 * @param {object} finding - as `health.list` gives it
 * @param {(key: string, params?: object) => string} t - gives back the key if it has no text
 * @returns {{ page: string, steps: string|null }}
 */
export function wording({ code, subject, reason, values }, t) {
	const part = partOf(code);
	const base = partNamed(part) ? `${part}.finding.${code.slice(part.length + 1)}` : `health.finding.${code}`;
	const params = Object.fromEntries(Object.entries(values ?? {}).map(([name, value]) => [name, Array.isArray(value) ? inline(value) : value]));
	params.subject = subject;
	// Some findings are about a part: `{part}` is the name people know it by.
	const key = `health.part.${subject}`;
	const named = t(key);
	params.part = named === key ? subject : named;

	function text(kind) {
		const keys = reason ? [`${base}.${kind}.${reason}`, `${base}.${kind}`] : [`${base}.${kind}`];
		for (const key of keys) {
			const said = t(key, params);
			if (said !== key) return said;
		}
		return null;
	}

	return { page: text("page") ?? t("health.unknown", { code, subject }), steps: text("steps") };
}
