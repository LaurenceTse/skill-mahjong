# SkillCard

技能牌签：展示本局抽到的一条技能，信息层级固定为 印章 → 编号 → 技能名 → 一句话规则 → 细则。

- 底 `surface-1`，边 `hairline`，四角金色回纹（`gilt`），圆角 `radius-md`。
- 印章用该技能组的 `seal-1` … `seal-7`，内写罗马数字，字色 `on-fill`。
- 技能名 `skill-name`（display 字体），规则 `rule`，细则 `body` + `ink-muted`，默认折叠。
- 细则保留原文换行（`white-space: pre-line`），结算公式整行显示，不要截断。
- 抽技能时牌签在月洞窗内滚动；停下时印章最后盖上，带 `hitstop-peng`。

调用方提供：技能编号、组、名、规则、可选细则。数据源是项目的 `skills.js`（50 条，7 组）。
