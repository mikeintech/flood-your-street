import { chromium } from "playwright";
const browser = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-webgpu"],
});
try {
  const page = await browser.newPage({
    viewport: { width: 1152, height: 720 },
  });
  page.on("pageerror", (e) => console.log(e.message));
  page.on("console", (m) => {
    if (["warning", "error"].includes(m.type()))
      console.log(m.text().slice(0, 1500));
  });
  await page.goto(
    (process.env.URL || "http://localhost:5173/") + (process.env.HASH || ""),
  );
  await page.waitForTimeout(1900);
  console.log(
    await page.locator("#status").innerText(),
    await page.evaluate(async () => !!(await navigator.gpu?.requestAdapter())),
  );
  console.log(await page.evaluate(() => window.stats()));
  await page.screenshot({ path: "evidence/preview.jpg" });
  if (process.env.TEST) {
    for (let b of ["Cloudburst", "Breach", "Walk", "Orbit", "Sea rise"]) {
      await page.getByRole("button", { name: b, exact: true }).click();
      await page.waitForTimeout(550);
      console.log(b, await page.evaluate(() => window.stats()));
    }
  }
  if (process.env.SEARCH) {
    await page.fill("form input", process.env.SEARCH);
    await page.press("form input", "Enter");
    await page.waitForTimeout(6500);
    console.log(
      await page.locator("h1").innerText(),
      await page.locator("#status").innerText(),
    );
  }
} finally {
  await browser.close();
}
