# Agent bootstrap（随包种子）

Percho 首次启动时，main 进程会把本目录复制进 `<PI_CODING_AGENT_DIR>`。
这是新机器装完 Percho 后 agent 目录的唯一来源——没有它，`<agent-dir>` 是空的
（没有 SYSTEM.md 全局系统提示词、没有 agents/ 子代理定义、没有 npm/package.json
扩展声明），agent 起不来。

## 结构

```
agent-bootstrap/
├── SYSTEM.md        # 全局系统提示词（pi 用「替换默认系统提示词」的方式加载）
├── agents/
│   ├── xueer.md          # 子代理：动手实现（可读写、可跑命令）
│   └── xueer-check.md    # 子代理：只读核查（excludeTools: edit, write）
├── package.json      # 声明 pi-subagents 扩展，pi 启动时走 npm 安装扩展本体
└── README.md         # 本文件
```

## 注入规则（幂等，见 src/main/agent-bootstrap.ts）

| 情况 | 行为 |
|---|---|
| 目标文件不存在 | 复制 |
| 目标文件已存在 | 跳过（用户改过的不碰） |
| 目标缺失，但同目录有 `<文件名>.disabled` | 跳过（用户显式停用） |
| 本目录缺失（打包丢了资源） | 什么都不做，只记日志 |

稳定版启动时按应用版本判断是否已跑过种子（`<agent-dir>/.percho-agent-seed.json` 记 `appVersion`）；
dev 态每次启动都跑一遍，方便改种子立即生效。

## 为什么扩展本体不进这里

`package.json` 只声明 `dependencies`。`pi-subagents` 是 pi 的 npm 扩展，由 pi 在安装扩展时
从 npm 拉取（与既有 `settings.json` 的 `packages` 机制一致）。所以本目录只放纯文本，
不含 `node_modules`，随包体积为零增量。
