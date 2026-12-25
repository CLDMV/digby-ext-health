/**
 *
 *	@Project: @cldmv/digby-ext-health
 *	@Filename: tests/wording.test.vitest.mjs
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

/* Which text belongs to a finding. */

import { describe, expect, it } from "vitest";
import { wording } from "../src/lib/wording.mjs";

const TEXTS = {
	"server.finding.listener.page": "page of {subject}",
	"server.finding.listener.page.expired": "expired {subject}",
	"server.finding.listener.steps": "steps for {names}",
	"health.unknown": "unknown {code} {subject}",
	"health.finding.health.source.page": "no answer from {part}",
	"health.finding.app.deploy.page": "{subject} and {part}",
	"health.part.zones": "Your domains"
};
/** Like `i18n.t`: the key where there is no text. */
const t = (key, params = {}) => (TEXTS[key] ?? key).replace(/\{(\w+)\}/g, (all, name) => (name in params ? String(params[name]) : all));
const found = (more = {}) => ({ code: "server.listener", subject: "dns.example.com", reason: null, values: { names: ["a", "b"] }, ...more });

describe("wording", () => {
	it("row 10: with a reason, without one, a reason without a text of its own, no text at all", () => {
		expect(wording(found({ reason: "expired" }), t)).toEqual({ page: "expired dns.example.com", steps: "steps for a, b" });
		expect(wording(found(), t)).toEqual({ page: "page of dns.example.com", steps: "steps for a, b" });
		expect(wording(found({ reason: "other" }), t).page).toBe("page of dns.example.com");
		expect(wording(found({ code: "zones.gone", values: null }), t)).toEqual({ page: "unknown zones.gone dns.example.com", steps: null });
	});

	it("row 34: health's and the app's own codes have their texts here, with the part by its name", () => {
		expect(wording(found({ code: "health.source", subject: "zones" }), t).page).toBe("no answer from Your domains");
		expect(wording(found({ code: "app.deploy", subject: "deploy-1" }), t).page).toBe("deploy-1 and deploy-1");
	});
});
