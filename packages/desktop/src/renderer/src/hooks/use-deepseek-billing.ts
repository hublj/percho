import type { DeepSeekBilling } from "@percho/shared";
import { LOCAL_ENVIRONMENT } from "@percho/shared";
import { useCallback, useEffect, useRef, useState } from "react";
import { getExecutionApi } from "../environment-api";

/** 余额兜底刷新间隔（后端另有 5 分钟 TTL，这里只防长时间挂着不更新） */
const REFRESH_MS = 300_000;
/** 倒计时 tick 间隔（变价发生在整点，秒级足够） */
const TICK_MS = 1000;

export interface DeepSeekBillingState {
	/** 余额 + 时段；请求失败或未配置 DeepSeek key 时 balance 为 null */
	billing: DeepSeekBilling | null;
	/** 距下次变价的毫秒数（已变价时重新拉取，此处按 0 处理） */
	untilChangeMs: number;
}

/**
 * DeepSeek 账户余额与计价时段。
 * 余额走后端（官方 /user/balance 直取，renderer 不碰 key、不直连网络）；
 * 倒计时在本地按秒跳，跨过切换点自动重新拉一次（时段真相仍由服务端给）。
 * sessionId 为 null（新会话页）时按本地环境查——余额是账户级的，与具体会话无关。
 */
export function useDeepSeekBilling(sessionId: string | null): DeepSeekBillingState {
	const [billing, setBilling] = useState<DeepSeekBilling | null>(null);
	const [now, setNow] = useState(() => Date.now());
	// 取消标志：切换参考环境后旧请求的迟到回写不再生效
	const generationRef = useRef(0);

	const reference = sessionId ?? LOCAL_ENVIRONMENT;

	const refresh = useCallback(async () => {
		generationRef.current += 1;
		const generation = generationRef.current;
		try {
			const next = await getExecutionApi(reference).getDeepSeekBilling();
			if (generation === generationRef.current) setBilling(next);
		} catch {
			if (generation === generationRef.current) setBilling(null);
		}
	}, [reference]);

	useEffect(() => {
		void refresh();
		return () => {
			generationRef.current += 1;
		};
	}, [refresh]);

	// 定时兜底刷新
	useEffect(() => {
		const timer = setInterval(() => void refresh(), REFRESH_MS);
		return () => clearInterval(timer);
	}, [refresh]);

	// 秒级 tick：只推进本地时钟，不发请求
	useEffect(() => {
		const timer = setInterval(() => setNow(Date.now()), TICK_MS);
		return () => clearInterval(timer);
	}, []);

	// 跨过切换点：重新拉一次，让服务端给出新的时段与下一次切换时刻
	const nextChangeAt = billing?.nextChangeAt ?? 0;
	useEffect(() => {
		if (!nextChangeAt) return;
		if (now < nextChangeAt) return;
		void refresh();
	}, [now, nextChangeAt, refresh]);

	return {
		billing,
		untilChangeMs: nextChangeAt > 0 ? Math.max(0, nextChangeAt - now) : 0,
	};
}
