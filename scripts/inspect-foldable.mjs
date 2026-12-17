
import { chromium } from "playwright";
import fs from "node:fs";
import path from "node:path";

const URL =
  "https://bluckyprime.github.io/virtual-laptop/foldable-oled-v1/";

const OUT = "inspection";

fs.mkdirSync(OUT, { recursive: true });

const errors = [];
const failedRequests = [];
const screenshots = [];

const browser = await chromium.launch({
  headless: true
});

const page = await browser.newPage({
  viewport: {
    width: 1280,
    height: 1200
  },
  deviceScaleFactor: 1.5
});

page.on("pageerror", error => {
  errors.push({
    type: "pageerror",
    message: error.message
  });
});

page.on("console", message => {
  if (message.type() === "error") {
    errors.push({
      type: "console",
      message: message.text()
    });
  }
});

page.on("requestfailed", request => {
  failedRequests.push({
    url: request.url(),
    error: request.failure()?.errorText || "unknown"
  });
});

let pageTitle = "";
let canvasInfo = null;
let sliderFound = false;
let loadError = null;

try {
  console.log("Opening:", URL);

  await page.goto(URL, {
    waitUntil: "domcontentloaded",
    timeout: 90000
  });

  await page.waitForSelector("#angleSlider", {
    timeout: 45000
  });

  sliderFound = true;

  await page.waitForSelector("#viewport canvas", {
    timeout: 45000
  });

  // Allow Three.js rendering to settle.
  await page.waitForTimeout(3500);

  pageTitle = await page.title();

  canvasInfo = await page.locator("#viewport canvas").evaluate(
    canvas => ({
      width: canvas.width,
      height: canvas.height,
      cssWidth: canvas.clientWidth,
      cssHeight: canvas.clientHeight
    })
  );

  const angles = [135, 90, 45, 0];

  for (const angle of angles) {
    await page.locator("#angleSlider").evaluate(
      (element, value) => {
        element.value = String(value);
        element.dispatchEvent(
          new Event("input", { bubbles: true })
        );
        element.dispatchEvent(
          new Event("change", { bubbles: true })
        );
      },
      angle
    );

    await page.waitForTimeout(900);

    const filename = `latest-${angle}.png`;
    const filepath = path.join(OUT, filename);

    await page.screenshot({
      path: filepath,
      fullPage: false,
      animations: "disabled"
    });

    screenshots.push(filename);

    console.log("Captured:", filename);
  }

} catch (error) {
  loadError = error.stack || error.message || String(error);
  errors.push({
    type: "capture",
    message: loadError
  });

} finally {

  const report = {
    project: "BLUCKY PRIME — Foldable OLED V1",
    inspected_url: URL,
    captured_at: new Date().toISOString(),
    browser: "Playwright Chromium",
    viewport: {
      width: 1280,
      height: 1200,
      deviceScaleFactor: 1.5
    },
    page_title: pageTitle,
    slider_found: sliderFound,
    canvas: canvasInfo,
    screenshots,
    errors,
    failed_requests: failedRequests,
    load_error: loadError
  };

  fs.writeFileSync(
    path.join(OUT, "report.json"),
    JSON.stringify(report, null, 2)
  );

  await browser.close();
}

if (screenshots.length === 0) {
  process.exitCode = 1;
}
