/**
 *
 *	@Project: @cldmv/digby-ext-health
 *	@Filename: tests/may.test.vitest.mjs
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

import { describe, expect, it } from "vitest";
import { may } from "../src/lib/may.mjs";

const offer = { acknowledge: true, close: false, why: null };
const closing = { acknowledge: false, close: true, why: null };
const nothing = { acknowledge: false, close: false, why: null };
const unsaved = { acknowledge: false, close: false, why: "unsaved" };
const administrator = { acknowledge: false, close: false, why: "administrator" };

/* stored, deployment problem, right to acknowledge, administrator: for an open finding and somebody who may write. */
const OPEN = [
	[true, false, false, false, nothing],
	[true, false, false, true, nothing],
	[true, false, true, false, offer],
	[true, false, true, true, offer],
	[true, true, false, false, administrator],
	[true, true, false, true, closing],
	[true, true, true, false, administrator],
	[true, true, true, true, closing],
	[false, false, false, false, nothing],
	[false, false, false, true, nothing],
	[false, false, true, false, unsaved],
	[false, false, true, true, unsaved],
	[false, true, false, false, administrator],
	[false, true, false, true, unsaved],
	[false, true, true, false, administrator],
	[false, true, true, true, unsaved]
];

const ask = ({ stored, deploy, acknowledge, admin, edit = true, ended = null }) =>
	may({ finding: { code: deploy ? "app.deploy" : "server.listener", ended }, stored, rights: { acknowledge, administrator: admin, edit } });

describe("what a caller may do with a finding", () => {
	it("row 1: every combination", () => {
		for (const [stored, deploy, acknowledge, admin, expected] of OPEN) {
			const asked = { stored, deploy, acknowledge, admin };
			const what = JSON.stringify(asked);
			expect(ask(asked), what).toEqual(expected);
			expect(ask({ ...asked, edit: false }), `without edit ${what}`).toEqual(nothing);
			expect(ask({ ...asked, ended: "2026-12-24T11:00:00.000Z" }), `over ${what}`).toEqual(nothing);
		}
		expect(may({ finding: { code: "server.listener", ended: null }, stored: true }), "no rights given").toEqual(nothing);
	});
});
