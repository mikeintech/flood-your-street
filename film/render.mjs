import { chromium } from "playwright";
import fs from "node:fs";
const full = true;
fs.mkdirSync("renders/frames", { recursive: true });
let b = await chromium.launch({ channel: "chrome" }),
  p = await b.newPage({
    viewport: full
      ? { width: 1920, height: 1080 }
      : { width: 896, height: 504 },
  });
p.on("pageerror", (e) => console.log(e.message));
p.on("console", (m) => {
  if (m.type() === "error") console.log(m.text().slice(-2400));
});
try {
  await p.goto("http://localhost:5173/?film");
  await p.waitForFunction(() => window.stats?.()[0]);
  for (let i = 0; i < 300; i += full ? 1 : 30) {
    let img = await p.evaluate(
      async ([i, n]) => window.shot(i, n),
      [i, full ? 19 : 570],
    );
    fs.writeFileSync(
      "renders/" + (full ? "frames/" : "try") + i + ".jpg",
      Buffer.from(img, "base64"),
    );
    if (i % 30 === 0) console.log(i, await p.evaluate(() => window.stats()));
  }
} finally {
  await b.close();
}
