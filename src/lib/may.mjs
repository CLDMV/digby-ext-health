/**
 *
 *	@Project: @cldmv/digby-ext-health
 *	@Filename: src/lib/may.mjs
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
 * What may this caller do with this finding. The server answers it for each finding it lists; the intents check again.
 */

/** Whether an administrator closes this finding, and nobody acknowledges it: a deployment problem. */
export const closes = ({ code }) => code === "app.deploy";

/**
 * @param {object} asked
 * @param {{ code: string, ended: string|null }} asked.finding
 * @param {boolean} asked.stored - a finding that isn't stored yet can't be written to
 * @param {{ acknowledge?: boolean, administrator?: boolean, edit?: boolean }} [asked.rights]
 * @returns {{ acknowledge: boolean, close: boolean, why: "unsaved"|"administrator"|null }} `why` says why somebody gets
 *   no button although the finding is open
 */
export function may({ finding, stored, rights }) {
	const no = (why = null) => ({ acknowledge: false, close: false, why });
	if (!rights?.edit || finding.ended !== null) return no();
	const deploy = closes(finding);
	if (deploy && !rights.administrator) return no("administrator");
	if (!deploy && !rights.acknowledge) return no();
	if (!stored) return no("unsaved");
	return { acknowledge: !deploy, close: deploy, why: null };
}
