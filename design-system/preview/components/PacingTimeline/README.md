# PacingTimeline

节奏导演的时间轴：把一圈里每件事按真实时长排出来，让策划和工程对齐「机器人为什么要停这么久」。

- 每条泳道是一个座位，段落颜色对应：思考（灰）、出牌飞行（`gilt`）、唱牌（`cobalt`）、认领窗口（斜纹，固定 `claim-pass`）、玩家决策（`cinnabar`，`claim-human`）、宣告（`peacock`）、呼吸（`gap-settle`）。
- 所有时长都从 tokens 读取（`bot-think-min/max`、`dur-discard`、`voice-callout`、`claim-pass`、`claim-human`、`gap-settle`），改 token 即改节奏。
- 慢 / 标准 / 快 三档只缩放思考时长与唱牌，不缩放玩家决策窗口。
- 下方「动作记录」就是游戏里的追看记录。

规则全文见「节奏导演」。
