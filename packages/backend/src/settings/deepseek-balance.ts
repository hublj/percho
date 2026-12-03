/**
 * DeepSeek 官方账户余额（GET /user/balance）。
 *
 * 文档：https://api-docs.deepseek.com/zh-cn/api/get-user-balance
 * 返回的是官方人民币/美元余额，含赠金与充值拆分——不估算、不自算，直接取。
 *
 * 照 settings/quota.ts 的模式：凭据经 runtime.getAuth 解析（凭据不出主进程），
 * 结果做短 TTL 缓存，renderer 沙箱不直连网络。
 */
import type { ModelRuntime } from "@earendil-works/pi-coding-agent";
import type { DeepSeekBalance, DeepSeekBalanceInfo } from "@percho/shared";
import { upstreamHeaders } from "./upstream-models";

/** DeepSeek 官方 provider id（pi-ai 内置目录 data/deepseek.json） */
export const DEEPSEEK_PROVIDER = "deepseek";
/** 官方端点；baseUrl 为官方域名时才查余额（中转站没有这个接口） */
const OFFICIAL_BASE_URL = "https://api.deepseek.com";
const OFFICIAL_HOST = "api.deepseek.com";
/** 余额变动不频繁，5 分钟 TTL 与套餐额度一致 */
const BALANCE_TTL_MS = 300_000;
const REQUEST_TIMEOUT_MS = 10_000;

/** 官方返回的原始结构（金额是字符串，别当数字用） */
interface RawBalanceResponse {
	is_available?: boolean;
	balance_infos?: {
		currency?: string;
		total_balance?: string;
		granted_balance?: string;
		topped_up_balance?: string;
	}[];
}

/** 金额字符串 → 数字（官方给 "110.00"，解析不出来就是 null，不瞎猜） */
function toAmount(value: string | undefined): number | null {
	if (typeof value !== "string") return null;
	const n = Number.parseFloat(value);
	return Number.isFinite(n) ? n : null;
}

export interface DeepSeekBalanceService {
	/**
	 * 账户余额（全局，非会话级）。5 分钟 TTL。
	 * 无 key → null（UI 隐藏余额块）；非官方 baseUrl → 带 error 的空壳；网络失败 → 带 error。
	 */
	get(baseUrl?: string | null): Promise<DeepSeekBalance | null>;
}

export function makeDeepSeekBalanceService(getRuntime: () => Promise<ModelRuntime>): DeepSeekBalanceService {
	let cache: { at: number; key: string; data: DeepSeekBalance } | null = null;

	return {
		async get(baseUrl?: string | null): Promise<DeepSeekBalance | null> {
			const now = Date.now();
			const cacheKey = baseUrl ?? "";
			if (cache && cache.key === cacheKey && now - cache.at < BALANCE_TTL_MS) return cache.data;

			let credential: string | undefined;
			try {
				const runtime = await getRuntime();
				const auth = await runtime.getAuth(DEEPSEEK_PROVIDER);
				credential = auth?.auth.apiKey;
			} catch {
				credential = undefined;
			}
			// 没配 DeepSeek 凭据：不是错误，就是「没这个账户」
			if (!credential) return null;

			const host = baseUrl ? safeHost(baseUrl) : OFFICIAL_HOST;
			if (host !== OFFICIAL_HOST) {
				const data: DeepSeekBalance = {
					isAvailable: false,
					infos: [],
					updatedAt: now,
					error: "非官方端点，无余额接口",
				};
				cache = { at: now, key: cacheKey, data };
				return data;
			}

			try {
				const controller = new AbortController();
				const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
				let res: Response;
				try {
					// 认证头复用 settings/upstream-models 的既有构造（DeepSeek 走 OpenAI 兼容协议）
					const authHeaders = upstreamHeaders("openai-completions", credential);
					res = await fetch(`${OFFICIAL_BASE_URL}/user/balance`, {
						headers: { ...authHeaders, Accept: "application/json" },
						signal: controller.signal,
					});
				} finally {
					clearTimeout(timer);
				}
				if (!res.ok) {
					const data: DeepSeekBalance = {
						isAvailable: false,
						infos: [],
						updatedAt: now,
						error: `HTTP ${res.status}`,
					};
					cache = { at: now, key: cacheKey, data };
					return data;
				}
				const raw = (await res.json()) as RawBalanceResponse;
				const infos: DeepSeekBalanceInfo[] = [];
				for (const info of raw?.balance_infos ?? []) {
					if (!info || typeof info !== "object") continue;
					const currency = info.currency === "USD" ? "USD" : "CNY";
					infos.push({
						currency,
						total: toAmount(info.total_balance),
						granted: toAmount(info.granted_balance),
						toppedUp: toAmount(info.topped_up_balance),
					});
				}
				const data: DeepSeekBalance = {
					isAvailable: raw?.is_available === true,
					infos,
					updatedAt: now,
				};
				cache = { at: now, key: cacheKey, data };
				return data;
			} catch (e) {
				const message = e instanceof Error ? e.message : String(e);
				const data: DeepSeekBalance = { isAvailable: false, infos: [], updatedAt: now, error: message };
				// 失败不缓存：下次点开还能再试
				return data;
			}
		},
	};
}

/** 取 baseUrl 的 host（解析失败返回空串） */
function safeHost(baseUrl: string): string {
	try {
		return new URL(baseUrl).host.toLowerCase();
	} catch {
		return "";
	}
}
