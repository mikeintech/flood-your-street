import { chromium } from "playwright";
const browser = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-webgpu"],
});
try {
  let page = await browser.newPage();
  page.on("console", (m) => console.log(m.text().slice(0, 500)));
  await page.goto("http://localhost:5173/");
  await page.evaluate(async () => {
    let { solver } = await import("/solver.js");
    for (let fallback of [false, true])
      for (let test of ["lake", "mass", "dam"]) {
        let dam = test === "dam",
          w = dam ? 512 : 32,
          h = dam ? 1 : 32,
          a = new Float32Array(w * h * 4);
        for (let i = 0; i < w * h; i++) {
          let x = i % w,
            y = Math.floor(i / w),
            z = dam
              ? 0
              : Math.round(50 * (Math.sin(x * 0.3) + Math.cos(y * 0.2))) / 64;
          a[i * 4 + 3] = z;
          a[i * 4] = dam
            ? x < w / 2
              ? 1
              : 0
            : Math.max(0, 1 - z + (test === "mass" && x < 10 ? 0.5 : 0));
        }
        let init = a.slice(),
          s = await solver(w, h, a, undefined, fallback);
        let steps = dam ? 3000 : 10000;
        for (let k = 0; k < steps; k += 250)
          await s.step(250, new Float32Array([0.01, 0, -10000, 0, 0, 0, 0, 0]));
        let before = 0,
          after = 0,
          err = 0,
          max = 0,
          c = Math.sqrt(9.81);
        for (let i = 0; i < a.length; i += 4) {
          before += init[i];
          after += a[i];
          max = Math.max(
            max,
            Math.abs(a[i] - init[i]),
            Math.abs(a[i + 1]),
            Math.abs(a[i + 2]),
          );
          let r = (i / 4 + 0.5 - w / 2) / 30;
          err += Math.abs(
            a[i] - (r < -c ? 1 : r > 2 * c ? 0 : (2 * c - r) ** 2 / (9 * 9.81)),
          );
        }
        let drift = Math.abs(after / before - 1) * 100;
        console.log(
          JSON.stringify({
            backend: s.name,
            test,
            steps,
            driftPercent: drift,
            ...(dam ? { MAE: err / w } : test === "lake" ? { max } : {}),
            pass: dam
              ? err / w < 0.03
              : test === "lake"
                ? max < 0.0001
                : drift < 0.1,
          }),
        );
        s.dispose();
      }
  });
} finally {
  await browser.close();
}
