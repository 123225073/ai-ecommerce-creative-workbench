# AI电商内容创作工作台 V1

第一版实现 `AI-002 主图设计`，用于上传参考图、商品图，进行可选去背景，填写卖点和设计要求，并通过 CPA 反代理模型生成 1:1 与 3:4 主图。

## 启动方式

```powershell
pnpm install
pnpm run build
node server/index.js
```

打开：

```text
http://127.0.0.1:3001
```

如果本机 npm/pnpm 配置了失效代理，可以临时这样安装：

```powershell
$env:npm_config_proxy=''
$env:npm_config_https_proxy=''
pnpm install --registry=https://registry.npmjs.org --config.proxy= --config.https-proxy=
```

## 已实现

- 右上角设置抽屉：语言模型、图片模型、视频模型。
- CPA 默认地址：`https://cpa.fengsha.online/v1`。
- 获取模型：走 `/v1/models`，避免重复拼接 `/v1/v1`。
- 设计要求 AI 优化：走语言模型 `/v1/chat/completions`。
- 主图生成：走图片模型 `/v1/images/generations`，有参考图时优先尝试图片编辑接口。
- 商品图可选去背景，原图和抠图结果都能选择作为参考图。
- 所有图片都能点击放大查看。
- 生成图支持重新生成、基于此图优化、单张下载、批量下载。
- 后端支持图片尺寸处理与压缩，输出 `1440x1440` 和 `1440x1920`。

## 注意

第一版去背景是浏览器本地轻量处理，适合干净背景或浅色背景。复杂背景后续建议接专业抠图服务或抠图模型。
