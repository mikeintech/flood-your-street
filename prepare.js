import { load, places } from "./data.js";
import { PNG } from "pngjs";
import fs from "node:fs";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
fs.mkdirSync(".cache", { recursive: true });
async function get(url) {
  let file = ".cache/" + url.replaceAll("/", "_");
  if (!fs.existsSync(file)) {
    let { stdout } = await promisify(execFile)(
      "curl",
      ["--max-time", "35", "--retry", "2", "--compressed", "-fsSL", url],
      { encoding: "buffer", maxBuffer: 20000000 },
    );
    fs.writeFileSync(file, stdout);
  }
  return fs.readFileSync(file);
}
for (let [i, [name, lat, lon]] of places.entries()) {
  if (fs.existsSync("public/data/" + i + ".json")) continue;
  try {
    let d = await load(lat, lon, get, (b) => PNG.sync.read(b).data);
    console.log(
      name,
      d.buildings.length,
      d.roads.length,
      d.water.length,
      Math.min(...d.heights),
      Math.max(...d.heights),
    );
    fs.writeFileSync("public/data/" + i + ".json", JSON.stringify(d));
  } catch (e) {
    console.error(name, e.message);
  }
}
