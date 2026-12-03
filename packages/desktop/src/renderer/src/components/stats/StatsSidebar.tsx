import type { ContextUsageInfo, DeepSeekBilling } from "@percho/shared";
import { deepSeekUnitPrice } from "@percho/shared";
import { useRef } from "react";
import { useContextUsage } from "../../hooks/use-context-usage";
import { useDeepSeekBilling } from "../../hooks/use-deepseek-billing";
import { useSessionStats } from "../../hooks/use-session-stats";
import { useT } from "../../i18n";
import {
	cacheTone,
	formatCost,
	formatTokens,
	lastRequestCacheHitRate,
	sessionCacheHitRate,
} from "../../lib/cache-hit-rate";
import { formatBalance, formatCny, formatCountdown } from "../../lib/deepseek-billing";
import { useExitPresence } from "../../lib/use-exit-presence";
import { useSessionsStore } from "../../stores/sessions";
import { useUiStore } from "../../stores/ui";
import { CloseIcon } from "../icons";

/** 右侧用量统计抽屉：账户余额 + 计价时段 + 本轮请求 + 本会话累计。 */
export function StatsSidebar() {
	const open = useUiStore((s) => s.statsPanelOpen);
	const sessionId = useSessionsStore((s) => s.activeSessionId);
	const ref = useRef<HTMLElement>(null);
	const present = useExitPresence(open, ref, "transform");
	// 会话切换时重建内容树（draft = 未落盘的新会话）
	const contentKey = sessionId ?? "draft";

	return (
		<aside ref={ref} className={`stats-sidebar${open ? " open" : ""}`} aria-hidden={!open} inert={!open}>
			{present && <StatsSidebarContent key={contentKey} sessionId={sessionId} />}
		</aside>
	);
}

function StatsSidebarContent({ sessionId }: { sessionId: string | null }) {
	const t = useT();
	const stats = useSessionStats(sessionId);
	const ctx = useContextUsage(sessionId);
	const { billing, untilChangeMs } = useDeepSeekBilling(sessionId);
	const setOpen = useUiStore((s) => s.setStatsPanelOpen);

	return (
		<div className="diff-sidebar-in">
			<div className="diff-side-head">
				<span className="diff-side-title">{t("stats.title")}</span>
				<div className="flex-1" />
				<button
					type="button"
					onClick={() => setOpen(false)}
					aria-label={t("stats.close")}
					className="rounded-md p-1 text-ink-dim transition-colors hover:bg-hover hover:text-ink"
				>
					<CloseIcon size={16} />
				</button>
			</div>
			<div className="min-h-0 flex-1 overflow-y-auto px-3.5 pb-4">
				<BillingBlock
					billing={billing}
					untilChangeMs={untilChangeMs}
					tier={stats?.lastRequest?.tier ?? null}
				/>
				<ContextBlock usage={ctx} />
				<RateBlock
					title={t("stats.lastTurn")}
					rate={lastRequestCacheHitRate(stats?.lastRequest)}
					prefix={undefined}
					usage={stats?.lastRequest ?? null}
					empty={t("stats.empty")}
					cacheWriteSupported={stats?.cacheWriteSupported ?? false}
					cny={stats?.lastRequest?.costCny ?? null}
					cnyLabel={t("stats.costTurn")}
				/>
				<RateBlock
					title={t("stats.session")}
					rate={sessionCacheHitRate(stats)}
					prefix={t("stats.total")}
					usage={
						stats
							? {
									inputTokens: stats.inputTokens,
									outputTokens: stats.outputTokens,
									cacheReadTokens: stats.cacheReadTokens,
									cacheWriteTokens: stats.cacheWriteTokens,
									cost: stats.cost,
								}
							: null
					}
					empty={t("stats.empty")}
					cacheWriteSupported={stats?.cacheWriteSupported ?? false}
					requestCount={stats?.requestCount}
					userTurns={stats?.userTurns}
					cny={stats?.costCny ?? null}
					cnyLabel={t("stats.costSession")}
					cnyPartial={stats ? !stats.costCnyComplete : false}
				/>
				<p className="mt-3 text-ui-11 leading-relaxed text-ink-faint">{t("stats.formulaHint")}</p>
			</div>
		</div>
	);
}

/** 账户余额（官方 /user/balance 直取）+ 当前峰谷时段 + 下次变价倒计时 + 当前单价 */
function BillingBlock({
	billing,
	untilChangeMs,
	tier,
}: {
	billing: DeepSeekBilling | null;
	untilChangeMs: number;
	tier: "flash" | "pro" | null;
}) {
	const t = useT();
	const balance = billing?.balance ?? null;
	// 官方可能同时给 CNY/USD；优先人民币（充值就是人民币）
	const info = balance?.infos.find((i) => i.currency === "CNY") ?? balance?.infos[0] ?? null;
	const peak = billing?.peak ?? false;
	const badge = peak ? "bg-amber-500/15 text-amber-700" : "bg-emerald-500/15 text-emerald-700";
	const unit = tier ? deepSeekUnitPrice(tier, Date.now()) : null;

	return (
		<section className="mt-3 rounded-xl border border-border bg-surface p-3">
			<div className="flex items-baseline justify-between gap-2">
				<span className="text-ui-11 font-medium text-ink-2">{t("stats.balance")}</span>
				{billing && (
					<span className={`rounded-md px-1.5 py-0.5 text-ui-11 font-medium ${badge}`}>
						{peak ? t("stats.periodPeak") : t("stats.periodOffPeak")}
					</span>
				)}
			</div>

			{billing == null ? (
				<div className="mt-2 text-ui-11 text-ink-faint">{t("stats.balanceMissing")}</div>
			) : balance?.error ? (
				<div className="mt-2 text-ui-11 text-ink-faint">
					{t("stats.balanceError")} · {balance.error}
				</div>
			) : info ? (
				<>
					<div className="mt-1.5 flex items-baseline gap-1.5">
						<span className="text-2xl font-semibold tabular-nums text-ink">
							{formatBalance(info.total, info.currency)}
						</span>
						<span className="text-ui-11 text-ink-faint">{t("stats.totalBalance")}</span>
					</div>
					<dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1.5">
						<StatRow label={t("stats.toppedUp")} value={formatBalance(info.toppedUp, info.currency)} />
						<StatRow label={t("stats.granted")} value={formatBalance(info.granted, info.currency)} />
					</dl>
				</>
			) : (
				<div className="mt-2 text-ui-11 text-ink-faint">{t("stats.balanceError")}</div>
			)}

			{billing && (
				<div className="mt-2 border-t border-border pt-2">
					<div className="flex items-baseline justify-between gap-2 text-ui-11">
						<span className="text-ink-faint">{t("stats.nextChange")}</span>
						<span className="tabular-nums text-ink-2">
							{formatCountdown(untilChangeMs)} → {peak ? t("stats.periodOffPeak") : t("stats.periodPeak")}
						</span>
					</div>
					{unit && (
						<dl className="mt-1.5 grid grid-cols-3 gap-x-2 gap-y-1">
							<StatRow label={t("stats.cacheRead")} value={`¥${unit.cacheHit}`} />
							<StatRow label={t("stats.input")} value={`¥${unit.miss}`} />
							<StatRow label={t("stats.output")} value={`¥${unit.output}`} />
						</dl>
					)}
				</div>
			)}
		</section>
	);
}

function RateBlock({
	title,
	rate,
	prefix,
	usage,
	empty,
	cacheWriteSupported = true,
	requestCount,
	userTurns,
	cny,
	cnyLabel,
	cnyPartial = false,
}: {
	title: string;
	/** null = 没有可计算的输入 token */
	rate: number | null;
	/** 明细里的金额前缀（累计用「累计」，本轮不显示） */
	prefix: string | undefined;
	/** 只取展示需要的 token/费用字段：本轮传 SessionRequestUsage，累计传 SessionStats 的同名子集 */
	usage: {
		inputTokens: number;
		outputTokens: number;
		cacheReadTokens: number;
		cacheWriteTokens: number;
		cost: number;
	} | null;
	empty: string;
	/** 上游是否提供 cacheWrite（false 时显示「—」，避免误读成 0） */
	cacheWriteSupported?: boolean;
	/** 请求轮次（只有累计块传） */
	requestCount?: number;
	/** 用户消息数（只有累计块传） */
	userTurns?: number;
	/** 人民币花费（按官方单价，逐条按各自时刻计价） */
	cny?: number | null;
	/** 花费行的标签（本轮 / 本会话） */
	cnyLabel?: string;
	/** 有请求无法定价（实际花费更高） */
	cnyPartial?: boolean;
}) {
	const t = useT();
	const tone = rate == null ? null : cacheTone(rate);
	const color = tone === "bad" ? "text-red-600" : tone === "warn" ? "text-amber-600" : "text-ink";
	const bar = tone === "bad" ? "bg-red-500" : tone === "warn" ? "bg-amber-500" : "bg-ink-dim";
	const pct = rate == null ? 0 : Math.max(0, Math.min(100, rate));

	return (
		<section className="mt-3 rounded-xl border border-border bg-surface p-3">
			<div className="text-ui-11 font-medium text-ink-2">{title}</div>
			{rate == null || !usage ? (
				<div className="mt-2 text-ui-11 text-ink-faint">{empty}</div>
			) : (
				<>
					<div className="mt-1.5 flex items-baseline gap-1.5">
						<span className={`text-2xl font-semibold tabular-nums ${color}`}>{pct.toFixed(1)}%</span>
						<span className="text-ui-11 text-ink-faint">{t("stats.cacheHit")}</span>
					</div>
					<div className="mt-2 h-1.5 overflow-hidden rounded-full bg-border">
						<div className={`h-full rounded-full transition-all ${bar}`} style={{ width: `${pct}%` }} />
					</div>
					<dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-1.5">
						<StatRow label={t("stats.input")} value={formatTokens(usage.inputTokens)} />
						<StatRow label={t("stats.output")} value={formatTokens(usage.outputTokens)} />
						<StatRow label={t("stats.cacheRead")} value={formatTokens(usage.cacheReadTokens)} />
						<StatRow
							label={t("stats.cacheWrite")}
							value={cacheWriteSupported ? formatTokens(usage.cacheWriteTokens) : t("stats.unavailable")}
						/>
						<StatRow
							label={cnyLabel ?? t("stats.cost")}
							value={cny == null ? t("stats.costNotPriced") : formatCny(cny)}
						/>
						<StatRow
							label={prefix ? `${prefix}${t("stats.cost")}` : t("stats.cost")}
							value={usage.cost > 0 ? formatCost(usage.cost) : t("stats.unavailable")}
						/>
						{userTurns != null && <StatRow label={t("stats.myTurns")} value={String(userTurns)} />}
						{requestCount != null && (
							<StatRow label={t("stats.modelRequests")} value={String(requestCount)} />
						)}
					</dl>
					{cnyPartial && (
						<p className="mt-1.5 text-ui-11 leading-relaxed text-amber-600">{t("stats.costPartial")}</p>
					)}
				</>
			)}
		</section>
	);
}

function StatRow({ label, value }: { label: string; value: string }) {
	return (
		<div className="flex items-baseline justify-between gap-2 text-ui-11">
			<dt className="text-ink-faint">{label}</dt>
			<dd className="tabular-nums text-ink-2">{value}</dd>
		</div>
	);
}

function ContextBlock({ usage }: { usage: ContextUsageInfo | null }) {
	const t = useT();
	const pct = usage?.percent == null ? null : Math.max(0, Math.min(100, usage.percent));
	const bar = pct == null ? "bg-ink-dim" : pct < 60 ? "bg-ink-dim" : pct < 85 ? "bg-amber-500" : "bg-red-500";

	return (
		<section className="mt-3 rounded-xl border border-border bg-surface p-3">
			<div className="text-ui-11 font-medium text-ink-2">{t("stats.contextUsage")}</div>
			{usage == null || pct == null ? (
				<div className="mt-2 text-ui-11 text-ink-faint">{t("stats.empty")}</div>
			) : (
				<>
					<div className="mt-1.5 flex items-baseline gap-1.5">
						<span className="text-2xl font-semibold tabular-nums text-ink">{pct.toFixed(0)}%</span>
						<span className="text-ui-11 text-ink-faint">
							{formatTokens(usage.tokens ?? 0)} / {formatTokens(usage.contextWindow)}
						</span>
					</div>
					<div className="mt-2 h-1.5 overflow-hidden rounded-full bg-border">
						<div className={`h-full rounded-full transition-all ${bar}`} style={{ width: `${pct}%` }} />
					</div>
				</>
			)}
		</section>
	);
}
