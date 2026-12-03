import { useContextUsage } from "../../hooks/use-context-usage";
import { useSessionStats } from "../../hooks/use-session-stats";
import { useT } from "../../i18n";
import { lastRequestCacheHitRate } from "../../lib/cache-hit-rate";
import { useSessionsStore } from "../../stores/sessions";
import { selectTranscript, useTranscriptStore } from "../../stores/transcript";
import { useUiStore } from "../../stores/ui";

/**
 * 上下文使用圆环：加号旁的小进度环，hover 显示 tokens / 窗口 / 百分比与本轮缓存命中率；
 * 点击展开用量统计抽屉（本轮请求 + 本会话累计明细）。会话无消息时隐藏（新会话的基线占用不展示）。
 */
export function ContextRing() {
	const t = useT();
	const activeSessionId = useSessionsStore((s) => s.activeSessionId);
	const hasMessages = useTranscriptStore((s) => selectTranscript(s, activeSessionId).messages.length > 0);
	const usage = useContextUsage(activeSessionId);
	const stats = useSessionStats(activeSessionId);
	const open = useUiStore((s) => s.statsPanelOpen);
	const toggle = useUiStore((s) => s.toggleStatsPanel);

	if (!usage || usage.percent == null || !hasMessages) return null;

	const pct = Math.max(0, Math.min(100, usage.percent));
	const color = pct < 60 ? "stroke-ink-faint" : pct < 85 ? "stroke-amber-500" : "stroke-red-500";
	const hit = lastRequestCacheHitRate(stats?.lastRequest);
	const r = 7;
	const c = 2 * Math.PI * r;

	return (
		<button
			type="button"
			onClick={toggle}
			aria-label={t("stats.open")}
			aria-pressed={open}
			data-stats-toggle=""
			className={`group relative flex h-7 w-7 items-center justify-center rounded-lg transition-colors hover:bg-hover ${
				open ? "bg-hover" : ""
			}`}
		>
			<svg width="17" height="17" viewBox="0 0 20 20" className="-rotate-90" role="img" aria-hidden>
				<circle cx="10" cy="10" r={r} className="fill-none stroke-border" strokeWidth="2.5" />
				<circle
					cx="10"
					cy="10"
					r={r}
					className={`fill-none ${color} transition-colors`}
					strokeWidth="2.5"
					strokeLinecap="round"
					strokeDasharray={`${(pct / 100) * c} ${c}`}
				/>
			</svg>
			<div className="pointer-events-none absolute right-0 bottom-full z-10 mb-1.5 flex flex-col gap-0.5 rounded-md border border-border bg-surface px-2 py-1 text-left whitespace-nowrap text-ui-11 text-ink-2 opacity-0 shadow-pop transition-opacity group-hover:opacity-100">
				<span>
					{t("stats.contextUsage")} {formatTokens(usage.tokens ?? 0)} / {formatTokens(usage.contextWindow)} ·{" "}
					{pct.toFixed(0)}%
				</span>
				{hit != null && (
					<span className="text-ink-dim">
						{t("stats.lastHit")} {hit.toFixed(0)}%
					</span>
				)}
			</div>
		</button>
	);
}

function formatTokens(n: number): string {
	if (n >= 1000) return `${(n / 1000).toFixed(1)}k`;
	return String(n);
}
