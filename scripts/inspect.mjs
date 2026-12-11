import { chromium } from "playwright";
import fs from "node:fs";
import path from "node:path";

const SITE_URL =
  process.env.SITE_URL ||
  "https://bluckyprime.github.io/virtual-laptop/";

const OUTPUT_DIR = "inspection/latest";

fs.mkdirSync(OUTPUT_DIR, { recursive: true });

const browser = await chromium.launch({
  headless: true
});

const page = await browser.newPage({
  viewport: {
    width: 1440,
    height: 1000
  },
  deviceScaleFactor: 1
});

const consoleErrors = [];
const pageErrors = [];
const failedRequests = [];

page.on("console", message => {
  if (message.type() === "error") {
    consoleErrors.push(message.text());
  }
});

page.on("pageerror", error => {
  pageErrors.push(error.message);
});

page.on("requestfailed", request => {
  failedRequests.push({
    url: request.url(),
    error: request.failure()?.errorText || "Unknown error"
  });
});

let navigationError = null;

console.log("Opening:", SITE_URL);

try {
  await page.goto(SITE_URL, {
    waitUntil: "networkidle",
    timeout: 90000
  });
} catch (error) {
  navigationError = error.message;
  console.log("Navigation warning:", error.message);
}

await page.waitForTimeout(4000);

// Wait for the 3D canvas if it exists.
try {
  await page.waitForSelector("canvas", {
    timeout: 20000
  });
} catch {
  console.log("WARNING: No canvas detected.");
}

const initialInfo = await page.evaluate(() => {
  const canvas = document.querySelector("canvas");

  return {
    title: document.title,
    url: location.href,
    pageWidth: document.documentElement.scrollWidth,
    pageHeight: document.documentElement.scrollHeight,
    viewportWidth: innerWidth,
    viewportHeight: innerHeight,
    canvasFound: Boolean(canvas),
    canvasWidth: canvas?.width || null,
    canvasHeight: canvas?.height || null,
    sliderFound: Boolean(
      document.querySelector("#foldSlider")
    ),
    flatButtonFound: Boolean(
      document.querySelector("#flatBtn")
    ),
    laptopButtonFound: Boolean(
      document.querySelector("#laptopBtn")
    ),
    closedButtonFound: Boolean(
      document.querySelector("#closedBtn")
    )
  };
});

console.log("Page information:", initialInfo);

// ------------------------------------------------------------
// INSPECT THREE FOLD STATES
// ------------------------------------------------------------

const states = [
  {
    name: "flat",
    button: "#flatBtn",
    angle: 0
  },
  {
    name: "laptop",
    button: "#laptopBtn",
    angle: 90
  },
  {
    name: "closed",
    button: "#closedBtn",
    angle: 180
  }
];

const screenshots = [];
const stateResults = [];

for (const state of states) {
  console.log("Inspecting state:", state.name);

  let controlWorked = false;
  let controlError = null;

  try {
    const button = page.locator(state.button);

    if (await button.count()) {
      await button.click({ timeout: 8000 });
      controlWorked = true;
    } else {
      // Fallback: use the range slider directly.
      const slider = page.locator("#foldSlider");

      if (await slider.count()) {
        await slider.evaluate((element, value) => {
          element.value = String(value);
          element.dispatchEvent(
            new Event("input", { bubbles: true })
          );
          element.dispatchEvent(
            new Event("change", { bubbles: true })
          );
        }, state.angle);

        controlWorked = true;
      } else {
        controlError = "No fold controls found.";
      }
    }
  } catch (error) {
    controlError = error.message;
  }

  // Allow Three.js to render the new state.
  await page.waitForTimeout(1500);

  const filename = `${state.name}.png`;
  const screenshotPath = path.join(
    OUTPUT_DIR,
    filename
  );

  try {
    await page.screenshot({
      path: screenshotPath,
      fullPage: true,
      animations: "disabled"
    });

    screenshots.push(filename);
  } catch (error) {
    console.log(
      "Screenshot failed:",
      state.name,
      error.message
    );
  }

  const visibleAngle = await page.evaluate(() => {
    const value = document.querySelector("#angleValue");
    return value?.textContent?.trim() || null;
  });

  stateResults.push({
    state: state.name,
    requestedAngle: state.angle,
    displayedAngle: visibleAngle,
    controlWorked,
    controlError,
    screenshot: screenshots.includes(filename)
      ? filename
      : null
  });
}

// ------------------------------------------------------------
// FINAL REPORT
// ------------------------------------------------------------

const report = {
  project: "BLUCKY Virtual Laptop",
  inspectionVersion: "V1",
  inspectedAt: new Date().toISOString(),
  website: SITE_URL,

  browser: {
    name: "Chromium",
    viewport: {
      width: 1440,
      height: 1000
    }
  },

  navigationError,
  page: initialInfo,

  foldStates: stateResults,

  errors: {
    console: consoleErrors,
    page: pageErrors,
    failedRequests
  },

  summary: {
    canvasDetected: initialInfo.canvasFound,
    controlsDetected:
      initialInfo.flatButtonFound &&
      initialInfo.laptopButtonFound &&
      initialInfo.closedButtonFound,
    screenshotsCreated: screenshots.length,
    browserErrors:
      consoleErrors.length + pageErrors.length
  }
};

fs.writeFileSync(
  path.join(OUTPUT_DIR, "report.json"),
  JSON.stringify(report, null, 2)
);

// ------------------------------------------------------------
// HTML INSPECTION GALLERY
// ------------------------------------------------------------

const imageCards = stateResults.map(state => {
  const image = state.screenshot
    ? `<img src="${state.screenshot}" alt="${state.state} state">`
    : `<p>Screenshot unavailable</p>`;

  return `
    <section class="card">
      <h2>${state.state.toUpperCase()}</h2>
      <p>Requested angle: ${state.requestedAngle}°</p>
      <p>Displayed angle: ${state.displayedAngle || "Unknown"}</p>
      ${image}
    </section>
  `;
}).join("");

const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>BLUCKY Inspection Report</title>
<style>
body {
  margin: 0;
  padding: 24px;
  background: #08111f;
  color: #e7f1ff;
  font-family: Arial, sans-serif;
}
h1 { color: #65b8ff; }
small { color: #91a9c5; }
.grid {
  display: grid;
  grid-template-columns: repeat(auto-fit,minmax(280px,1fr));
  gap: 18px;
  margin-top: 24px;
}
.card {
  padding: 15px;
  background: #111f32;
  border: 1px solid #29415e;
  border-radius: 14px;
}
.card img {
  width: 100%;
  border-radius: 8px;
  border: 1px solid #36516f;
}
a { color: #70bcff; }
pre {
  overflow: auto;
  background: #111f32;
  padding: 14px;
  border-radius: 10px;
}
</style>
</head>
<body>
<h1>BLUCKY PRIME / INSPECTION</h1>
<small>Virtual Laptop · Waterdrop Hinge</small>

<p>Inspection time: ${report.inspectedAt}</p>
<p>Website: <a href="${SITE_URL}">${SITE_URL}</a></p>

<h2>Captured States</h2>
<div class="grid">
${imageCards}
</div>

<h2>Inspection Summary</h2>
<pre>${JSON.stringify(report.summary, null, 2)}</pre>

<h2>Browser Errors</h2>
<pre>${JSON.stringify(report.errors, null, 2)}</pre>

<p><a href="report.json">Open full JSON report</a></p>
</body>
</html>`;

fs.writeFileSync(
  path.join(OUTPUT_DIR, "index.html"),
  html
);

await browser.close();

console.log("Inspection complete.");
console.log("Screenshots:", screenshots);
console.log("Report saved:", path.join(OUTPUT_DIR, "report.json"));
