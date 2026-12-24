/**
 *
 *	@Project: @cldmv/digby-ext-health
 *	@Filename: src/api/records/health-finding/validate.mjs
 *	@Date: 2026-12-24T02:11:34-08:00 (1798107094)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-24T02:11:34-08:00 (1798107094)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/*
 * Only this extension's own code writes a finding, whatever the caller may do. An empty `by.module` proves nothing.
 */

import { self } from "@cldmv/rummage/runtime";
import { OWNER } from "../../../lib/stored.mjs";

export function validate(mutation, current, by) {
	if (by?.module !== OWNER) throw self.host.errors.answer("PERMISSION_DENIED", "a finding is written by health itself");
}
