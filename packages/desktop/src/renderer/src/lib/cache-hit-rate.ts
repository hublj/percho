import type { SessionRequestUsage, SessionStats } from "@percho/shared";

/**
 * 缓存命中率：缓存读 ÷（输入 + 缓存读）× 100。
 * 分母只算进入模型的输入侧 token，输出/缓存写不参与。
 * 无任何输入 token 时返回 null（未知，不显示 0%）。
 */
export function cacheHitRate(
	usage: { inputTokens: number; cacheReadTokens: number } | null | undefined,
): number | null {
	if (!usage) return null;
	const total = usage.inputTokens + usage.cacheReadTokens;
	if (total <= 0) return null;
	return (usage.cacheReadTokens / total) * 100;
}

/** 会话累计的命中率（用 SessionStats 的累计字段） */
export function sessionCacheHitRate(stats: SessionStats | null | undefined): number | null {
	if (!stats) return null;
	return cacheHitRate({
		inputTokens: stats.inputTokens,
		cacheReadTokens: stats.cacheReadTokens,
	});
}

/** 最近一次请求的命中率 */
export function lastRequestCacheHitRate(usage: SessionRequestUsage | null | undefined): number | null {
	return cacheHitRate(usage);
}

/** token 数格式化：1234 → 1.2k，1234567 → 1.2M */
export function formatTokens(n: number): string {
	if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`;
	if (n >= 1000) return `${(n / 1000).toFixed(1)}k`;
	return String(Math.round(n));
}

/** 费用格式化：0.12345 → $0.1235（小额保留 4 位，大额 2 位） */
export function formatCost(n: number): string {
	if (!Number.isFinite(n) || n <= 0) return "$0";
	return n >= 1 ? `$${n.toFixed(2)}` : `$${n.toFixed(4)}`;
}

/** 命中率档位：低于 30% 红、30-60% 琥珀、60% 以上正常 */
export function cacheTone(rate: number): "good" | "warn" | "bad" {
	if (rate >= 60) return "good";
	if (rate >= 30) return "warn";
	return "bad";
}
