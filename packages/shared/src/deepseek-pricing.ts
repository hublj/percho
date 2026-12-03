/**
 * DeepSeek 官方计价（元 / 百万 tokens）。
 *
 * 数据来源：https://api-docs.deepseek.com/zh-cn/quick_start/pricing（2026-12 核实）
 * - 空闲时段价格为高峰时段价格的一半
 * - 北京时间周一至周五（不含法定节假日）9:00-12:00、14:00-18:00 为高峰
 * - 其余时段，包括周末及法定节假日全天均为空闲
 * - 缓存写入（cacheWrite）不单独计费
 *
 * 为什么不用 SDK 的 Usage.cost：pi-ai 的 deepseek 目录价是按高峰价折成美元的
 * （Flash input 0.3 USD ≈ 高峰 2 元 ÷ 6.67），空闲时段会把实际花费高估一倍，
 * 且与人民币账单口径不一致。所以费用一律按官方单价在这里重算。
 */

/** 计价档位（官方当前只有两档模型） */
export type DeepSeekTier = "flash" | "pro";

/** 空闲时段单价（元/百万 tokens）；高峰 = 空闲 × 2 */
const TIER_PRICING: Record<DeepSeekTier, { cacheHit: number; miss: number; output: number }> = {
	flash: { cacheHit: 0.02, miss: 1, output: 4 },
	pro: { cacheHit: 0.15, miss: 4.5, output: 13.5 },
};

/** 高峰时段倍率（官方：空闲价为高峰价的一半） */
const PEAK_MULTIPLIER = 2;

/** 北京时间固定偏移（不依赖运行机器时区） */
const TZ_OFFSET_MS = 8 * 60 * 60 * 1000;
const MINUTE_MS = 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

/** 高峰时段（北京时间，左闭右开） */
const PEAK_WINDOWS: readonly [number, number][] = [
	[9, 12],
	[14, 18],
];

/**
 * 法定节假日（北京时间整日，闭区间）：国务院办公厅 2026 年部分节假日安排
 * 国办发明电〔2025〕7号。节假日全天按空闲时段计价。
 */
const HOLIDAY_RANGES_2026: readonly [string, string][] = [
	["2026-01-01", "2026-01-03"], // 元旦
	["2026-02-15", "2026-02-23"], // 春节
	["2026-04-04", "2026-04-06"], // 清明节
	["2026-05-01", "2026-05-05"], // 劳动节
	["2026-06-19", "2026-06-21"], // 端午节
	["2026-09-25", "2026-09-27"], // 中秋节
	["2026-10-01", "2026-10-07"], // 国庆节
];

/**
 * 调休补班日（周末但上班）：按工作日判峰谷。
 * 官方原文只说「周末全天空闲」，但这几天法律上是工作日，计费系统按工作日走，
 * 与账单对账一致。要改回纯周末口径，把这里清空即可。
 */
const MAKEUP_WORKDAYS: ReadonlySet<string> = new Set([
	"2026-01-04",
	"2026-02-14",
	"2026-02-28",
	"2026-05-09",
	"2026-09-20",
	"2026-10-10",
]);

/** 北京时间日历日键 YYYY-MM-DD */
function dayKey(atMs: number): string {
	const d = new Date(atMs + TZ_OFFSET_MS);
	const y = d.getUTCFullYear();
	const m = String(d.getUTCMonth() + 1).padStart(2, "0");
	const day = String(d.getUTCDate()).padStart(2, "0");
	return `${y}-${m}-${day}`;
}

/** 北京时间的星期（0=周日）与小时 */
function beijingClock(atMs: number): { dow: number; hour: number } {
	const d = new Date(atMs + TZ_OFFSET_MS);
	return { dow: d.getUTCDay(), hour: d.getUTCHours() };
}

/** 是否为法定节假日（全天） */
export function isDeepSeekHoliday(atMs: number): boolean {
	const key = dayKey(atMs);
	for (const [start, end] of HOLIDAY_RANGES_2026) {
		if (key >= start && key <= end) return true;
	}
	return false;
}

/** 是否按工作日计价（节假日放假 → false；调休补班 → true；其余看周一到周五） */
export function isDeepSeekWorkday(atMs: number): boolean {
	const key = dayKey(atMs);
	if (MAKEUP_WORKDAYS.has(key)) return true;
	if (isDeepSeekHoliday(atMs)) return false;
	const { dow } = beijingClock(atMs);
	return dow >= 1 && dow <= 5;
}

/** 当前是否高峰时段 */
export function isDeepSeekPeak(atMs: number): boolean {
	if (!isDeepSeekWorkday(atMs)) return false;
	const { hour } = beijingClock(atMs);
	for (const [from, to] of PEAK_WINDOWS) {
		if (hour >= from && hour < to) return true;
	}
	return false;
}

/**
 * 下一次峰会切换的时刻（epoch ms）。
 * 变价都发生在整点，按分钟步进是精确的，不是近似。
 */
export function nextDeepSeekChangeAt(atMs: number): number {
	const current = isDeepSeekPeak(atMs);
	let probe = Math.ceil(atMs / MINUTE_MS) * MINUTE_MS;
	// 8 天内必有切换（最长连续空闲段是长假 + 周末，不会超过 8 天）
	const limit = probe + 8 * DAY_MS;
	while (probe < limit) {
		if (isDeepSeekPeak(probe) !== current) return probe;
		probe += MINUTE_MS;
	}
	return probe;
}

/**
 * 按模型 id 判定计价档位。
 * 官方模型名：deepseek-flash / deepseek-v4-pro；旧名 deepseek-v4-flash 也按 Flash 计费。
 *
 * 必须先确认是 DeepSeek 家族再分档：别的厂商模型名里同样会带 flash/pro
 * （例如 sensenova-6.8-flash-lite），只看 flash 会把它们错按 DeepSeek 价算账。
 * 认不出的模型返回 null，UI 显示 —。
 */
export function deepSeekTierOfModel(modelId: string | null | undefined): DeepSeekTier | null {
	if (!modelId) return null;
	const id = modelId.toLowerCase();
	if (!id.includes("deepseek")) return null;
	if (id.includes("flash")) return "flash";
	if (id.includes("pro")) return "pro";
	return null;
}

/** 单次请求的 token 用量（DeepSeek 口径：input 是缓存未命中部分，cacheRead 是命中部分） */
export interface DeepSeekTokenUsage {
	/** 输入 tokens（缓存未命中） */
	input: number;
	/** 输入 tokens（缓存命中） */
	cacheRead: number;
	/** 输出 tokens */
	output: number;
}

/**
 * 单次请求的人民币花费（元）。按该请求发生时刻的峰谷价计算，
 * 跨时段不会串价。档位未知返回 null。
 */
export function deepSeekCostCny(
	tier: DeepSeekTier | null,
	usage: DeepSeekTokenUsage,
	atMs: number,
): number | null {
	if (!tier) return null;
	const price = TIER_PRICING[tier];
	const multiplier = isDeepSeekPeak(atMs) ? PEAK_MULTIPLIER : 1;
	const million = 1_000_000;
	const cost =
		((usage.input / million) * price.miss +
			(usage.cacheRead / million) * price.cacheHit +
			(usage.output / million) * price.output) *
		multiplier;
	return Number.isFinite(cost) ? cost : null;
}

/** 某档位当前时刻的单价快照（UI 展示「现在单价」用） */
export function deepSeekUnitPrice(
	tier: DeepSeekTier,
	atMs: number,
): { cacheHit: number; miss: number; output: number } {
	const price = TIER_PRICING[tier];
	const multiplier = isDeepSeekPeak(atMs) ? PEAK_MULTIPLIER : 1;
	return {
		cacheHit: price.cacheHit * multiplier,
		miss: price.miss * multiplier,
		output: price.output * multiplier,
	};
}
