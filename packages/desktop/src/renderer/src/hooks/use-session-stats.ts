import type { SessionStats } from "@percho/shared";
import { useCallback, useEffect, useRef, useState } from "react";
import { getExecutionApi } from "../environment-api";

/** 触发刷新的事件类型（流式 delta 类高频事件不刷新） */
const REFRESH_ON: string[] = [
	"message_end",
	"tool_execution_end",
	"turn_end",
	"agent_settled",
	"compaction_end",
	"session_info_changed",
];

/**
 * 会话用量统计（事件驱动刷新）：给定会话 id，返回累计与最近一次请求的 usage。
 * sessionId 为 null（新会话页）时返回 null。
 */
export function useSessionStats(sessionId: string | null): SessionStats | null {
	const [stats, setStats] = useState<SessionStats | null>(null);
	// 轮次计数：切换会话后旧请求的迟到回写不再生效（防闪旧会话数据）
	const roundRef = useRef(0);

	const refresh = useCallback(async () => {
		const round = (roundRef.current += 1);
		if (!sessionId) {
			setStats(null);
			return;
		}
		try {
			const client = getExecutionApi(sessionId);
			const data = await client.getStats({ sessionId });
			if (round === roundRef.current) setStats(data);
		} catch {
			if (round === roundRef.current) setStats(null);
		}
	}, [sessionId]);

	useEffect(() => {
		void refresh();
		return () => {
			roundRef.current += 1;
		};
	}, [refresh]);

	useEffect(() => {
		if (!sessionId) return;
		const stop = getExecutionApi(sessionId).onEvent((payload) => {
			if (payload.sessionId !== sessionId) return;
			if (!REFRESH_ON.includes(payload.event.type)) return;
			void refresh();
		});
		return stop;
	}, [sessionId, refresh]);

	return stats;
}
