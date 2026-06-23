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
  { name: "customer-service", hash: "customer-service" },
  { name: "data-center", hash: "data-center" },
  { name: "risk-alert", hash: "risk-alert" },
  { name: "automation-center", hash: "automation-center" },
  { name: "asset-center", hash: "asset-center" },
  { name: "settings", hash: "settings" },
];

const viewports = [
  { name: "desktop", width: 1366, height: 900 },
  { name: "mobile", width: 390, height: 844 },
];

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

async function inspectPage(page, route, viewport) {
  await waitForImages(page);

  const overflow = await page.evaluate(() => {
    const scrollWidth = Math.max(document.documentElement.scrollWidth, document.body.scrollWidth);
    return {
      scrollWidth,
      innerWidth: window.innerWidth,
      overflow: scrollWidth - window.innerWidth,
    };
  });
  assertOk(overflow.overflow <= 2, `${viewport.name}/${route.name} has horizontal overflow: ${JSON.stringify(overflow)}`);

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
