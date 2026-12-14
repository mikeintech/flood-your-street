import { chromium } from "playwright";
import { places } from "./data.js";
import fs from "node:fs";
let b = await chromium.launch({ channel: "chrome" }),
  results = [];
try {
  for (let i of (process.env.ONLY || "036789").split("").map(Number)) {
    let phone = i === 9,
      p = places[phone ? 0 : i],
      page = await b.newPage({
        viewport: phone
          ? { width: 390, height: 844 }
          : { width: 1280, height: 800 },
      });
    page.on("pageerror", (e) => console.log(e.message));
    page.on("console", (m) => {
      if (m.type() === "error") console.log(m.text().slice(0, 400));
    });
    let state = {
      p,
      mode: i === 6 || i === 8 ? 1 : 0,
      level: 7,
      source: [0, 0],
      hour: 17,
      walk: false,
      position: [-385, 285, 295],
      target: [0, 30, 0],
      eye: [0, 0, 0],
      yaw: 0,
      pitch: 0,
    };
    if (i === 8) {
      state.position[1] += 304;
      state.target[1] += 304;
    }
    let address =
      (process.env.URL || "http://localhost:5173/") +
      (phone || !i ? "" : "#" + encodeURIComponent(JSON.stringify(state)));
    await page.goto(address);
    await page.waitForFunction(() => window.stats?.()[2] > 0);
    let start = await page.evaluate(() => performance.now());
    await page.waitForTimeout(3300);
    let result = await page.evaluate(async () => {
      let start = performance.now(),
        frames = 0;
      while (performance.now() - start < 3000) {
        await new Promise(requestAnimationFrame);
        frames++;
      }
      let gl = document.querySelector("canvas").getContext("webgl2");
      return {
        fps: +((frames * 1000) / (performance.now() - start)).toFixed(1),
        stats: window.stats(),
        gpu: gl.getParameter(
          gl.getExtension("WEBGL_debug_renderer_info").UNMASKED_RENDERER_WEBGL,
        ),
      };
    });
    let name = phone ? "phone" : p[0];
    results.push({ name, firstStepsMs: Math.round(start), ...result });
    console.log(results.at(-1));
    await page.screenshot({ path: "evidence/" + i + ".jpg", quality: 91 });
    await page.close();
  }
  fs.writeFileSync(
    "evidence/" + (process.env.ONLY ? "sample" : "results") + ".json",
    JSON.stringify(results, null, 2),
  );
} finally {
  await b.close();
}
