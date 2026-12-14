import { reflection, vertex, fragment } from "./reflection.js";
import * as T from "three";
import { solver } from "./solver.js";
export async function flow({
  world,
  info,
  elevation,
  raster,
  path,
  n,
  mode,
  level,
  source,
  previous,
  film,
}) {
  let mask = raster(n);
  mask.fillStyle = "#fff";
  for (let [, min, rings] of info.buildings)
    if (min < 1) {
      path(mask, rings);
      mask.fill("evenodd");
      mask.lineWidth = 400 / n;
      mask.strokeStyle = "#fff";
      mask.stroke();
    }
  let walls = mask.getImageData(0, 0, n, n).data;
  mask.clearRect(-400, -400, 800, 800);
  for (let rings of info.water) {
    path(mask, rings);
    mask.fill("evenodd");
  }
  let wet = mask.getImageData(0, 0, n, n).data;
  let dx = 800 / n,
    data = new Float32Array(4 * n * n),
    sea = new Float32Array(n * n),
    queue = [],
    seen = new Uint8Array(n * n);
  function index(x, z) {
    return (
      Math.max(0, Math.min(n - 1, Math.floor((x + 400) / dx))) +
      n * Math.max(0, Math.min(n - 1, Math.floor((z + 400) / dx)))
    );
  }
  let geo = new T.PlaneGeometry(800 - dx, 800 - dx, n - 1, n - 1).rotateX(
      -Math.PI / 2,
    ),
    pos = geo.attributes.position;
  for (let i = 0; i < n * n; i++) {
    let x = pos.getX(i),
      z = pos.getZ(i),
      bed = elevation(x, z);
    pos.setY(i, bed);
    let solid = walls[i * 4 + 3] > 80;
    data[4 * i + 3] = solid ? 1e6 : bed;
    if (solid) continue;
    if (previous) {
      let j = previous.index(x, z) * 4;
      data.set(previous.data.subarray(j, j + 3), 4 * i);
    }
    if (
      wet[i * 4 + 3] > 128 ||
      i < n ||
      i >= n * n - n ||
      i % n === 0 ||
      i % n === n - 1
    ) {
      sea[i] = 1;
      if (mode === 0 && !previous && bed < level) {
        queue.push(i);
        seen[i] = 1;
      }
    }
  }
  for (let k = 0; k < queue.length; k++) {
    let i = queue[k];
    data[4 * i] = Math.max(0, (film ? 0 : level - 2) - data[4 * i + 3]);
    for (let j of [i - 1, i + 1, i - n, i + n])
      if (
        !seen[j] &&
        Math.abs((i % n) - (j % n)) <= 1 &&
        data[4 * j + 3] < (film ? 0 : level - 2)
      ) {
        seen[j] = 1;
        queue.push(j);
      }
  }
  let engine = await solver(
    n,
    n,
    data,
    sea,
    new URLSearchParams(location.search).has("gl"),
  );
  let tex = new T.DataTexture(data, n, n, T.RGBAFormat, T.FloatType);
  tex.needsUpdate = true;
  let mirror = reflection();
  let mat = new T.ShaderMaterial({
    transparent: false,
    side: T.DoubleSide,
    uniforms: {
      ...mirror.uniforms,
      field: { value: tex },
      time: { value: 0 },
      lightFactor: { value: 1 },
      rain: { value: mode === 1 ? 1 : 0 },
      res: { value: n },
      road: { value: world.children[0].material.map },
    },
    vertexShader: vertex,
    fragmentShader: fragment,
  });
  let surface = new T.Mesh(geo, mat);
  surface.frustumCulled = false;
  world.add(surface);
  let args = new Float32Array([
    0.01,
    mode === 1 ? 0.004 * dx * 0.01 : 0,
    mode === 0 ? level : -10000,
    0.15,
    (source[0] + 400) / dx,
    (source[1] + 400) / dx,
    mode === 2 ? 10 / dx : 0,
    (0.06 * dx) / 2,
  ]);
  let busy = false,
    dead = false,
    steps = 0;
  return {
    index,
    n,
    data,
    name: engine.name,
    get steps() {
      return steps;
    },
    reflect(renderer, scene, camera, ground, sun, plane) {
      mirror.draw(renderer, scene, camera, surface, ground, sun, plane, film);
    },
    async tick(t, hour, amount, seaLevel) {
      mat.uniforms.lightFactor.value =
        0.25 +
        0.75 *
          Math.min(
            1,
            Math.max(0, Math.sin(((hour - 6) * Math.PI) / 12) * 1.3 + 0.47),
          );
      mat.uniforms.time.value = t;
      if (busy || dead) return;
      busy = true;
      try {
        let count = engine.name === "WebGPU" ? 8 : 4;
        if (amount) count = amount;
        if (seaLevel != null) args[2] = seaLevel;
        await engine.step(count, args);
        steps += count;
        tex.needsUpdate = true;
      } finally {
        busy = false;
        if (dead) engine.dispose();
      }
    },
    dispose() {
      dead = true;
      world.remove(surface);
      geo.dispose();
      mat.dispose();
      tex.dispose();
      mirror.dispose();
      if (!busy) engine.dispose();
    },
  };
}
