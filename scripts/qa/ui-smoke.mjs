import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright-core";

const WEB_BASE = process.env.QA_WEB_BASE || "http://127.0.0.1:5173/";
const screenshotRoot = path.join(process.cwd(), ".codex", "qa-screenshots", timestampDir());

const routes = [
  { name: "dashboard", hash: "" },
  { name: "content-factory", hash: "content-factory" },
  { name: "main-image", hash: "content-factory/main-image" },
  { name: "detail-page", hash: "content-factory/detail-page" },
  { name: "image-translation", hash: "content-factory/image-translation" },
  { name: "basic-video", hash: "content-factory/basic-video" },
  { name: "advanced-video", hash: "content-factory/advanced-video" },
  { name: "settings", hash: "settings" },
];

const viewports = [
  { name: "desktop", width: 1366, height: 900 },
  { name: "mobile", width: 390, height: 844 },
];

const MAIN_IMAGE_CACHE_KEY = "ai-ecommerce:main-image-workbench:v3";
const MAIN_IMAGE_SESSION_CACHE_KEY = "ai-ecommerce:main-image-workbench:v2";
const TINY_IMAGE_DATA_URL = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/p9sAAAAASUVORK5CYII=";

function timestampDir() {
  const value = new Date().toISOString().replace(/[:.]/g, "-");
  return value.replace("T", "-").replace("Z", "");
}

function browserExecutablePath() {
  const candidates = [
    process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
    "C:/Program Files/Google/Chrome/Application/chrome.exe",
    "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe",
    "C:/Program Files/Microsoft/Edge/Application/msedge.exe",
    "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  ].filter(Boolean);

  const found = candidates.find((candidate) => fs.existsSync(candidate));
  if (!found) {
    throw new Error("Chrome or Edge executable was not found. Set PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH.");
  }
  return found;
}

function routeUrl(hash) {
  const base = new URL(WEB_BASE);
  base.hash = hash ? `#${hash}` : "";
  return base.toString();
}

function safeName(value) {
  return value.replace(/[^a-z0-9-]+/gi, "-").replace(/^-|-$/g, "") || "root";
}

async function waitForImages(page) {
  await page.evaluate(async () => {
    const images = Array.from(document.images);
    await Promise.all(images.map((image) => {
      if (image.complete) return Promise.resolve();
      return new Promise((resolve) => {
        const done = () => resolve(undefined);
        image.addEventListener("load", done, { once: true });
        image.addEventListener("error", done, { once: true });
        window.setTimeout(done, 3000);
      });
    }));
  });
}

function assertOk(condition, message) {
  if (!condition) throw new Error(message);
}

async function assertNoHorizontalOverflow(page, label) {
  const overflow = await page.evaluate(() => {
    const scrollWidth = Math.max(document.documentElement.scrollWidth, document.body.scrollWidth);
    return {
      scrollWidth,
      innerWidth: window.innerWidth,
      overflow: scrollWidth - window.innerWidth,
    };
  });
  assertOk(overflow.overflow <= 2, `${label} has horizontal overflow: ${JSON.stringify(overflow)}`);
}

async function assertKeyContainersDoNotClipHorizontally(page, label) {
  const issues = await page.evaluate(() => {
    const selectors = [
      ".mi-panel-scroll",
      ".mi-auto-flow-scroll",
      ".mi-history-scroll",
      ".mi-agent-output-grid",
      ".mi-agent-output-actions",
      ".mi-agent-history-row-actions",
      ".mi-generate-actions",
      ".mi-preview-stage",
    ];
    return selectors.flatMap((selector) => Array.from(document.querySelectorAll(selector))
      .filter((element) => {
        const rect = element.getBoundingClientRect();
        const style = window.getComputedStyle(element);
        return rect.width > 0 && rect.height > 0 && style.display !== "none" && style.visibility !== "hidden";
      })
      .map((element) => ({
        selector,
        overflow: Math.round(element.scrollWidth - element.clientWidth),
        text: (element.textContent || "").trim().replace(/\s+/g, " ").slice(0, 80),
      }))
      .filter((item) => item.overflow > 2));
  });
  assertOk(issues.length === 0, `${label} has internal horizontal overflow: ${JSON.stringify(issues)}`);
}

async function assertLocatorUsable(page, locator, label, options = {}) {
  const target = locator.first();
  await target.scrollIntoViewIfNeeded();
  assertOk(await target.isVisible(), `${label} is not visible`);
  if (options.enabled !== false) {
    assertOk(await target.isEnabled(), `${label} is disabled`);
    await target.click({ trial: true, timeout: 5000 });
  }
  const hitTest = await target.evaluate((element) => {
    const rect = element.getBoundingClientRect();
    const x = Math.max(0, Math.min(window.innerWidth - 1, rect.left + rect.width / 2));
    const y = Math.max(0, Math.min(window.innerHeight - 1, rect.top + rect.height / 2));
    const hit = document.elementFromPoint(x, y);
    return {
      ok: Boolean(hit && (hit === element || element.contains(hit))),
      x: Math.round(x),
      y: Math.round(y),
      hitTag: hit?.tagName || null,
      hitText: (hit?.textContent || "").trim().replace(/\s+/g, " ").slice(0, 80),
      rect: {
        left: Math.round(rect.left),
        top: Math.round(rect.top),
        width: Math.round(rect.width),
        height: Math.round(rect.height),
      },
    };
  });
  assertOk(hitTest.ok, `${label} is obstructed at center point: ${JSON.stringify(hitTest)}`);
}

async function assertProgressBarVisible(page, selector, label) {
  const widths = await page.locator(selector).evaluateAll((elements) => elements.map((element) => element.getBoundingClientRect().width));
  assertOk(widths.some((width) => width > 2), `${label} has no visible progress width: ${JSON.stringify(widths)}`);
}

function apiEnvelope(data) {
  return {
    success: true,
    data,
    requestId: "qa-ui-smoke",
  };
}

function buildMainImageQaState() {
  const generatedRecord = {
    id: "record-agent-polished",
    tenantId: "tenant_demo",
    taskId: "task-agent-polished",
    status: "succeeded",
    reviewStatus: "approved",
    productTitle: "纯米电器",
    sellingPoints: ["高端大气", "内置大容量", "层级分明"],
    priceText: "150元",
    stylePreset: "爆款卖点型",
    requirements: "商品主体居中放大，背景干净有柔和光感，文字简洁可信。",
    outputRatios: ["1:1", "3:4"],
    sourceFileIds: ["qa-product-1"],
    generatedAssets: [
      {
        id: "asset-agent-square",
        fileId: "file-agent-square",
        ratio: "1:1",
        width: 1440,
        height: 1440,
        previewUrl: TINY_IMAGE_DATA_URL,
        downloadUrl: TINY_IMAGE_DATA_URL,
      },
      {
        id: "asset-agent-vertical",
        fileId: "file-agent-vertical",
        ratio: "3:4",
        width: 1440,
        height: 1920,
        previewUrl: TINY_IMAGE_DATA_URL,
        downloadUrl: TINY_IMAGE_DATA_URL,
      },
    ],
    prompt: "素材优先级、文字结构、最终自检均已纳入最终生图提示词。",
    modelConfigId: "model_cpa_image_default",
    modelName: "gpt-image-2",
    createdBy: "operator",
    createdAt: "2026-06-30T08:00:00.000Z",
    updatedAt: "2026-06-30T08:00:00.000Z",
  };
  const tasks = [
    {
      taskId: "task-agent-search",
      recordId: "record-agent-search",
      status: "running",
      progress: 46,
      message: "搜索首图候选正在生成 1:1 与 3:4 图片。",
      taskType: "main_image_agent_variant",
    },
    {
      taskId: "task-agent-polished",
      recordId: "record-agent-polished",
      status: "succeeded",
      progress: 100,
      message: "质感棚拍候选已生成。",
      taskType: "main_image_agent_variant",
      result: generatedRecord,
    },
  ];
  const agentCampaign = {
    campaignId: "campaign-ui-smoke",
    productSummary: "已基于产品图自动识别商品主体，未补充标题、卖点和设计要求。",
    constraints: ["商品必须真实一致", "文字少且清楚", "不得编造参数"],
    steps: [
      { id: "product-understanding", agent: "商品理解 Agent", status: "done", summary: "已读取产品图，未要求手工填写标题或卖点。", evidence: ["商品图 1 张"] },
      { id: "visual-planning", agent: "方案策划 Agent", status: "done", summary: "已拆出搜索首图和质感棚拍两个方向。", evidence: ["2 套候选"] },
      { id: "generation-execution", agent: "生成执行 Agent", status: "running", summary: "候选图正在后台生成。", evidence: ["任务 2 个"] },
      { id: "quality-recommendation", agent: "质检推荐 Agent", status: "running", summary: "等待全部候选完成后推荐。", evidence: [] },
    ],
    variants: [
      {
        id: "variant-search",
        name: "搜索首图强化",
        angle: "主体放大，突出价格和核心卖点。",
        requirements: "白底干净、主体居中、卖点标签克制。",
        outputRatios: ["1:1", "3:4"],
        score: 88,
        recommendation: "适合搜索和首页推荐位。",
        qualityChecks: ["主体完整", "文字可读", "价格来自输入"],
        taskId: "task-agent-search",
        recordId: "record-agent-search",
        status: "running",
      },
      {
        id: "variant-polished",
        name: "质感棚拍转化",
        angle: "柔和光感和高级背景，强调材质和可信感。",
        requirements: "棚拍光感、浅色背景、商品边缘清楚。",
        outputRatios: ["1:1", "3:4"],
        score: 91,
        recommendation: "适合转化和详情入口。",
        qualityChecks: ["商品不变形", "背景干净", "材质细节清楚"],
        taskId: "task-agent-polished",
        recordId: "record-agent-polished",
        status: "succeeded",
      },
    ],
    tasks,
  };
  const cache = {
    form: {
      productTitle: "",
      sellingPoints: ["", "", ""],
      priceText: "",
      stylePreset: "爆款卖点型",
      requirements: "",
      outputRatios: ["1:1", "3:4"],
      modelConfigId: "model_cpa_image_default",
    },
    referenceFiles: [],
    productFiles: [
      {
        fileId: "qa-product-1",
        originalName: "product.png",
        mimeType: "image/png",
        sizeBytes: 128,
        purpose: "main_image_product_original",
        previewUrl: TINY_IMAGE_DATA_URL,
        downloadUrl: TINY_IMAGE_DATA_URL,
      },
    ],
    cutoutFiles: [],
    multiViewFiles: [],
    task: null,
    multiViewTask: null,
    agentCampaign,
    agentTasks: tasks,
    activeGenerationRatios: [],
    cutoutFailureMessages: {},
  };
  return { cache, generatedRecord, tasks };
}

async function installMainImageMocks(page) {
  const state = buildMainImageQaState();
  await page.addInitScript(({ cache, cacheKey, sessionKey }) => {
    window.localStorage.setItem(cacheKey, JSON.stringify(cache));
    window.sessionStorage.setItem(sessionKey, JSON.stringify(cache));
  }, {
    cache: state.cache,
    cacheKey: MAIN_IMAGE_CACHE_KEY,
    sessionKey: MAIN_IMAGE_SESSION_CACHE_KEY,
  });

  const taskMap = new Map(state.tasks.map((task) => [task.taskId, task]));
  await page.route("**/api/v1/content-factory/main-images/records**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(apiEnvelope({
        items: [state.generatedRecord],
        pagination: { page: 1, pageSize: 20, total: 1 },
      })),
    });
  });
  await page.route("**/api/v1/content-factory/main-images/tasks/**", async (route) => {
    const taskId = new URL(route.request().url()).pathname.split("/").pop();
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(apiEnvelope(taskMap.get(taskId) || state.tasks[0])),
    });
  });
  await page.route("**/api/v1/content-factory/main-images/generations", async (route) => {
    const body = route.request().postDataJSON();
    assertOk(body.generationMode === "agent_variant", "main-image auto regenerate should use agent_variant generation mode");
    assertOk(Array.isArray(body.productFileIds) && body.productFileIds.includes("qa-product-1"), "main-image auto regenerate should submit the uploaded product image");
    assertOk(!String(body.productTitle || "").trim(), "main-image auto regenerate should not require a manual product title");
    assertOk(!body.sellingPoints?.filter?.(Boolean)?.length, "main-image auto regenerate should not require manual selling points");
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(apiEnvelope({
        recordId: "record-agent-regenerated",
        taskId: "task-agent-regenerated",
        status: "pending",
        progress: 0,
        message: "自动候选再生成任务已创建。",
      })),
    });
  });
}

async function inspectPage(page, route, viewport) {
  await waitForImages(page);

  await assertNoHorizontalOverflow(page, `${viewport.name}/${route.name}`);

  const brokenImages = await page.evaluate(() => Array.from(document.images)
    .map((image) => ({
      src: image.currentSrc || image.src,
      complete: image.complete,
      naturalWidth: image.naturalWidth,
      naturalHeight: image.naturalHeight,
    }))
    .filter((image) => image.src && image.complete && (image.naturalWidth === 0 || image.naturalHeight === 0)));
  assertOk(brokenImages.length === 0, `${viewport.name}/${route.name} has broken images: ${JSON.stringify(brokenImages)}`);

  const textIssues = await page.evaluate(() => {
    const text = document.body.innerText || "";
    const mojibakeFragments = [
      "棣栭",
      "鐢靛",
      "鍐呭",
      "妯″",
      "璇︽",
      "鍥剧",
      "瑙嗛",
      "鈽",
      "鈻",
      "脳",
    ];
    const issues = [];
    if (/\?{4,}/.test(text)) issues.push("contains repeated question marks");
    if (text.includes("\uFFFD")) issues.push("contains replacement character");
    const mojibake = mojibakeFragments.filter((fragment) => text.includes(fragment));
    if (mojibake.length) issues.push(`contains likely mojibake fragments: ${mojibake.join(", ")}`);
    return issues;
  });
  assertOk(textIssues.length === 0, `${viewport.name}/${route.name} has text encoding issues: ${textIssues.join(", ")}`);

  const oldModuleText = await page.evaluate(() => {
    const text = document.body.innerText || "";
    return ["客服知识", "自动种草", "关键词优化", "自动化报表", "风险预警", "数据增长", "自动执行中心"]
      .filter((phrase) => text.includes(phrase));
  });
  assertOk(oldModuleText.length === 0, `${viewport.name}/${route.name} still shows downlined modules: ${oldModuleText.join(", ")}`);

  if (route.name === "dashboard") {
    const hasCommerceCommand = await page.locator(".commerce-command").first().isVisible().catch(() => false);
    assertOk(hasCommerceCommand, "dashboard is missing the commerce production line");
  }

  if (viewport.name === "mobile") {
    const readableLabels = await page.evaluate(() => Array.from(document.querySelectorAll(".nav-label"))
      .filter((element) => {
        const style = window.getComputedStyle(element);
        const rect = element.getBoundingClientRect();
        return style.display !== "none" && style.visibility !== "hidden" && rect.width > 0 && rect.height > 0;
      })
      .map((element) => element.textContent?.trim() || "")
      .filter(Boolean));
    assertOk(readableLabels.length >= 3, `${viewport.name}/${route.name} mobile nav labels are not readable`);
  }

  if (route.name === "image-translation") {
    const terminology = await page.evaluate(() => document.body.innerText || "");
    const bannedPhrases = ["不参与导出", "不参与生成", "参与最终渲染", "参与输出"];
    const found = bannedPhrases.filter((phrase) => terminology.includes(phrase));
    assertOk(found.length === 0, `${viewport.name}/${route.name} has confusing AI-007 terminology: ${found.join(", ")}`);
  }

  if (route.name === "main-image") {
    await inspectMainImageTabs(page, viewport);
  }
}

async function inspectMainImageTabs(page, viewport) {
  const autoTab = page.getByRole("button", { name: "AI 自动生成", exact: true });
  const manualTab = page.getByRole("button", { name: "手工生成", exact: true });
  assertOk(await autoTab.isVisible(), `${viewport.name}/main-image missing AI auto tab`);
  assertOk(await manualTab.isVisible(), `${viewport.name}/main-image missing manual tab`);

  let bodyText = await page.locator("body").innerText();
  assertOk(bodyText.includes("AI 自动生成流程"), `${viewport.name}/main-image auto flow panel is missing`);
  assertOk(bodyText.includes("产品图已就绪") || bodyText.includes("等待产品图"), `${viewport.name}/main-image auto source summary is missing`);
  assertOk(!bodyText.includes("补齐标题、卖点、设计要求"), `${viewport.name}/main-image auto tab still requires manual marketing fields`);
  assertOk(!bodyText.includes("标题或设计要求已填写"), `${viewport.name}/main-image auto quality checks still require manual marketing fields`);
  assertOk(bodyText.includes("自动规划可基于产品图启动"), `${viewport.name}/main-image auto quality checks should accept product-image-only workflow`);
  assertOk(bodyText.includes("商品理解 Agent"), `${viewport.name}/main-image auto agent steps are missing`);
  assertOk(
    bodyText.includes("自动生成提示词底稿") || bodyText.includes("当前方案提示词"),
    `${viewport.name}/main-image auto prompt panel is missing`,
  );
  ["生成双尺寸主图", "只生成 1:1", "只生成 3:4", "基于此图优化"].forEach((phrase) => {
    assertOk(!bodyText.includes(phrase), `${viewport.name}/main-image auto tab should not show manual action: ${phrase}`);
  });
  assertOk(await page.locator(".mi-agent-output-board.is-running").first().isVisible(), `${viewport.name}/main-image auto image progress board is not visible`);
  assertOk(await page.locator(".mi-agent-history-progress.is-running").first().isVisible(), `${viewport.name}/main-image right-side auto progress is not visible`);
  assertOk(await page.locator(".mi-agent-output-card").count() >= 2, `${viewport.name}/main-image auto candidates are missing`);
  await assertProgressBarVisible(page, ".mi-agent-output-progress span", `${viewport.name}/main-image auto candidate progress`);
  await assertProgressBarVisible(page, ".mi-history-agent-bar span", `${viewport.name}/main-image right-side progress`);
  const completedPromptButton = page
    .locator(".mi-agent-output-card")
    .filter({ hasText: "质感棚拍转化" })
    .getByRole("button", { name: "查看提示词" });
  await assertLocatorUsable(page, completedPromptButton, `${viewport.name}/main-image auto completed view prompt button`);
  await completedPromptButton.click();
  await page.waitForSelector(".mi-dialog textarea", { timeout: 5000 });
  const autoPromptText = await page.locator(".mi-dialog textarea").inputValue();
  assertOk(autoPromptText.includes("素材优先级") && autoPromptText.includes("最终自检"), `${viewport.name}/main-image auto prompt dialog is not final prompt quality text`);
  assertOk(!autoPromptText.includes("# Role") && !autoPromptText.includes("## Rules") && !autoPromptText.includes("## Profile"), `${viewport.name}/main-image auto prompt dialog leaked system rules`);
  await page.locator(".mi-dialog-head button").click();

  await assertLocatorUsable(page, page.locator(".mi-agent-output-actions").getByRole("button", { name: "重新生成此方案" }), `${viewport.name}/main-image auto regenerate button`);
  await page.locator(".mi-agent-output-actions").getByRole("button", { name: "重新生成此方案" }).first().click();
  await page.waitForSelector(".mi-dialog textarea", { timeout: 5000 });
  const regeneratePromptText = await page.locator(".mi-dialog textarea").inputValue();
  assertOk(regeneratePromptText.trim().length > 10, `${viewport.name}/main-image regenerate dialog prompt is empty`);
  await page.getByRole("button", { name: "确认生成" }).click();
  await page.waitForTimeout(250);
  bodyText = await page.locator("body").innerText();
  assertOk(!bodyText.includes("请先补齐商品图或抠图图、标题、卖点、设计要求和输出尺寸"), `${viewport.name}/main-image auto regenerate still triggers manual validation`);
  await assertNoHorizontalOverflow(page, `${viewport.name}/main-image auto interactions`);
  await assertKeyContainersDoNotClipHorizontally(page, `${viewport.name}/main-image auto interactions`);

  await manualTab.click();
  await page.waitForTimeout(120);
  bodyText = await page.locator("body").innerText();
  ["生成双尺寸主图", "只生成 1:1", "只生成 3:4", "查看提示词"].forEach((phrase) => {
    assertOk(bodyText.includes(phrase), `${viewport.name}/main-image manual tab missing action: ${phrase}`);
  });
  assertOk(!bodyText.includes("一句话目标"), `${viewport.name}/main-image manual tab should not show auto target input`);
  const manualGenerateButton = page.getByRole("button", { name: "生成双尺寸主图" });
  const manualSquareButton = page.getByRole("button", { name: "只生成 1:1" });
  const manualVerticalButton = page.getByRole("button", { name: "只生成 3:4" });
  await assertLocatorUsable(page, manualGenerateButton, `${viewport.name}/main-image manual generate button`, { enabled: false });
  await assertLocatorUsable(page, manualSquareButton, `${viewport.name}/main-image manual 1:1 button`, { enabled: false });
  await assertLocatorUsable(page, manualVerticalButton, `${viewport.name}/main-image manual 3:4 button`, { enabled: false });
  assertOk(!(await manualGenerateButton.isEnabled()), `${viewport.name}/main-image manual generate should be disabled while auto generation is running`);

  await page.getByRole("button", { name: "查看提示词" }).click();
  await page.waitForTimeout(250);
  assertOk(await page.locator(".mi-dialog textarea").count() === 0, `${viewport.name}/main-image manual view prompt should not open before final prompt exists`);
  bodyText = await page.locator("body").innerText();
  assertOk(bodyText.includes("最终生图提示词会在后台生成完成后显示"), `${viewport.name}/main-image manual view prompt should explain pending final prompt`);
  await assertNoHorizontalOverflow(page, `${viewport.name}/main-image manual interactions`);
  await assertKeyContainersDoNotClipHorizontally(page, `${viewport.name}/main-image manual interactions`);

  await autoTab.click();
  await page.waitForTimeout(120);
}

async function main() {
  fs.mkdirSync(screenshotRoot, { recursive: true });

  const browser = await chromium.launch({
    executablePath: browserExecutablePath(),
    headless: true,
    args: ["--no-sandbox", "--disable-dev-shm-usage"],
  });

  const results = [];

  try {
    for (const viewport of viewports) {
      const context = await browser.newContext({
        viewport: { width: viewport.width, height: viewport.height },
        deviceScaleFactor: 1,
      });

      for (const route of routes) {
        const page = await context.newPage();
        const consoleErrors = [];
        const pageErrors = [];

        page.on("console", (message) => {
          if (message.type() === "error") consoleErrors.push(message.text());
        });
        page.on("pageerror", (error) => {
          pageErrors.push(error.message);
        });

        if (route.name === "main-image") {
          await installMainImageMocks(page);
        }

        await page.goto(routeUrl(route.hash), { waitUntil: "domcontentloaded", timeout: 30_000 });
        await page.waitForSelector(".app-shell", { timeout: 15_000 });
        await page.waitForTimeout(500);
        await inspectPage(page, route, viewport);

        assertOk(consoleErrors.length === 0, `${viewport.name}/${route.name} console errors: ${JSON.stringify(consoleErrors)}`);
        assertOk(pageErrors.length === 0, `${viewport.name}/${route.name} page errors: ${JSON.stringify(pageErrors)}`);

        const screenshotPath = path.join(screenshotRoot, `${viewport.name}-${safeName(route.name)}.png`);
        await page.screenshot({ path: screenshotPath, fullPage: true });
        results.push({ route: route.name, viewport: viewport.name, screenshotPath });
        await page.close();
      }

      await context.close();
    }
  } finally {
    await browser.close();
  }

  const summary = {
    ok: true,
    webBase: WEB_BASE,
    screenshotRoot,
    checkedPages: results.length,
    routes: routes.map((route) => route.name),
    viewports: viewports.map((viewport) => viewport.name),
  };
  fs.writeFileSync(path.join(screenshotRoot, "summary.json"), JSON.stringify(summary, null, 2));
  console.log(JSON.stringify(summary, null, 2));
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
