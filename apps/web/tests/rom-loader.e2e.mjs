import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";
import { createValidTestRom } from "../../../packages/sameboy-wasm/tests/test-rom.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const WEB_DIR = path.resolve(__dirname, "..");
const HOST = "127.0.0.1";
const PORT = 4179;
const BASE_URL = ["http:", "", `${HOST}:${PORT}`].join("/");

function resolveChromeExecutable() {
  const candidates = [
    process.env.CHROME_PATH,
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/Applications/Chromium.app/Contents/MacOS/Chromium",
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
  ].filter(Boolean);

  for (const candidate of candidates) {
    if (existsSync(candidate)) {
      return candidate;
    }
  }
  return undefined;
}

async function waitForServer(url, timeoutMs = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // Server not ready yet
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`Timed out waiting for Vite server at ${url}`);
}

test("browser E2E: emulator lifecycle, local ROM load, error handling, and zero-upload network check", async (t) => {
  const viteProc = spawn(
    process.execPath,
    [
      path.resolve(WEB_DIR, "../../node_modules/vite/bin/vite.js"),
      "--host",
      HOST,
      "--port",
      String(PORT),
      "--strictPort",
    ],
    {
      cwd: WEB_DIR,
      stdio: ["ignore", "pipe", "pipe"],
    }
  );

  t.after(() => {
    viteProc.kill("SIGTERM");
  });

  await waitForServer(BASE_URL);

  const executablePath = resolveChromeExecutable();
  const browser = await chromium.launch({
    headless: true,
    ...(executablePath ? { executablePath } : {}),
  });

  t.after(async () => {
    await browser.close();
  });

  const page = await browser.newPage();
  const pageErrors = [];
  page.on("pageerror", (err) => pageErrors.push(err.message));

  await page.goto(BASE_URL, { waitUntil: "networkidle" });

  // 1. Create and destroy emulator instance without crashing or retaining it
  await page.getByTestId("create-emulator-btn").click();
  await page.waitForFunction(
    () =>
      document
        .querySelector('[data-testid="instance-status"]')
        ?.textContent?.includes("active")
  );
  assert.equal(
    await page.getByTestId("destroy-emulator-btn").isDisabled(),
    false
  );

  await page.getByTestId("destroy-emulator-btn").click();
  await page.waitForFunction(
    () =>
      document
        .querySelector('[data-testid="instance-status"]')
        ?.textContent?.includes("destroyed")
  );
  assert.equal(
    await page.getByTestId("destroy-emulator-btn").isDisabled(),
    true
  );
  assert.equal(
    await page.getByTestId("create-emulator-btn").isDisabled(),
    false
  );

  // 2. Empty file produces a clear visible error
  const fileInput = page.getByTestId("rom-file-input");
  await fileInput.setInputFiles({
    name: "empty.gb",
    mimeType: "application/octet-stream",
    buffer: Buffer.alloc(0),
  });
  const emptyError = await page.getByTestId("rom-error").textContent();
  assert.match(emptyError ?? "", /empty/i);

  // 3. Rejected extension produces a clear visible error
  await fileInput.setInputFiles({
    name: "notes.txt",
    mimeType: "text/plain",
    buffer: Buffer.from("not a rom"),
  });
  const rejectedError = await page.getByTestId("rom-error").textContent();
  assert.match(rejectedError ?? "", /unsupported file/i);

  // 4. Corrupt ROM header checksum produces a visible error from C wrapper
  const corruptRom = createValidTestRom("BAD CHECKSUM");
  corruptRom[0x14d] = (corruptRom[0x14d] ^ 0xff) & 0xff;
  await fileInput.setInputFiles({
    name: "corrupt.gb",
    mimeType: "application/octet-stream",
    buffer: Buffer.from(corruptRom),
  });
  const corruptError = await page.getByTestId("rom-error").textContent();
  assert.match(corruptError ?? "", /checksum/i);

  // 5. Select and load a valid permitted test ROM locally + verify ZERO network upload
  const outboundRequests = [];
  page.on("request", (req) => {
    outboundRequests.push({
      method: req.method(),
      url: req.url(),
      postDataLength: req.postDataBuffer()?.byteLength ?? 0,
    });
  });

  const validRom = createValidTestRom("PUPPETMON DEMO");
  await fileInput.setInputFiles({
    name: "puppetmon-demo.gb",
    mimeType: "application/octet-stream",
    buffer: Buffer.from(validRom),
  });

  await page.waitForSelector('[data-testid="rom-loaded-info"]');
  const loadedText = await page.getByTestId("rom-loaded-info").textContent();
  assert.match(loadedText ?? "", /PUPPETMON DEMO/);
  assert.match(loadedText ?? "", /32,768 bytes/);

  // Confirm no ROM bytes were uploaded over the network
  const uploadRequests = outboundRequests.filter(
    (r) => r.method !== "GET" || r.postDataLength > 0
  );
  assert.deepEqual(
    uploadRequests,
    [],
    `Unexpected upload network requests detected: ${JSON.stringify(uploadRequests)}`
  );
  assert.deepEqual(
    outboundRequests,
    [],
    `Expected zero network requests when loading local ROM, saw: ${JSON.stringify(outboundRequests)}`
  );

  // Cleanly destroy the instance at end of test
  await page.getByTestId("destroy-emulator-btn").click();
  await page.waitForFunction(
    () =>
      document
        .querySelector('[data-testid="instance-status"]')
        ?.textContent?.includes("destroyed")
  );
  assert.deepEqual(pageErrors, [], `Unexpected page errors: ${pageErrors.join("; ")}`);
});
