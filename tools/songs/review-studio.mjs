import assert from "node:assert/strict";
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { resolve, join, dirname } from "node:path";
import { chromium } from "@playwright/test";
import { createServer, build, preview } from "vite";
import { songFolders } from "./plugin.ts";

const out = resolve("tools/shots/songs1"),
  work = await mkdtemp(resolve(".local/studio-review-"));
const publicDir = join(work, "public"),
  serverOptions = { host: "127.0.0.1", port: 5192, strictPort: true };
const cfg = {
  configFile: false,
  base: "./",
  publicDir,
  cacheDir: join(work, "cache"),
  plugins: [songFolders()],
  logLevel: "error",
  optimizeDeps: {
    include: ["fft.js", "fflate"],
    entries: ["chart-maker.html"],
  },
  build: {
    outDir: join(work, "dist"),
    rollupOptions: { input: resolve("chart-maker.html") },
  },
};
const url = "http://127.0.0.1:5192/chart-maker.html",
  errors = [],
  report = { widths: [], checks: [] };
let server, browser, ctx, page;
async function startPage(options = {}, immersiveTouch = false) {
  ctx = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
    ...options,
  });
  page = await ctx.newPage();
  page.setDefaultTimeout(12000);
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  // Record the actual drawn bounds after every repaint, including edge notes and full Korean body labels.
  await page.addInitScript(() => {
    const p = CanvasRenderingContext2D.prototype,
      clear = p.clearRect,
      arc = p.arc,
      fillRect = p.fillRect,
      fillText = p.fillText;
    p.clearRect = function (...args) {
      if (this.canvas.id === "timeline") {
        window.marks = [];
        window.rulerTicks = 0;
      }
      return clear.apply(this, args);
    };
    p.fillRect = function (x, y, w, h) {
      if (this.canvas.id === "timeline" && y === 14 && w === 1 && h === 8)
        window.rulerTicks++;
      return fillRect.call(this, x, y, w, h);
    };
    p.arc = function (x, y, r, ...rest) {
      if (
        this.canvas.id === "timeline" &&
        ["#66e7b6", "#ff967e"].includes(this.fillStyle)
      )
        window.marks.push({ kind: "note", x, y, r });
      return arc.call(this, x, y, r, ...rest);
    };
    p.fillText = function (s, x, y, ...rest) {
      if (this.canvas.id === "timeline")
        window.marks.push({
          kind: "text",
          s,
          x,
          y,
          w: this.measureText(s).width,
        });
      return fillText.call(this, s, x, y, ...rest);
    };
  });
  if (immersiveTouch)
    await page.addInitScript(() =>
      Object.defineProperty(navigator, "xr", {
        value: { isSessionSupported: async (mode) => mode === "immersive-vr" },
      }),
    );
  await page.goto(url);
  await page.locator("#library-list li").first().waitFor();
  await page.evaluate(() => document.fonts.ready);
}
const loc = (id) => page.locator("#" + id);
const shot = (name, selector) =>
  selector
    ? page
        .locator(selector)
        .screenshot({ path: join(out, "c-" + name + ".png") })
    : page.screenshot({
        path: join(out, "c-" + name + ".png"),
        fullPage: true,
      });
const pick = (payload) => page.locator(".pick").first().setInputFiles(payload);
const title = "Bloodstained Bus Ride",
  id = "bloodstained-bus-ride";
const song = await readFile("public/songs/" + id + "/audio.mp3");
const track = { name: title + ".mp3", mimeType: "audio/mpeg", buffer: song };
const ready = () =>
  page.waitForFunction(
    () =>
      !document.querySelector("#workspace").hidden &&
      !document.querySelector("#zip").disabled,
  );
async function seek(t) {
  const w = loc("wave");
  await w.scrollIntoViewIfNeeded();
  const box = await w.boundingBox();
  await w.click({
    position: {
      x: (box.width * t) / Number(await w.getAttribute("aria-valuemax")),
      y: 35,
    },
  });
}
async function sizeCheck(width, height, label) {
  await page.setViewportSize({ width, height });
  await page.evaluate(
    () =>
      new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))),
  );
  const result = await page.evaluate(() => {
    const rect = (el) => el.getBoundingClientRect();
    const panels = [".monitor", ".mix"].map(
      (s) => rect(document.querySelector(s)).bottom,
    );
    const w = document.querySelector("#timeline").clientWidth,
      marks = window.marks;
    const notes = marks.filter((m) => m.kind === "note");
    const clipped = marks.filter((m) =>
      m.kind === "note"
        ? m.x - m.r < 0 || m.x + m.r > w
        : m.x < 0 || m.x + m.w > w + 0.1,
    );
    const touching = notes.some((a, i) =>
      notes
        .slice(i + 1)
        .some((b) => Math.hypot(a.x - b.x, a.y - b.y) <= a.r + b.r),
    );
    const cutControls = [...document.querySelectorAll("button,label,summary")]
      .filter((el) => el.offsetWidth && el.scrollWidth > el.clientWidth + 1)
      .map((el) => el.textContent.trim());
    const overflow = [...document.querySelectorAll("main *")]
      .filter((el) => {
        if (!el.getClientRects().length || el.closest("#rail")) return false;
        const r = rect(el);
        return r.right > innerWidth + 1 || r.left < -0.5;
      })
      .map((el) => el.id || el.className || el.tagName);
    return {
      pageWidth: document.documentElement.scrollWidth,
      viewport: innerWidth,
      clipped,
      touching,
      cutControls,
      overflow,
      bottomDifference: Math.abs(panels[0] - panels[1]),
    };
  });
  assert.equal(result.pageWidth, width);
  assert.deepEqual(result.clipped, []);
  assert.equal(result.touching, false);
  assert.deepEqual(result.cutControls, []);
  assert.deepEqual(result.overflow, []);
  if (width > 740) assert(result.bottomDifference < 1);
  report.widths.push({ label, width, height, ...result });
}
async function waitStatus(sub) {
  await page.waitForFunction(
    (v) => document.querySelector("#status").textContent.includes(v),
    sub,
  );
}
function wav(seconds) {
  const rate = 8000,
    count = Math.ceil(seconds * rate),
    b = Buffer.alloc(44 + count, 128);
  b.write("RIFF");
  b.writeUInt32LE(b.length - 8, 4);
  b.write("WAVEfmt ", 8);
  b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20);
  b.writeUInt16LE(1, 22);
  b.writeUInt32LE(rate, 24);
  b.writeUInt32LE(rate, 28);
  b.writeUInt16LE(1, 32);
  b.writeUInt16LE(8, 34);
  b.write("data", 36);
  b.writeUInt32LE(count, 40);
  return { name: "음원.wav", mimeType: "audio/wav", buffer: b };
}
async function fileError(payload, text) {
  await pick(payload);
  await page.waitForFunction(
    (t) => document.querySelector("#file-status").textContent.includes(t),
    text,
  );
}
try {
  await mkdir(out, { recursive: true });
  await mkdir(publicDir, { recursive: true });
  for (const path of [
    "songs",
    "fonts",
    "environments/lake/panorama.webp",
    "environments/coast/panorama.webp",
    "environments/isles/panorama.webp",
    "environments/probes/classic.png",
  ]) {
    await mkdir(dirname(join(publicDir, path)), { recursive: true });
    await cp(resolve("public", path), join(publicDir, path), {
      recursive: true,
    });
  }
  server = await createServer({
    ...cfg,
    server: {
      ...serverOptions,
      watch: { ignored: ["**/.local/**", "**/release/**"] },
    },
  });
  await server.listen();
  browser = await chromium.launch({
    channel: "chrome",
    args: ["--autoplay-policy=no-user-gesture-required"],
  });
  await startPage();
  await shot("01-start");
  await page.evaluate(() => {
    const d = new DataTransfer();
    d.items.add(new File(["x"], "음원.mp3"));
    document
      .querySelector("#drop")
      .dispatchEvent(
        new DragEvent("dragenter", {
          dataTransfer: d,
          bubbles: true,
          cancelable: true,
        }),
      );
  });
  await shot("02-drag", "#drop");
  await page.evaluate(() => {
    const d = new DataTransfer();
    d.items.add(new File(["x"], "음원.mp3"));
    dispatchEvent(new DragEvent("dragleave", { dataTransfer: d }));
  });
  await fileError(
    { name: "노트.txt", mimeType: "text/plain", buffer: Buffer.from("text") },
    "형식",
  );
  await shot("10-error");
  await fileError(
    {
      name: "손상.mp3",
      mimeType: "audio/mpeg",
      buffer: Buffer.from("not audio"),
    },
    "읽지 못",
  );
  await fileError(wav(901), "너무 길어");
  await fileError(wav(3), "소리가 들리지");
  await pick(track);
  await loc("cancel").click();
  await loc("drop").waitFor();
  assert(await loc("workspace").isHidden());
  await pick(track);
  await page.waitForFunction(
    () =>
      document.querySelector("#progress-label").textContent === "박자 찾는 중",
  );
  await shot("03-analysis", "#progress-panel");
  await ready();
  assert(await loc("disk").evaluate((b) => b.classList.contains("primary")));
  const auto = [
    await loc("bpm").inputValue(),
    await loc("offset").inputValue(),
  ];
  assert(/^\d+\.\d\d$/.test(auto[0]));
  assert(/^-?\d+$/.test(auto[1]));
  await page.getByRole("button", { name: "첫 박 1밀리초 늦추기" }).click();
  assert.equal(+(await loc("offset").inputValue()), Number(auto[1]) + 1);
  await loc("tap").click();
  await page.waitForTimeout(480);
  await loc("tap").click();
  assert((await loc("tap-result").textContent()).includes("2회"));
  await loc("reset").click();
  assert.equal(await loc("bpm").inputValue(), auto[0]);
  assert.equal(await loc("offset").inputValue(), auto[1]);
  await loc("tab-normal").click();
  await page.keyboard.press("ArrowRight");
  assert.equal(await loc("tab-hard").getAttribute("aria-selected"), "true");
  const sliders = await page
    .locator("#sliders input")
    .evaluateAll((arr) =>
      arr.map((el) => [el.min, el.max, el.step, el.value, el.offsetWidth]),
    );
  assert.deepEqual(
    sliders.map((s) => s.slice(0, 3)),
    Array(3).fill(["40", "190", "1"]),
  );
  assert.deepEqual(
    sliders.map((s) => s[3]),
    ["70", "110", "149"],
  );
  assert.equal(new Set(sliders.map((s) => s[4])).size, 1);
  await page.locator("#environment label").filter({ hasText: "호수" }).click();
  await loc("artist").fill("VR Gym");
  await ready();
  const metaPath = join(publicDir, "songs", id, "song.json"),
    original = await readFile(metaPath, "utf8");
  await loc("disk").click();
  await shot("overwrite-confirm", "#confirm");
  await loc("confirm").getByText("취소", { exact: true }).click();
  assert.equal(await readFile(metaPath, "utf8"), original);
  await loc("disk").click();
  await loc("confirm-yes").click();
  await waitStatus("추가했어요");
  assert.equal(JSON.parse(await readFile(metaPath, "utf8")).artist, "VR Gym");
  await shot("07-export-dev", ".export");
  await loc("device").click();
  await waitStatus("이 기기에 저장");
  await loc("device").click();
  await loc("confirm-yes").click();
  await waitStatus("이 기기에 저장");
  await shot("09-library", ".library");
  const dl = page.waitForEvent("download");
  await loc("zip").click();
  assert.equal((await dl).suggestedFilename(), id + ".zip");
  await waitStatus("압축 파일을 받았어요");
  await page.locator(".library .danger").click();
  await shot("delete-confirm", "#confirm");
  await loc("confirm").getByText("취소", { exact: true }).click();
  assert.equal(await page.locator(".library .danger").count(), 1);
  await page.locator(".library .danger").click();
  await loc("confirm-yes").click();
  await page.locator(".library .danger").waitFor({ state: "hidden" });
  const chart = JSON.parse(
    await readFile(join(publicDir, "songs", id, "chart.hard.json"), "utf8"),
  );
  const mode = (v) => page.locator('.zoom button[data-bars="' + v + '"]');
  const duration = chart.duration,
    bar = 240 / chart.bpm;
  async function range() {
    return loc("scroll").evaluate((el) => {
      const canvas = document.querySelector("#timeline");
      const span = Number(
        document.querySelector("#wave").getAttribute("aria-valuemax"),
      );
      const scale =
        (document.querySelector("#rail").getBoundingClientRect().width - 76) /
        span;
      return {
        start: el.scrollLeft / scale,
        length: (canvas.clientWidth - 76) / scale,
        px: scale,
      };
    });
  }
  async function assertBars(bars) {
    await page.evaluate(
      () =>
        new Promise((r) =>
          requestAnimationFrame(() => requestAnimationFrame(r)),
        ),
    );
    assert.equal(await mode(bars).getAttribute("aria-pressed"), "true");
    const r = await range();
    assert(
      Math.abs(r.length - (bars === "all" ? duration : Number(bars) * bar)) <
        0.08,
    );
    const ticks = await page.evaluate(() => window.rulerTicks);
    assert(
      ticks >=
        Math.floor(
          (bars === "all" ? duration : Number(bars) * bar) / bar + 1e-8,
        ),
      "Every visible measure needs a time tick",
    );
  }
  await page.locator(".notation summary").click();
  await seek(34);
  for (const [width, height, label, bars] of [
    [1440, 1000, "desktop", 8],
    [1024, 768, "Quest width", 8],
    [390, 844, "phone", 4],
  ]) {
    await sizeCheck(width, height, label);
    await assertBars(bars);
    await shot("editor-" + width);
  }
  await page.setViewportSize({ width: 1440, height: 1000 });
  await assertBars(8);
  await shot("timeline-8", ".monitor");
  const r0 = await range(),
    wave = loc("wave");
  await wave.scrollIntoViewIfNeeded();
  const box = await wave.boundingBox();
  const x = box.x + (box.width * (r0.start + r0.length / 2)) / duration,
    y = box.y + 36,
    beforeTime = +(await wave.getAttribute("aria-valuenow"));
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + box.width * 0.22, y, { steps: 9 });
  await page.mouse.up();
  assert(Math.abs((await range()).start - r0.start - duration * 0.22) < 0.5);
  assert.equal(+(await wave.getAttribute("aria-valuenow")), beforeTime);
  await shot("wave-window", ".wave-wrap");
  await loc("scroll").hover();
  const old = (await range()).start;
  await page.mouse.wheel(0, 230);
  await page.waitForTimeout(140);
  assert((await range()).start > old + 1);
  for (const bars of ["2", "4", "8", "16", "all"]) {
    await mode(bars).click();
    await assertBars(bars);
    await sizeCheck(1440, 1000, "range " + bars);
  }
  await shot("timeline-all", ".monitor");
  await mode(2).click();
  // Start playback outside the manually browsed window; the cursor should immediately come into view.
  await loc("bar-next").click();
  await loc("bar-next").click();
  await loc("bar-next").click();
  await loc("play").click();
  await page.waitForTimeout(330);
  await loc("play").click();
  const visible = await range(),
    cursor = Number(await wave.getAttribute("aria-valuenow"));
  assert(
    cursor >= visible.start - 0.08 &&
      cursor <= visible.start + visible.length + 0.08,
  );
  for (const width of [1024, 390])
    for (const bars of [2, 4, 8, 16, "all"]) {
      await mode(bars).click();
      await sizeCheck(width, 844, "range " + bars);
      await assertBars(bars);
    }
  // Exact same desktop width, local server and touch headset: the headset action wins.
  await ctx.close();
  await startPage(
    {
      viewport: { width: 1440, height: 1000 },
      hasTouch: true,
      isMobile: true,
      userAgent: "Mozilla/5.0 (Linux; Android) Mobile Safari",
    },
    true,
  );
  await pick(track);
  await ready();
  assert(await loc("device").evaluate((b) => b.classList.contains("primary")));
  await ctx.close();
  ctx = undefined;
  await server.close();
  server = undefined;
  process.env.NODE_ENV = "production";
  await build(cfg);
  server = await preview({ ...cfg, preview: serverOptions });
  await startPage();
  await pick(track);
  await ready();
  assert(await loc("disk").isDisabled());
  assert(await loc("zip").evaluate((b) => b.classList.contains("primary")));
  await shot("export-pc", ".export");
  await ctx.close();
  ctx = undefined;
  await startPage({
    viewport: { width: 1024, height: 768 },
    hasTouch: true,
    userAgent:
      "Mozilla/5.0 (Linux; Android; Quest) OculusBrowser/34.0 Chrome/131 Mobile VR Safari/537.36",
  });
  await pick(track);
  await ready();
  assert(await loc("device").evaluate((b) => b.classList.contains("primary")));
  await shot("export-quest", ".export");
  await mode(4).click();
  await seek(35);
  const session = await ctx.newCDPSession(page);
  await loc("timeline").scrollIntoViewIfNeeded();
  const tbox = await loc("timeline").boundingBox(),
    sx = tbox.x + tbox.width * 0.7,
    sy = tbox.y + 100,
    start = await range();
  await session.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: [{ x: sx, y: sy }],
  });
  for (let i = 1; i <= 8; i++) {
    await session.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: [{ x: sx - i * 14, y: sy }],
    });
    await page.waitForTimeout(12);
  }
  await session.send("Input.dispatchTouchEvent", {
    type: "touchEnd",
    touchPoints: [],
  });
  await page.waitForTimeout(160);
  assert((await range()).start > start.start + 0.3);
  assert.deepEqual(errors, []);
  report.consoleErrors = errors;
  report.checks = [
    "취소 및 재분석",
    "잘못된 형식·손상·시간 초과·무음",
    "박자 미세 조정·복원·탭",
    "공통 눈금과 난이도 강조",
    "두 저장 위치 덮어쓰기",
    "ZIP 다운로드",
    "기기 곡 삭제·취소",
    "가로 스크롤·확대·재생",
    "세 환경의 주 버튼",
  ];
  console.log(
    "Studio acceptance passed",
    report.widths.map((r) => r.width),
  );
} finally {
  await ctx?.close();
  await browser?.close();
  await server?.close();
  if (dirname(work) === resolve(".local"))
    await rm(work, { recursive: true, force: true, maxRetries: 3 });
}
await writeFile(
  join(out, "c-review.json"),
  JSON.stringify(report, null, 2) + "\n",
);
