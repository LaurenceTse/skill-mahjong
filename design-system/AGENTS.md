# 雀华 · 制作执行手册（给 Agents）

> 一局一技，指尖生花。

这是「技能麻将」手游 UI / 音频 / 手部美术的**唯一执行入口**。视觉稿、前端研发、配音、配乐音效、美甲入库，各条线的 Agent 都从这里开始，按自己的章节执行。规范细节在 `source/`，本文件只写「做什么、按什么做、做到什么算完」。

- 线上可视版（设计系统页面，仅项目成员可见）：https://claude.ai/artifact/YCvJuomcYAq7ceYtcS14om
- 本目录与线上版内容一致，**以本目录为准**；改规范请改 `source/`，再同步到线上版。

---

## 0 · 目录

```
design-system/
├── AGENTS.md              ← 本文件：执行入口
├── build_preview.py       ← 由 tokens.json 生成 tokens.css 与可直接打开的预览
├── source/                ← 规范源文件（唯一真相）
│   ├── README.md          总纲：方向、原则、色彩、字体、纹样、尺寸、文案
│   ├── tokens.json        设计 token（颜色 / 字体 / 间距 / 圆角 / 尺寸 / 阴影 / 时长 / 缓动）
│   ├── 1-motion.md        动效与反馈：吃碰杠胡、被胡、截胡、倍率
│   ├── 2-audio.md         配乐与音效 + 唱牌混音
│   ├── 3-hands.md         写实手部、指甲分层、美甲批量导入管线、首饰、稀有度
│   ├── 4-voices.md        10 位机器人角色语音、每局随机 3 位、唱牌词表、互动矩阵
│   ├── 5-pacing.md        节奏导演：机器人回合节拍、认领窗口、追看、快进
│   └── components/<名>/   每个组件：README.md（规则）+ preview.html（参考实现）
│       └── Tile/tiles.js  全套牌面 SVG 渲染器（38 张 × 3 级细节 × 3 款牌背）
└── preview/               ← build_preview.py 的产物，可直接在浏览器里看
```

**看预览**：

```bash
cd design-system/preview && python3 -m http.server 8761
```

然后打开 `http://localhost:8761/components/Tile/preview.html`（换组件名即可）。浅色主题：`python3 build_preview.py source preview-silk silk`。

**改了 `source/` 之后重建预览**：

```bash
cd design-system && python3 build_preview.py source preview
```

---

## 1 · 所有人都必须遵守的硬规则

1. **方向是极繁主义 Chinoiserie**，不是「中国风」。参照：布莱顿皇家行宫音乐厅、de Gournay 手绘壁纸、卓宁霍姆中国宫、瓷器陈列室、成都酒吧「夜鹃」。满、层、金做结构。详见 `source/README.md §0–1`。
2. **一门一材质**：万 = 朱漆、条 = 翡翠、筒 = 青花瓷、字牌 = 明黄、花牌 = 黑漆。每张牌左上角的象牙数字圆章是识别锚点，不可去掉。
3. **牌背全部一致、上下左右对称**。任何逐张差异 = 信息泄露 = 不合格。
4. **对局横屏**（基准 844 × 390 pt）。竖屏只用于大厅、商店、衣橱。
5. **不泄露信息**：机器人思考时长与手牌无关（均匀随机）；无人可操作时认领窗口固定 400ms。
6. **手是主角**：指甲安全区（横屏底部 40% 高 × 中间 60% 宽）不放常驻 UI；胡·推倒那一帧指甲必须完整、正面、居中。
7. **美甲与首饰只影响外观**，永不影响规则、抽技能概率或结算。
8. **禁用**：古筝、琵琶、二胡、笛子、唢呐、锣鼓、编钟等「一听就是中国风」的音色；灯笼、春节红金、福字、毛笔字排正文；写实或年画式的龙（只允许鎏金装饰性的蛇形龙）。
9. **所有数值来自 token**。不要在稿子或代码里写死颜色、时长、尺寸；缺 token 就先提出来加进 `tokens.json`。
10. **可访问性**：文字对比 ≥ 4.5:1；颜色不单独承担信息（匾额有字、印章有罗马数字）；每个动效都有「减弱动态效果」版本；静音时所有语音有字幕。

---

## 2 · Token 速查

两套主题：`nocturne` 夜鹃（默认，深）、`silk` 素绢（浅）。完整值见 `source/tokens.json`，生成的 CSS 变量见 `preview/tokens.css`（`--<token名>`）。

| 族 | Token |
| --- | --- |
| 底与字 | `surface-0/1/2` `ink` `ink-muted` `hairline` `scrim` |
| 漆与金 | `lacquer` `oxblood` `gilt` `gilt-light` `gilt-dark` `gilt-ink` `gilt-soft` |
| 装饰色 | `cobalt(-ink)` `cinnabar(-ink)` `peacock` `peony` `celadon`；实底文字 `on-fill`，金底文字 `ink-on-gilt` |
| 牌桌 | `felt` `felt-deep` |
| 牌 | `ivory` `ivory-light` `ivory-shade` `tile-red` `tile-green` `tile-blue` `tile-black` `tile-gilt` `back` |
| 事件 | `event-chi` 孔雀 · `event-peng` 钴蓝 · `event-gang` 鎏金 · `event-hu` 朱砂 · `event-lose` |
| 技能 / 阵营 | `seal-1..7`（印里写 Ⅰ–Ⅶ）· `team-a` 蓝 / `team-b` 橙 |
| 稀有度 / 肤色 | `rarity-common/fine/rare/epic/legend` · `skin-1..6` |
| 尺寸 | `tile-hand-w` 52 · `tile-meld-w` 40 · `tile-river-w` 34 · `tile-wall-w` 22 · `tile-depth` 6 |
| 间距 / 圆角 | `space-1..12`（4 为基）· `radius-xs` `radius-tile`(7) `radius-md` `radius-lg` `radius-pill` |
| 阴影 | `shadow-card` `shadow-contact` `glow-gilt` `glow-cinnabar` `spotlight` |
| 时长 | `dur-tap` `dur-discard`(260) `dur-chi/peng/gang/hu/lose/cancel` `hitstop-peng/gang/hu` `beat`(500) |
| 节奏 | `bot-think-min`(600) `bot-think-max`(1200) `voice-callout`(520) `claim-pass`(400) `claim-human`(5000) `gap-settle`(200) `catchup-glow`(2000) |
| 缓动 | `ease-silk` `ease-slam` `ease-spring` `ease-fan` `ease-sink` `ease-flight` |
| 字体 | `display` ZCOOL XiaoWei · `serif` Noto Serif SC · `sans` 苹方 · `numeral` Bodoni Moda；样式 `tile-glyph` `tile-index` `skill-name` `rule` `body` `multiplier` 等 |

---

## 3 · 视觉稿 Agent

**输入**：`source/README.md`、`source/components/*/README.md`、`preview/` 里的参考实现。

### 3.1 交付清单（按优先级）

| # | 交付物 | 规范 | 完成标准 |
| --- | --- | --- | --- |
| V1 | **全套牌面** 34 + 4 花，L1 / L2 / L3 三级 | `components/Tile/README.md`；参考 `tiles.js` | 每张 L3（22pt）下「材质色 + 数字 / 单字」一眼可读；先过 L3 再画 L1 |
| V2 | **牌背** 3 款（四合如意默认、黑漆卷云、彩窗）+ 牌墙尺寸版 | `components/TileBack/README.md` | 镜像对称检查通过；所有牌背张张相同 |
| V3 | **横屏牌桌** | `components/Table/README.md` | 台面暗纹透明度 ≤ 10%；弃牌河是全桌最亮处 |
| V4 | **吃 / 碰 / 杠 / 胡匾额** + 行动按钮 | `components/CallBurst`、`ActionBar` | 四级材质逐级更贵重；按钮是缩小版匾额 |
| V5 | 胡牌 / 被胡 / 截胡 / 倍率 关键帧 | `1-motion.md`、`HuMoment` `LoseVeil` `CancelSeal` `MultiplierStack` | 每个时刻给出起 / 峰 / 收三帧 + 减弱动效版 |
| V6 | 技能牌签、结盟徽记 | `SkillCard` `TeamBadge` | 印章有罗马数字；结盟蓝橙明度拉开 |
| V7 | 写实手部关键帧 + 美甲样式卡 + 商店卡 | `3-hands.md`、`HandCloseup` `NailSwatch` `ShopItem` | 指甲 9 层齐全（见 3-hands §3.2）；胡·推倒帧指甲完整正面 |
| V8 | 两套主题下的全部界面 | `tokens.json` 的 `nocturne` / `silk` | 两套都过对比度检查 |

### 3.2 出图规格

- 牌面：每级出 @2x / @3x 位图图集或矢量，透明底；命名 `tile_<code>_L<1-3>@<n>x.png`，code 用 `w1..w9 t1..t9 d1..d9 E S W N Z F B h1..h4`（与 `tiles.js` 一致）。
- 牌背：`back_<oxblood|lacquer|glass>_L<1-3>@<n>x.png`。
- 匾额：静帧 + 分层源文件（底、框、字、光效分层，供动效使用）。
- 颜色只用 token 值；新增颜色先提 token。

### 3.3 自查

- [ ] 每张牌缩到 22pt 仍可认
- [ ] 牌背水平 / 垂直翻转后与原图一致
- [ ] 无禁用元素（见 §1-8）
- [ ] 夜鹃、素绢两套主题都看过

---

## 4 · 研发 Agent

**输入**：`source/tokens.json`、`preview/tokens.css`、`source/5-pacing.md`、`source/1-motion.md`、各组件 `preview.html`（参考实现，可直接借用逻辑）。

### 4.1 必须实现

| # | 模块 | 规范 | 验收 |
| --- | --- | --- | --- |
| D1 | Token 管线：`tokens.json` → 平台变量（CSS 变量 / 客户端常量），支持两套主题切换 | `build_preview.py` 是参考实现 | 改一个 token，全局生效；无硬编码色值 / 时长 |
| D2 | **节奏导演**：全局事件队列，一次播一件，每件声明最短时长（动画与语音取较长者） | `5-pacing.md §1、§7` | 机器人回合 1.6–2.2s；一圈三家 ≈ 5–6s（标准速） |
| D3 | 认领窗口 | `5-pacing.md §2` | 玩家无操作：固定 `claim-pass` 400ms；玩家可操作：`claim-human` 5s，机器人认领挂起，窗口结束按 胡 > 杠 > 碰 > 吃 结算 |
| D4 | 不泄露信息 | `5-pacing.md §3` | 思考时长在 [600,1200]ms 均匀随机，与手牌无关；10% 随机「悬停」演出 |
| D5 | 追看 | `5-pacing.md §4` | 最后弃牌金光 2s → 细金边；出牌拖尾；动作记录面板；被吃碰的空位印记 |
| D6 | 速度与快进 | `5-pacing.md §5` | 慢 ×1.4 / 标准 / 快 ×0.6；点一下播完当前事件；长按快进到自己；玩家 5s 窗口不受影响 |
| D7 | 多步技能分段 | `5-pacing.md §6` | 量大管饱、吃碰看脸、反复横跳、全程直播、截胡、血战 各按表拆段 |
| D8 | 事件动效与强度阶梯 | `1-motion.md`、`CallBurst` | 吃 < 碰 < 杠 < 胡；顿帧用 `hitstop-*`；同屏只一个匾额 |
| D9 | 语音调度 | `4-voices.md §2–4`、`2-audio.md §6` | 每局抽 3 位（约束见下）；每事件全桌最多一句反应；玩家决策窗口内机器人只唱牌不说台词；字幕气泡 |
| D10 | 牌面渲染 | `Tile/README.md` | 按牌宽自动选 L1（≥46）/ L2（≥30）/ L3；状态：选中上抬 12px、可胡 `glow-gilt`、封牌降饱和 |
| D11 | 手部与美甲 | `3-hands.md §3`、`HandCloseup` | 甲面接口：贴图 + 参数（甲型 / 长度 / 质感 / sheer / 猫眼 / 饰品）；猫眼光带跟陀螺仪 |
| D12 | 可访问性 | `1-motion.md §6` | 系统「减弱动态效果」开启时走降级版本；静音时字幕不丢 |

### 4.2 随机三位角色的算法（必须一致）

1. 候选池 = 全部角色；稀有角色「鹃」以 5% 概率进入候选池。
2. 抽 3 位，两两之间在 {性别, 年龄段, 音高档} 中至少 2 项不同。
3. 与上一局三人组不得完全相同；同一角色连续出场 ≤ 3 局。
4. 座位声像：左家 −30%、对家 0（略远）、右家 +30%。
5. 参考实现：`source/components/VoiceCast/preview.html` 的 `draw()`。

### 4.3 一个机器人回合的标准节拍

```
思考 600–1200（均匀随机，含摸牌）
→ 出牌飞行 260（ease-flight，淡金拖尾，开始唱牌）
→ 唱牌 ~520（落桌，字幕气泡）
→ 认领窗口 400 固定 / 玩家可操作时 5000
→ 呼吸 200（弃牌保持金光）
```

机器人吃碰：**先出声 → 再出匾额（CallBurst）→ 牌移入明牌区 → 呼吸**。网络对战同样走导演，按节拍播放，不按到达时间立刻播放。

---

## 5 · 配音 Agent

**输入**：`source/4-voices.md`（角色设定、词表、互动矩阵、条数预算）、`source/2-audio.md §6`（混音）。

### 5.1 交付

| # | 交付物 | 数量 | 规格 |
| --- | --- | --- | --- |
| A1 | 每位角色的**台词脚本** | ~200 条 / 角色，10 位 ≈ 2000 条 | 按 `4-voices.md §5` 的类别：唱牌 ~90、宣告 ~30、反应 ~40、技能 ~20、其他 ~20 |
| A2 | 「牌官」旁白（男 / 女各一） | 每套：38 张牌名 + 吃碰杠胡宣告 | 中性、只报牌名 |
| A3 | 录音或合成音频 | 同 A1 / A2 | WAV 48kHz / 24bit，单声道；每条首尾留 50ms 静音；响度 −16 LUFS；单条 ≤ 2.5s（超出的只做字幕） |
| A4 | 台词表（CSV） | 1 份 | `persona_id, line_id, category, event, role(actor/target/bystander), tile_code, text, subtitle_zh, duration_ms, file` |

### 5.2 角色（10 位，详见 `4-voices.md §1`）

白露（百乐门歌女）· 沈先生（留洋银行家）· 阿蓉（成都茶馆老板娘）· 老周（退休京剧琴师）· Kiki（非二元调酒师）· 何太（港派阔太太）· 小林（东京古董商）· 陆小姐（女侦探）· 胖哥（火锅店少东家）· 鹃（神秘女主人，稀有 5%）

### 5.3 写词与录制规则

- 唱牌：每张牌每位角色 2–3 种说法（俗称、变体），见 `4-voices.md §3` 词表。机器人只报牌名，不报座位。
- 反应按「发起者 / 被针对者 / 旁观者」分写，触发概率见 `4-voices.md §4`。
- 好笑的是**性格**，不是口音或性别。方言角色只用轻度口音，字幕一律标准中文。
- 唱牌保持干净清晰；反应台词可加轻微「老电台」染色（窄带 EQ + 少量磁带饱和）。
- 录音前所有台词过一次文化与方言审校。
- **授权**：真人录音或声音克隆必须有配音演员的书面授权，写明商业使用与 AI 合成范围。无授权不得交付。

### 5.4 验收

- [ ] 10 位角色互相听得出区别（盲听测试：只听唱牌能分出至少 8 位）
- [ ] 每位角色 38 张牌都有 ≥ 2 种说法
- [ ] 无单条 > 2.5s；响度统一 −16 LUFS
- [ ] 授权文件齐全

---

## 6 · 配乐与音效 Agent

**输入**：`source/2-audio.md`。

- **方向**：1930 年代上海时代曲 / 舞厅爵士 × 今天的 nu-disco、lo-fi house、city pop 合成器。东方感来自五声旋律与和声，不来自乐器。
- **乐器**：弱音小号、单簧管、萨克斯、口哨、黑胶女声哼唱、Rhodes、钢片琴 / 颤音琴、pizzicato 弦乐、立式贝斯 ↔ 合成贝斯、刷子鼓 ↔ 四拍底鼓。禁用清单见 §1-8。
- **结构**：分轨（stems）制作，按游戏状态开关各层；对局 120 BPM，与 `beat`（500ms）对齐。曲目表见 `2-audio.md §3`。
- **事件音效**：见 `2-audio.md §4`，时长与动效 token 一致（`dur-*`）。
- **混音优先级**：玩家自己的事件音效 > 玩家唱牌 > 机器人唱牌 > 机器人反应 > 其他音效 > 配乐。人声出现时配乐侧链压低 8 dB（起 40ms / 收 300ms）；音效比配乐高 6 dB；胡牌大字出现时配乐压低 9 dB。
- **交付**：WAV 48kHz / 24bit stems + 事件音效单文件；循环点标记；音效命名 `sfx_<event>.wav`。

---

## 7 · 美甲导入 Agent

**输入**：`source/3-hands.md §3–4`、`components/NailSwatch`、`components/HandCloseup`。

### 7.1 输入要求

- 单片甲面正视图最佳；整手照片也可，需逐指分割。
- 短边 ≥ 1024px；PNG / JPG / WebP；光线均匀、无强反光。
- **每张图必须有可商用授权**（自有拍摄、委托设计、已购授权）。无授权不入库。

### 7.2 清单格式（manifest.csv）

```
id, file, name, series, shape, length, finish, sheer, cat_eye, rarity, price, source, licence, finger
qh-001, qinghua_01.png, 青花缠枝, 青花, 杏仁, 中, 釉面, 0, no, rare, 680, 自有拍摄, owned,
```

- `shape`：圆形 / 方圆 / 杏仁 / 芭蕾 / 尖形（多个用 `|` 分隔）
- `finish`：镜面 / 果冻 / 釉面 / 珠光 / 金属 / 猫眼 / 磨砂（留空 = 自动判断，人工复核）
- `rarity`：common / fine / rare / epic / legend
- `finger`：十指分色时填 1–10，同一 `id` 写多行

### 7.3 管线

1. 分割：找出甲面，去皮肤与背景 → 透明 PNG
2. 展平：透视校正成正视平面
3. 去光：去掉照片原有高光阴影（游戏会自己加）
4. 套甲型：缩放裁切到甲型模板，留 4% 出血
5. 质感判断：给出 finish / sheer / cat_eye 建议
6. 质检：自动（分辨率、透明边、色溢出）+ 人工（在 HandCloseup 里看「胡·推倒」帧、在 NailSwatch 里看五种甲型对照）
7. 入库：款式条目 + 缩略图 + 商店卡

### 7.4 首季系列

青花 · 百乐门 · 夜鹃 · 牌面 · 果冻裸色（免费）。详见 `3-hands.md §4.4`。

---

## 8 · 协作规则

- **改规范**：只改 `source/`，并在提交说明里写清改了哪条规则；改完运行 `build_preview.py` 重建 `preview/`。
- **规范冲突**：以 `source/` 下更具体的文件为准（组件 README > 章节 md > 总纲 README）；仍冲突就停下来问人，不自行决定。
- **新增 token**：先加进 `tokens.json`（颜色值只用 hex / rgb / rgba 或 `{别名}`），再使用。
- **新增组件**：建 `source/components/<名>/README.md` + `preview.html`，preview 第一行写 `<!-- @dsCard group="…" height=N subtitle="…" -->`；类名不要与字体样式名冲突（`event-call hero skill-name title multiplier score tile-index rule body button caption label seal tile-glyph`）。
- **不确定的事**：设计稿里的手部与美甲是艺术方向示意，不是终稿；角色语音是脚本与规格，没有成品音频。
