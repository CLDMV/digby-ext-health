/**
 *
 *	@Project: @cldmv/digby-ext-health
 *	@Filename: src/api/health/checks.mjs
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

/* How the check itself stands. */

import { self } from "@cldmv/rummage/runtime";
import { keeper } from "../../lib/state.mjs";

export async function checks() {
	await self.host.permissions.require("digby.health.view", "health.checks");
	return keeper().checks();
}
