import {
	deepSeekCostCny,
	deepSeekTierOfModel,
	deepSeekUnitPrice,
	isDeepSeekHoliday,
	isDeepSeekPeak,
	isDeepSeekWorkday,
	nextDeepSeekChangeAt,
} from "@percho/shared";
import { describe, expect, it } from "vitest";

/** 北京时间 → epoch ms（不依赖测试机器时区） */
function bj(year: number, month: number, day: number, hour = 0, minute = 0): number {
	return Date.UTC(year, month - 1, day, hour - 8, minute);
}

describe("高峰/空闲判定（官方规则：周一至周五 9-12、14-18 为高峰）", () => {
	// 2026-12-04 是周五
	it("工作日高峰区间内为高峰", () => {
		expect(isDeepSeekPeak(bj(2026, 12, 4, 9, 0))).toBe(true);
		expect(isDeepSeekPeak(bj(2026, 12, 4, 10, 30))).toBe(true);
		expect(isDeepSeekPeak(bj(2026, 12, 4, 14, 0))).toBe(true);
		expect(isDeepSeekPeak(bj(2026, 12, 4, 17, 59))).toBe(true);
	});

	it("工作日高峰区间外为空闲", () => {
		expect(isDeepSeekPeak(bj(2026, 12, 4, 8, 59))).toBe(false);
		// 12:00 整属于空闲（左闭右开）
		expect(isDeepSeekPeak(bj(2026, 12, 4, 12, 0))).toBe(false);
		expect(isDeepSeekPeak(bj(2026, 12, 4, 13, 59))).toBe(false);
		// 18:00 整转空闲
		expect(isDeepSeekPeak(bj(2026, 12, 4, 18, 0))).toBe(false);
		expect(isDeepSeekPeak(bj(2026, 12, 4, 23, 30))).toBe(false);
	});

	it("周末全天空闲", () => {
		expect(isDeepSeekPeak(bj(2026, 12, 5, 10, 0))).toBe(false); // 周六
		expect(isDeepSeekPeak(bj(2026, 12, 6, 10, 0))).toBe(false); // 周日
	});

	it("法定节假日全天空闲", () => {
		expect(isDeepSeekHoliday(bj(2026, 10, 1, 10, 0))).toBe(true); // 国庆（周四）
		expect(isDeepSeekPeak(bj(2026, 10, 1, 10, 0))).toBe(false);
		expect(isDeepSeekPeak(bj(2026, 1, 1, 10, 0))).toBe(false); // 元旦（周四）
		expect(isDeepSeekPeak(bj(2026, 2, 18, 10, 0))).toBe(false); // 春节区间内（周三）
	});

	it("调休补班日按工作日算（官方字面是周末，但计费跟工作日走）", () => {
		// 2026-10-10 周六上班
		expect(isDeepSeekWorkday(bj(2026, 10, 10, 10, 0))).toBe(true);
		expect(isDeepSeekPeak(bj(2026, 10, 10, 10, 0))).toBe(true);
		// 2026-01-04 周日上班
		expect(isDeepSeekPeak(bj(2026, 1, 4, 10, 0))).toBe(true);
	});
});

describe("下次变价时刻", () => {
	it("早上 8:59 → 09:00 转高峰", () => {
		expect(nextDeepSeekChangeAt(bj(2026, 12, 4, 8, 59))).toBe(bj(2026, 12, 4, 9, 0));
	});

	it("高峰中 10:00 → 12:00 转空闲", () => {
		expect(nextDeepSeekChangeAt(bj(2026, 12, 4, 10, 0))).toBe(bj(2026, 12, 4, 12, 0));
	});

	it("午休 12:30 → 14:00 转高峰", () => {
		expect(nextDeepSeekChangeAt(bj(2026, 12, 4, 12, 30))).toBe(bj(2026, 12, 4, 14, 0));
	});

	it("周五 18:30 → 下周一 09:00（周末全天空闲）", () => {
		expect(nextDeepSeekChangeAt(bj(2026, 12, 4, 18, 30))).toBe(bj(2026, 12, 7, 9, 0));
	});

	it("国庆假期中 → 节后首个工作日 09:00", () => {
		// 2026-10-01 起放假到 10-07，10-08 是周四（工作日）
		expect(nextDeepSeekChangeAt(bj(2026, 10, 3, 10, 0))).toBe(bj(2026, 10, 8, 9, 0));
	});
});

describe("人民币计价（官方单价，元 / 百万 tokens）", () => {
	const million = 1_000_000;

	it("Flash 空闲：未命中 1 元 / 命中 0.02 元 / 输出 4 元", () => {
		const idle = bj(2026, 12, 5, 10, 0); // 周六
		expect(deepSeekCostCny("flash", { input: million, cacheRead: 0, output: 0 }, idle)).toBeCloseTo(1, 6);
		expect(deepSeekCostCny("flash", { input: 0, cacheRead: million, output: 0 }, idle)).toBeCloseTo(0.02, 6);
		expect(deepSeekCostCny("flash", { input: 0, cacheRead: 0, output: million }, idle)).toBeCloseTo(4, 6);
	});

	it("Flash 高峰为空闲的两倍", () => {
		const peak = bj(2026, 12, 4, 10, 0); // 周五上午
		expect(deepSeekCostCny("flash", { input: million, cacheRead: 0, output: 0 }, peak)).toBeCloseTo(2, 6);
		expect(deepSeekCostCny("flash", { input: 0, cacheRead: 0, output: million }, peak)).toBeCloseTo(8, 6);
	});

	it("Pro 单价对齐官方表", () => {
		const peak = bj(2026, 12, 4, 10, 0);
		const idle = bj(2026, 12, 5, 10, 0);
		expect(deepSeekCostCny("pro", { input: million, cacheRead: 0, output: 0 }, peak)).toBeCloseTo(9, 6);
		expect(deepSeekCostCny("pro", { input: 0, cacheRead: 0, output: million }, peak)).toBeCloseTo(27, 6);
		expect(deepSeekCostCny("pro", { input: million, cacheRead: 0, output: 0 }, idle)).toBeCloseTo(4.5, 6);
		expect(deepSeekCostCny("pro", { input: 0, cacheRead: 0, output: million }, idle)).toBeCloseTo(13.5, 6);
	});

	it("三部分相加，缓存写不计费（官方不收缓存写费）", () => {
		const idle = bj(2026, 12, 5, 10, 0);
		const cost = deepSeekCostCny("flash", { input: 500_000, cacheRead: 500_000, output: 250_000 }, idle);
		// 0.5×1 + 0.5×0.02 + 0.25×4 = 0.5 + 0.01 + 1 = 1.51
		expect(cost).toBeCloseTo(1.51, 6);
	});

	it("档位未知返回 null（不猜价格）", () => {
		expect(
			deepSeekCostCny(null, { input: million, cacheRead: 0, output: 0 }, bj(2026, 12, 4, 10, 0)),
		).toBeNull();
	});
});

describe("模型档位识别", () => {
	it("按官方模型名判定", () => {
		expect(deepSeekTierOfModel("deepseek-flash")).toBe("flash");
		expect(deepSeekTierOfModel("deepseek-v4-pro")).toBe("pro");
		expect(deepSeekTierOfModel("deepseek-v4-flash")).toBe("flash");
	});

	it("认不出的模型返回 null", () => {
		expect(deepSeekTierOfModel("gpt-4o")).toBeNull();
		expect(deepSeekTierOfModel(null)).toBeNull();
		expect(deepSeekTierOfModel("")).toBeNull();
	});

	it("别的厂商模型名带 flash/pro 不能被错认成 DeepSeek（会算错钱）", () => {
		// 本机实际配置过的中转模型
		expect(deepSeekTierOfModel("sensenova-6.8-flash-lite")).toBeNull();
		expect(deepSeekTierOfModel("qwen3-pro")).toBeNull();
		expect(deepSeekTierOfModel("gpt-4.1-flash")).toBeNull();
	});
});

describe("当前单价快照", () => {
	it("高峰时空闲价翻倍", () => {
		expect(deepSeekUnitPrice("flash", bj(2026, 12, 4, 10, 0))).toEqual({
			cacheHit: 0.04,
			miss: 2,
			output: 8,
		});
		expect(deepSeekUnitPrice("flash", bj(2026, 12, 5, 10, 0))).toEqual({
			cacheHit: 0.02,
			miss: 1,
			output: 4,
		});
	});
});
