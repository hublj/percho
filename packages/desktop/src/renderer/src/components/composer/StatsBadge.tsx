import { useT } from "../../i18n";
import { useSessionStats } from "../../hooks/use-session-stats";
import { cacheTone, lastRequestCacheHitRate } from "../../lib/cache-hit-rate";
import { useSessionsStore } from "../../stores/sessions";
import { useUiStore } from "../../stores/ui";

/** 输入框底部的本轮缓存命中率；点击展开完整用量面板。无本轮请求时隐藏。 */
export function StatsBadge() {
	const t = useT();
	const sessionId = useSessionsStore((s) => s.activeSessionId);
	const stats = useSessionStats(sessionId);
	const open = useUiStore((s) => s.statsPanelOpen);
	const toggle = useUiStore((s) => s.toggleStatsPanel);

	const rate = lastRequestCacheHitRate(stats?.lastRequest);
	if (rate == null) return null;

	const pct = Math.max(0, Math.min(100, rate));
	const tone = cacheTone(pct);
	const color =
		tone === "bad" ? "text-red-600" : tone === "warn" ? "text-amber-600" : "text-ink-dim";

	return (
		<button
			type="button"
			onClick={toggle}
			data-stats-toggle=""
			aria-label={t("stats.open")}
			aria-pressed={open}
			title={t("stats.badgeHint")}
			className={`flex h-7 shrink-0 items-center gap-1 rounded-lg px-1.5 tabular-nums transition-colors hover:bg-hover ${
				open ? "bg-hover" : ""
			} ${color}`}
		>
			<span className="text-ui-11 text-ink-faint">{t("stats.badgeLabel")}</span>
			<span className="text-ui-11 font-medium">{pct.toFixed(0)}%</span>
		</button>
	);
}
