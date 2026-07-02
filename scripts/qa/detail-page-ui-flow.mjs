import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { chromium } from "playwright-core";
import sharp from "sharp";

const API_BASE = process.env.QA_API_BASE || "http://127.0.0.1:3100/api/v1";
const WEB_BASE = process.env.QA_WEB_BASE || "http://127.0.0.1:5173/";
const settingsPath = path.join(process.cwd(), "storage", "model-gateway", "settings.json");

function browserExecutablePath() {
  const candidates = [
    process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
    "C:/Program Files/Google/Chrome/Application/chrome.exe",
    "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe",
    "C:/Program Files/Microsoft/Edge/Application/msedge.exe",
    "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  ].filter(Boolean);
  const found = candidates.find((candidate) => fs.existsSync(candidate));
  if (!found) throw new Error("Chrome or Edge executable was not found. Set PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH.");
  return found;
}

function routeUrl(hash) {
  const base = new URL(WEB_BASE);
  base.hash = hash;
  return base.toString();
}

function sendJson(res, status, body) {
  res.writeHead(status, { "content-type": "application/json" });
  res.end(JSON.stringify(body));
}

async function createMockCpaServer() {
  const pngBuffer = await sharp({
    create: { width: 96, height: 128, channels: 4, background: "#0e735f" },
  }).png().toBuffer();
  const server = http.createServer((req, res) => {
    if (req.method === "POST" && req.url === "/v1/chat/completions") {
      const chunks = [];
      req.on("data", (chunk) => chunks.push(chunk));
      req.on("end", () => {
        const rawBody = Buffer.concat(chunks).toString("utf8");
        if (rawBody.includes("最终生图提示词") || rawBody.includes("<当前分屏>")) {
          sendJson(res, 200, {
            choices: [{
              message: {
                content: "独立电商商品素材图，目标比例：1:1，商品完整可见，单一高级厨房场景，柔和自然光，禁止多宫格、拼贴、分栏、很多小图或长详情页截图。",
              },
            }],
          });
          return;
        }
        if (rawBody.includes("商品资料整理助手")) {
          const isRiceCooker = rawBody.includes("高端电饭煲") || rawBody.includes("5L") || rawBody.includes("1000W");
          const isManualField = rawBody.includes("8L") || rawBody.includes("1200W") || rawBody.includes("黑色");
          sendJson(res, 200, {
            choices: [{
              message: {
                content: JSON.stringify(isManualField ? {
                  productName: "手动字段商品",
                  category: "家用电器",
                  sellingPoints: ["大容量", "高功率"],
                  parameters: [
                    { name: "容量", value: "8L" },
                    { name: "功率", value: "1200W" },
                    { name: "颜色", value: "黑色" },
                  ],
                  designRequirement: "高端家用场景",
                } : isRiceCooker ? {
                  productName: "高端电饭煲",
                  category: "厨房电器",
                  sellingPoints: ["大容量", "高功率", "三档调节"],
                  parameters: [
                    { name: "容量", value: "5L" },
                    { name: "功率", value: "1000W" },
                    { name: "颜色", value: "白色" },
                  ],
                  designRequirement: "高端家用场景",
                } : {
                  productName: "Portable Blender",
                  category: "Kitchen",
                  sellingPoints: ["Portable", "Easy clean", "USB-C"],
                  parameters: [{ name: "Capacity", value: "300ml" }, { name: "Charging", value: "USB-C" }],
                  designRequirement: "Clean premium layout",
                }),
              },
            }],
          });
          return;
        }
        const screens = Array.from({ length: 5 }).map((_, index) => ({
          role: ["hero", "problem", "selling_point", "parameter", "scene"][index],
          title: `UI screen ${index + 1}`,
          bodyCopy: `UI body ${index + 1}`,
          visualPrompt: `UI visual ${index + 1}`,
        }));
        sendJson(res, 200, {
          choices: [{
            message: {
              content: JSON.stringify({
                productName: "Portable Blender",
                category: "Kitchen",
                sellingPoints: ["Portable", "Easy clean", "USB-C"],
                parameters: [{ name: "Capacity", value: "300ml" }],
                designRequirement: "Clean premium layout",
                screens,
              }),
            },
          }],
        });
      });
      return;
    }
    if (req.method === "POST" && (req.url === "/v1/images/generations" || req.url === "/v1/images/edits")) {
      setTimeout(() => sendJson(res, 200, { data: [{ b64_json: pngBuffer.toString("base64") }] }), 900);
      return;
    }
    sendJson(res, 404, { error: { message: `mock route not found: ${req.method} ${req.url}` } });
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  return { server, baseUrl: `http://127.0.0.1:${server.address().port}`, pngBuffer };
}

async function requestJson(pathname, init = {}) {
  const response = await fetch(`${API_BASE}${pathname}`, {
    ...init,
    headers: { "Content-Type": "application/json", ...(init.headers || {}) },
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok || payload.success === false) {
    throw new Error(`${pathname}: ${payload.error?.message || response.status}`);
  }
  return payload.data;
}

async function installMockSettings(baseUrl) {
  const safeSettings = await requestJson("/model-gateway/settings");
  await requestJson("/model-gateway/settings", {
    method: "POST",
    body: JSON.stringify({
      ...safeSettings,
      configs: safeSettings.configs.map((config) => ({
        ...config,
        baseUrl,
        apiKey: "mock-key",
        enabled: true,
        modelName: config.modelType === "image"
          ? "mock-image"
          : config.modelType === "chat"
            ? "mock-chat"
            : `mock-${config.modelType}`,
      })),
    }),
  });
}

async function main() {
  const originalSettingsText = fs.existsSync(settingsPath) ? fs.readFileSync(settingsPath, "utf8") : "";
  const { server, baseUrl, pngBuffer } = await createMockCpaServer();
  const uploadPath = path.join(os.tmpdir(), `ai003-ui-${Date.now()}.png`);
  fs.writeFileSync(uploadPath, pngBuffer);

  const browser = await chromium.launch({
    executablePath: browserExecutablePath(),
    headless: true,
    args: ["--no-sandbox", "--disable-dev-shm-usage"],
  });

  const results = [];
  try {
    await installMockSettings(baseUrl);

    const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 1 });
    const page = await context.newPage();
    const consoleErrors = [];
    const pageErrors = [];
    page.on("console", (message) => {
      if (message.type() === "error") consoleErrors.push(message.text());
    });
    page.on("pageerror", (error) => pageErrors.push(error.message));

    await page.goto(routeUrl("content-factory/detail-page"), { waitUntil: "domcontentloaded", timeout: 30_000 });
    await page.waitForSelector(".detail-page-workbench", { timeout: 15_000 });
    await page.evaluate(() => {
      window.localStorage.removeItem("ai-ecommerce:content-factory:detail-page:v1");
    });
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.waitForSelector(".detail-page-workbench", { timeout: 15_000 });
    await page.waitForFunction(() => {
      const selected = document.querySelector('.detail-ratio-options button[aria-checked="true"]');
      return selected?.textContent?.includes("3:4");
    }, undefined, { timeout: 10_000 });
    results.push(["01 page opens and cache can be cleared", "passed"]);

    const firstParameterName = page.locator(".detail-parameter-row input").first();
    await firstParameterName.fill("");
    await firstParameterName.pressSequentially("参数名测试");
    if (await firstParameterName.inputValue() !== "参数名测试") {
      throw new Error("parameter name input lost focus while typing");
    }
    results.push(["01b parameter inputs keep focus while typing", "passed"]);

    const fileInputs = page.locator('input[type="file"]');
    await fileInputs.nth(0).setInputFiles(uploadPath);
    await fileInputs.nth(1).setInputFiles(uploadPath);
    await page.waitForFunction(() => document.querySelectorAll(".detail-file-card img").length >= 2, undefined, { timeout: 15_000 });
    results.push(["02 reference and product images render thumbnails", "passed"]);

    await page.locator(".detail-file-card button").first().click();
    await page.waitForSelector(".image-lightbox img", { timeout: 10_000 });
    await page.locator(".image-lightbox__actions button").click();
    results.push(["03 uploaded image opens in lightbox", "passed"]);

    await page.locator(".detail-ai-input textarea").fill("Product: Portable Blender\nCategory: Kitchen\nSelling points: Portable; Easy clean; USB-C\nCapacity: 300ml");
    await page.getByRole("button", { name: /AI识别并填充/ }).click();
    await page.waitForFunction(() => {
      const values = Array.from(document.querySelectorAll("input, textarea"))
        .map((field) => field.value)
        .join("\n");
      return values.includes("Portable Blender") && values.includes("USB-C") && values.includes("300ml");
    }, undefined, { timeout: 15_000 });
    results.push(["04 AI parse fills visible form fields", "passed"]);

    await page.locator(".detail-ai-input textarea").fill("商品名称：高端电饭煲\n容量5L，功率1000W，白色，三档调节，家用");
    await page.getByRole("button", { name: /识别参数/ }).click();
    await page.waitForFunction(() => {
      const values = Array.from(document.querySelectorAll(".detail-parameter-row input"))
        .map((field) => field.value)
        .join("\n");
      return values.includes("5L") && values.includes("1000W") && values.includes("白色");
    }, undefined, { timeout: 15_000 });
    const recognizedParameters = await page.locator(".detail-parameter-row input").evaluateAll((fields) =>
      fields.map((field) => field.value).join("\n"),
    );
    if (recognizedParameters.includes("USB-C")) {
      throw new Error("parameter recognition should replace stale parameters from previous user input");
    }
    results.push(["04b parameter recognition changes with user input", "passed"]);

    await page.locator(".detail-ai-input textarea").fill("商品名称：旧款随身榨汁杯\nUSB-C 充电\n容量300ml");
    await page.locator("label").filter({ hasText: "卖点，每行一个" }).locator("textarea").fill("容量8L\n功率1200W\n黑色");
    await page.getByRole("button", { name: /识别参数/ }).click();
    await page.waitForFunction(() => {
      const values = Array.from(document.querySelectorAll(".detail-parameter-row input"))
        .map((field) => field.value)
        .join("\n");
      return values.includes("8L") && values.includes("1200W") && values.includes("黑色");
    }, undefined, { timeout: 15_000 });
    const manualFieldParameters = await page.locator(".detail-parameter-row input").evaluateAll((fields) =>
      fields.map((field) => field.value).join("\n"),
    );
    if (manualFieldParameters.includes("USB-C") || manualFieldParameters.includes("300ml")) {
      throw new Error("parameter recognition should use recently edited visible fields instead of stale AI input");
    }
    results.push(["04c parameter recognition respects recently edited fields", "passed"]);

    await page.getByRole("radio", { name: /1:1/ }).click();
    await page.waitForFunction(() => {
      const selected = document.querySelector('.detail-ratio-options button[aria-checked="true"]');
      return selected?.textContent?.includes("1:1");
    }, undefined, { timeout: 10_000 });
    results.push(["05 image ratio selector can switch to 1:1", "passed"]);

    await page.getByRole("button", { name: /生成详情页方案/ }).click();
    await page.waitForFunction(() => document.querySelectorAll(".detail-screen-tabs button").length >= 5, undefined, { timeout: 30_000 });
    results.push(["06 generate detail plan renders five tabs", "passed"]);

    await page.getByRole("button", { name: /一键生成全部图/ }).click();
    await page.waitForFunction(() => {
      const text = document.body.textContent || "";
      return text.includes("排队中") || text.includes("生成中") || document.querySelectorAll(".detail-output-thumb.generating").length > 0;
    }, undefined, { timeout: 10_000 });
    const busyThumbs = await page.locator(".detail-output-thumb.generating").count();
    if (busyThumbs < 1) throw new Error("batch generation should show animated queued/running thumbnails");
    results.push(["06b batch generation shows queued/running animation", "passed"]);
    await page.waitForFunction(() => document.querySelectorAll(".detail-output-list img").length >= 5, undefined, { timeout: 45_000 });
    await page.waitForFunction(() => {
      const textareas = Array.from(document.querySelectorAll("textarea")).map((field) => field.value).join("\n");
      return textareas.includes("独立电商商品素材图") || textareas.includes("电商商品素材图");
    }, undefined, { timeout: 10_000 });
    await page.waitForSelector(".detail-history-panel", { timeout: 10_000 });
    const historyOpenBeforeClick = await page.locator(".detail-history-panel").evaluate((node) => node.hasAttribute("open"));
    if (historyOpenBeforeClick) throw new Error("generated image history should be collapsed by default");
    results.push(["07 one-click batch generation renders output thumbnails", "passed"]);

    await page.getByRole("button", { name: /一键生成全部图/ }).click();
    await page.waitForFunction(() => document.querySelectorAll(".detail-output-thumb img").length === 0, undefined, { timeout: 10_000 });
    await page.waitForFunction(() => document.querySelectorAll(".detail-output-thumb.generating").length >= 1, undefined, { timeout: 10_000 });
    await page.waitForFunction(() => document.querySelectorAll(".detail-output-thumb img").length >= 5, undefined, { timeout: 45_000 });
    await page.locator(".detail-history-panel summary").click();
    await page.waitForFunction(() => document.querySelectorAll(".detail-history-list article").length >= 6, undefined, { timeout: 10_000 });
    results.push(["07b one-click regeneration clears old thumbnails before new results", "passed"]);

    await page.locator(".detail-output-list button").last().click();
    await page.waitForSelector(".image-lightbox img", { timeout: 10_000 });
    results.push(["08 generated image opens in lightbox", "passed"]);

    if (consoleErrors.length) throw new Error(`console errors: ${JSON.stringify(consoleErrors)}`);
    if (pageErrors.length) throw new Error(`page errors: ${JSON.stringify(pageErrors)}`);
    results.push(["09 no console or page errors", "passed"]);

    await context.close();

    console.log(JSON.stringify({
      ok: true,
      webBase: WEB_BASE,
      mockBaseUrl: baseUrl,
      results,
    }, null, 2));
  } finally {
    await browser.close();
    if (originalSettingsText) fs.writeFileSync(settingsPath, originalSettingsText, "utf8");
    fs.rmSync(uploadPath, { force: true });
    await new Promise((resolve) => server.close(resolve));
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
