import { chromium } from "playwright";
let b = await chromium.launch({ channel: "chrome" });
try {
  let page = await b.newPage({
    permissions: ["clipboard-read", "clipboard-write"],
  });
  page.on("pageerror", (e) => console.log(e));
  await page.goto("http://localhost:5173/");
  await page.waitForFunction(() => window.stats?.()[2] > 0);
  await page.click("nav button:nth-child(2)");
  await page.waitForFunction(
    () => document.querySelector("h1").textContent === "Venice",
  );
  await page.click("#modes button:nth-child(3)");
  await page.waitForTimeout(650);
  await page.mouse.click(760, 390);
  await page.waitForTimeout(500);
  await page.click("#share");
  await page.waitForTimeout(250);
  let link = await page.evaluate(() => navigator.clipboard.readText());
  console.log("clipboard matches", page.url() === link);
  await page.reload();
  await page.waitForFunction(() => window.stats?.()[2] > 0);
  console.log(await page.locator("section").innerText());
  let dl = page.waitForEvent("download");
  await page.click("#record");
  await (await dl).saveAs("evidence/clip.webm");
} finally {
  await b.close();
}
