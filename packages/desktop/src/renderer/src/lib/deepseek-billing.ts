/**
 * DeepSeek 计费展示的格式化：人民币金额与倒计时。
 * 金额按量级选精度——一次请求常常只有几分钱，固定两位会全显示成 ¥0.00。
 */

/** 人民币金额：0.0032 → ¥0.0032，0.123 → ¥0.123，12.34 → ¥12.34 */
export function formatCny(n: number | null | undefined): string {
	if (n == null || !Number.isFinite(n)) return "—";
	if (n <= 0) return "¥0";
	if (n < 0.01) {
		const text = n.toFixed(4);
		// 小到四舍五入成 0 时别撒谎说免费
		return Number.parseFloat(text) === 0 ? "<¥0.0001" : `¥${text}`;
	}
	if (n < 1) return `¥${n.toFixed(3)}`;
	return `¥${n.toFixed(2)}`;
}

/** 余额金额：保留两位（官方给两位小数） */
export function formatBalance(n: number | null | undefined, currency: "CNY" | "USD"): string {
	if (n == null || !Number.isFinite(n)) return "—";
	return currency === "USD" ? `$${n.toFixed(2)}` : `¥${n.toFixed(2)}`;
}

/** 倒计时：3661000 → "1小时1分"，65000 → "1分5秒" */
export function formatCountdown(ms: number): string {
	if (!Number.isFinite(ms) || ms <= 0) return "—";
	const total = Math.floor(ms / 1000);
	const hours = Math.floor(total / 3600);
	const minutes = Math.floor((total % 3600) / 60);
	const seconds = total % 60;
	if (hours > 0) return `${hours}小时${minutes}分`;
	if (minutes > 0) return `${minutes}分${seconds}秒`;
	return `${seconds}秒`;
}
