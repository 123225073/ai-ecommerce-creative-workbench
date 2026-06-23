# 设计 Tokens

本文件定义平台统一颜色、字号、间距、圆角、阴影、状态色、图表色。

后续代码中应在 `packages/ui` 或前端主题文件中落地为变量。

## 1. 颜色

### 1.1 基础色

| Token | 建议值 | 用途 |
|---|---|---|
| `paper` / `color-bg-page` | `#F6F1E8` | 工作台暖纸面背景 |
| `paper-2` | `#FFFAF1` | 抽屉、弱背景 |
| `panel` / `color-bg-surface` | `#FFFDF7` | 主内容面板 |
| `panel-2` / `color-bg-subtle` | `#F9F4EA` | 卡片弱背景、表格头 |
| `line` / `color-border` | `#DED5C7` | 默认边框 |
| `line-strong` / `color-border-strong` | `#C8BCA9` | 强边框、虚线框 |
| `ink` / `color-text-primary` | `#24231F` | 主文字 |
| `muted` / `color-text-secondary` | `#746F66` | 次文字 |
| `soft` / `color-text-tertiary` | `#A49B8E` | 弱文字、空状态 |

### 1.2 品牌色

| Token | 建议值 | 用途 |
|---|---|---|
| `emerald` / `color-primary` | `#12876F` | 主按钮、选中、AI 成功状态 |
| `emerald-2` / `color-primary-hover` | `#0F6F5F` | 主按钮 hover、深色文字 |
| `emerald-soft` / `color-primary-soft` | `#E5F3EF` | 选中背景、AI 弱背景 |
| `gold` / `color-warning` | `#B67A15` | 等待、注意、成本提醒 |
| `coral` / `color-danger` | `#E45C45` | 失败、危险操作 |

### 1.3 状态色

| Token | 建议值 | 用途 |
|---|---|---|
| `color-success` | `#12876F` | 成功 |
| `color-success-soft` | `#E5F3EF` | 成功浅背景 |
| `color-warning` | `#B67A15` | 警告 |
| `color-warning-soft` | `#FFF6DF` | 警告浅背景 |
| `color-danger` | `#E45C45` | 危险 |
| `color-danger-soft` | `#FFF0EC` | 危险浅背景 |
| `color-info` | `#34708F` | 信息 |
| `color-info-soft` | `#EEF7FF` | 信息浅背景 |

## 2. 字号

| Token | 建议值 | 用途 |
|---|---|---|
| `font-size-xs` | `12px` | 辅助信息、标签 |
| `font-size-sm` | `13px` | 表格、次要文字 |
| `font-size-md` | `14px` | 默认正文 |
| `font-size-lg` | `16px` | 区块标题 |
| `font-size-xl` | `20px` | 页面标题 |
| `font-size-2xl` | `24px` | 首页核心标题 |

字体建议：

- 中文：系统默认中文字体。
- 英文和数字：系统 UI 字体。
- 不引入花哨展示字体。

## 3. 间距

| Token | 建议值 |
|---|---|
| `space-1` | `4px` |
| `space-2` | `8px` |
| `space-3` | `12px` |
| `space-4` | `16px` |
| `space-5` | `20px` |
| `space-6` | `24px` |
| `space-8` | `32px` |

规则：

- 表格和后台页面以 `8px` 为基础单位。
- 页面主内容左右留白建议 `24px`。
- 表单项垂直间距建议 `16px`。

## 4. 圆角与阴影

| Token | 建议值 | 用途 |
|---|---|---|
| `radius-sm` | `4px` | 小标签、输入框 |
| `radius-md` | `6px` | 按钮、筛选项 |
| `radius-lg` | `8px` | 面板、卡片 |
| `shadow-sm` | `0 1px 2px rgba(15, 23, 42, 0.06)` | 轻阴影 |
| `shadow-md` | `0 8px 24px rgba(15, 23, 42, 0.08)` | 弹窗、抽屉 |

后台系统不使用过大的圆角和厚重阴影。

## 5. 图表色

| Token | 建议值 |
|---|---|
| `chart-blue` | `#34708F` |
| `chart-cyan` | `#0891B2` |
| `chart-green` | `#12876F` |
| `chart-amber` | `#B67A15` |
| `chart-red` | `#E45C45` |
| `chart-slate` | `#64748B` |

规则：

- 同一指标在不同图表中颜色保持一致。
- 风险类图表优先使用红/橙。
- 增长类图表优先使用蓝/绿。

## 6. 状态标签

| 状态 | 颜色 |
|---|---|
| 未开始 | 灰 |
| 处理中 | 蓝 |
| AI 生成中 | 青 |
| 待人工确认 | 橙 |
| 已完成 | 绿 |
| 失败 | 红 |
| 已取消 | 灰 |
