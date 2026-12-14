import { VectorTile, classifyRings } from "@mapbox/vector-tile";
import { PbfReader } from "pbf";
import clip from "polygon-clipping";
export const places = [
  ["Lower Manhattan", 40.7036, -74.012],
  ["Venice", 45.434, 12.339],
  ["Amsterdam", 52.373, 4.894],
  ["Miami Beach", 25.779, -80.131],
  ["Jakarta", -6.135, 106.814],
  ["New Orleans", 29.955, -90.064],
  ["Lombard Street", 37.8021, -122.4187],
  ["Tower Bridge", 51.5055, -0.0754],
  ["Iowa farmland", 42.06, -93.71],
];
export async function load(lat, lon, get, pixels) {
  const c = Math.cos((lat * Math.PI) / 180),
    size = 40075016.686 * c,
    u = 0.5 + lon / 360,
    v = 0.5 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / (2 * Math.PI);
  let buildings = [],
    roads = [],
    water = [],
    heights = [],
    url = JSON.parse(
      new TextDecoder().decode(
        await get("https://tiles.openfreemap.org/planet"),
      ),
    ).tiles[0];
  async function tiles(z, r, fn) {
    let n = 2 ** z,
      w = size / n,
      X = u * n,
      Y = v * n,
      jobs = [];
    for (let x = Math.floor(X - r / w); x <= X + r / w; x++)
      for (let y = Math.floor(Y - r / w); y <= Y + r / w; y++)
        jobs.push(fn((x + n) % n, y, (x - X) * w, (y - Y) * w, w));
    await Promise.all(jobs);
  }
  await Promise.all([
    tiles(14, 400, async (x, y, a, b, w) => {
      let layers = new VectorTile(
        new PbfReader(
          await get(url.replace("{z}", 14).replace("{x}", x).replace("{y}", y)),
        ),
      ).layers;
      for (let name of ["building", "transportation", "water"]) {
        let l = layers[name];
        if (!l) continue;
        for (let i = 0; i < l.length; i++) {
          let f = l.feature(i),
            p = f.properties,
            g = f.loadGeometry(),
            s = w / f.extent;
          let point = (t) => [
            +(a + t.x * s).toFixed(2),
            +(b + t.y * s).toFixed(2),
          ];
          if (name === "transportation") {
            if (
              f.type === 2 &&
              !["ferry", "rail", "transit", "aerialway"].includes(p.class) &&
              p.brunnel !== "tunnel"
            )
              for (let line of g) {
                let path = line.map(point);
                if (
                  path.some(
                    ([xx, yy]) => Math.max(Math.abs(xx), Math.abs(yy)) < 550,
                  )
                )
                  roads.push([p.class, path]);
              }
            continue;
          }
          if (f.type !== 3 || p.hide_3d) continue;
          let left = Math.max(-400, a),
            right = Math.min(400, a + w),
            top = Math.max(-400, b),
            bottom = Math.min(400, b + w);
          for (let poly of classifyRings(g)) {
            let rings = poly.map((r) => r.map(point));
            if (
              [0, 1].some(
                (k) =>
                  rings[0].every((t) => t[k] < (k ? top : left)) ||
                  rings[0].every((t) => t[k] > (k ? bottom : right)),
              )
            )
              continue;
            for (let part of clip.intersection(rings, [
              [
                [left, top],
                [right, top],
                [right, bottom],
                [left, bottom],
                [left, top],
              ],
            ])) {
              if (name === "water") water.push(part);
              else
                buildings.push([
                  p.render_height || 6,
                  p.render_min_height || 0,
                  part,
                ]);
            }
          }
        }
      }
    }),
    (async () => {
      let n = 8192,
        w = size / n,
        X = u * n,
        Y = v * n,
        m = {};
      await tiles(13, 450, async (x, y) => {
        m[x + "," + y] = await pixels(
          await get(
            "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/13/" +
              x +
              "/" +
              y +
              ".png",
          ),
        );
      });
      function sample(x, y) {
        let d = m[(((x >> 8) + n) % n) + "," + (y >> 8)],
          i = ((x & 255) + 256 * (y & 255)) * 4;
        return d[i] * 256 + d[i + 1] + d[i + 2] / 256 - 32768;
      }
      for (let j = 0; j <= 100; j++)
        for (let i = 0; i <= 100; i++) {
          let x = (X + (i * 8 - 400) / w) * 256 - 0.5,
            y = (Y + (j * 8 - 400) / w) * 256 - 0.5,
            A = Math.floor(x),
            B = Math.floor(y),
            t = x - A,
            r = y - B;
          heights.push(
            +(
              (1 - r) * ((1 - t) * sample(A, B) + t * sample(A + 1, B)) +
              r * ((1 - t) * sample(A, B + 1) + t * sample(A + 1, B + 1))
            ).toFixed(3),
          );
        }
    })(),
  ]);
  return { buildings, roads, water, heights };
}
