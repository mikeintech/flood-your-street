import { rooftops, streets, facade, atmosphere, traffic } from "./effects.js";
import { flow } from "./flow.js";
import * as T from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { places, load } from "./data.js";
const film =
  import.meta.env.DEV && new URLSearchParams(location.search).has("film");
const $ = (s) => document.querySelector(s),
  status = $("#status"),
  renderer = new T.WebGLRenderer({
    antialias: film,
    preserveDrawingBuffer: film,
  }),
  canvas = renderer.domElement;
document.body.prepend(canvas);
const scene = new T.Scene(),
  camera = new T.PerspectiveCamera(52, 1, 0.4, 4000),
  controls = new OrbitControls(camera, canvas);
camera.position.set(-385, 285, 295);
controls.target.set(0, 30, 0);
controls.maxPolarAngle = 1.53;
controls.maxDistance = 900;
controls.enableDamping = true;
scene.background = new T.Color(0xffdfbf);
scene.fog = new T.FogExp2(0xf9dbc8, 0.00092);
let sun = new T.DirectionalLight(0xffdda0, 2.4),
  sky = new T.HemisphereLight(0xfffafa, 0x8f9bb3, 1.65);
sun.position.set(-500, 450, 100);
scene.add(sun, sky);
function resize() {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
}
onresize = resize;
resize();
let floats,
  hour = 17;
let light = atmosphere(scene, renderer, sun, sky);
light(hour);
$("#hour").oninput = (e) => {
  hour = +e.target.value;
  light(hour);
  $("#clock").textContent = hour + ":00";
};
let world,
  ground,
  blocks,
  grid,
  info,
  locationName,
  selection,
  version = 0;
function elevation(x, z) {
  let a = T.MathUtils.clamp((x + 400) / 8, 0, 99.999),
    b = T.MathUtils.clamp((z + 400) / 8, 0, 99.999),
    i = Math.floor(a) + 101 * Math.floor(b),
    u = a % 1,
    v = b % 1;
  return (
    (1 - v) * ((1 - u) * grid[i] + u * grid[i + 1]) +
    v * ((1 - u) * grid[i + 101] + u * grid[i + 102])
  );
}
function raster(n) {
  let el = document.createElement("canvas");
  el.width = el.height = n;
  let ctx = el.getContext("2d", { willReadFrequently: n <= 400 });
  ctx.scale(n / 800, n / 800);
  ctx.translate(400, 400);
  return ctx;
}
function path(ctx, rings) {
  ctx.beginPath();
  for (let r of rings) {
    ctx.moveTo(...r[0]);
    for (let p of r) ctx.lineTo(...p);
  }
}
function mesh(geometry, material) {
  let m = new T.Mesh(geometry, material);
  world.add(m);
  return m;
}
let spans = [];
function build(d) {
  if (world) {
    scene.remove(world);
    world.traverse((o) => {
      o.geometry?.dispose();
      o.material?.map?.dispose();
      o.material?.dispose();
    });
  }
  scene.add((world = new T.Group()));
  info = d;
  grid = d.heights.map((h, i, arr) => {
    let values = [];
    for (let j = -2; j <= 2; j++)
      for (let k = -2; k <= 2; k++) {
        let t = arr[i + 101 * j + k];
        if (t != null && (i % 101) + k >= 0 && (i % 101) + k <= 100)
          values.push(t);
      }
    let med = values.sort((a, b) => a - b)[values.length >> 1];
    return Math.abs(h - med) > 12 ? med : h;
  });
  let sorted = [...grid].sort((a, b) => a - b),
    low = sorted[505] - 15,
    high = sorted[9690] + 20;
  grid = grid.map((h) => T.MathUtils.clamp(h, low, high));
  let ctx = raster(film ? 4096 : 2048);
  ctx.fillStyle = "#918e86";
  ctx.fillRect(-400, -400, 800, 800);
  ctx.lineJoin = "round";
  for (let pass = 0; pass < 3; pass++)
    for (let [type, line] of d.roads) {
      let walk = ["path", "track"].includes(type),
        width = walk ? 1.9 : type === "minor" ? 8 : 11;
      if (pass === 2 && walk) continue;
      path(ctx, [line]);
      ctx.lineWidth = pass === 0 ? width + 1.25 : pass === 1 ? width : 0.185;
      ctx.strokeStyle =
        pass === 0
          ? "#c8bfb3"
          : pass === 1
            ? walk
              ? "#a49f98"
              : "#393e44"
            : type === "minor"
              ? "#f5f0d7"
              : "#edb44f";
      ctx.setLineDash(pass === 2 ? [3, 4] : []);
      ctx.stroke();
    }
  ctx.setLineDash([]);
  let pixels = ctx.getImageData(0, 0, ctx.canvas.width, ctx.canvas.height);
  for (let i = 0; i < pixels.data.length; i += 4) {
    let r = (Math.random() - 0.5) * 20;
    pixels.data[i] += r;
    pixels.data[i + 1] += r;
    pixels.data[i + 2] += r;
  }
  ctx.putImageData(pixels, 0, 0);
  for (let r of d.water) {
    path(ctx, r);
    ctx.fillStyle = "#236580";
    ctx.fill("evenodd");
  }
  ctx.shadowBlur = 12;
  ctx.shadowColor = "#15212b";
  ctx.fillStyle = "#172531";
  for (let [, min, r] of d.buildings)
    if (!min) {
      path(ctx, r);
      ctx.fill("evenodd");
    }
  let map = new T.CanvasTexture(ctx.canvas);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 4;
  let geo = new T.PlaneGeometry(800, 800, 100, 100).rotateX(-Math.PI / 2);
  grid.forEach((h, i) => geo.attributes.position.setY(i, h));
  geo.computeVertexNormals();
  ground = mesh(geo, new T.MeshStandardMaterial({ map }));
  let gs = [],
    count = 0;
  spans = [];
  blocks = null;
  for (let [height, min, rings] of d.buildings) {
    let paths = rings.map((r) => r.map(([x, z]) => new T.Vector2(x, -z))),
      s = new T.Shape(paths[0]);
    s.holes = paths.slice(1).map((p) => new T.Path(p));
    let h = rings[0].map((p) => elevation(...p)),
      base = Math.min(...h) + (min || -1),
      top = Math.max(...h) + height;
    let g = new T.ExtrudeGeometry(s, { depth: top - base, bevelEnabled: false })
      .rotateX(-Math.PI / 2)
      .translate(0, base, 0);
    let col = new T.Color(height === 6 || height === 10 ? 0x9eb2be : 0xd4c5b4),
      colors = new Float32Array(g.attributes.position.count * 3);
    for (let i = 0; i < colors.length; i += 3) col.toArray(colors, i);
    g.setAttribute("color", new T.BufferAttribute(colors, 3));
    let meta = new Float32Array(colors.length);
    let seed =
      Math.abs(
        Math.sin(rings[0][0][0] * 18.27 + rings[0][0][1] * 7.23) * 721.1,
      ) % 1;
    for (let i = 0; i < colors.length; i += 3) {
      meta[i] = base;
      meta[i + 1] = top;
      meta[i + 2] = seed;
    }
    g.setAttribute("parcel", new T.BufferAttribute(meta, 3));
    gs.push(g);
    count += colors.length / 9;
    spans.push(count);
  }
  if (gs.length) blocks = mesh(mergeGeometries(gs), facade());
  if (blocks) blocks.castShadow = blocks.receiveShadow = true;
  ground.receiveShadow = true;
  light(hour);
  streets(world, d, elevation);
  rooftops(world, d, elevation);
  floats = traffic(world, d, elevation);
  $("h1").textContent = locationName;
  status.textContent = gs.length
    ? "Cool tint · likely default height   /   Other heights unverified"
    : "No mapped buildings here";
  $("aside").hidden = true;
}
async function get(url) {
  let r = await fetch(url);
  if (!r.ok)
    throw Error("Data unavailable • " + new URL(url, location.href).hostname);
  return new Uint8Array(await r.arrayBuffer());
}
async function pixels(b) {
  let img = await createImageBitmap(new Blob([b]), {
      colorSpaceConversion: "none",
    }),
    ctx = raster(256);
  ctx.resetTransform();
  ctx.drawImage(img, 0, 0);
  return ctx.getImageData(0, 0, 256, 256).data;
}
async function go(p) {
  if (!saved && location.hash)
    history.replaceState(null, "", location.pathname + location.search);
  let id = ++version,
    [name, lat, lon] = p,
    i = places.findIndex((q) => q[1] === lat && q[2] === lon);
  status.textContent = "Loading " + name + "…";
  try {
    let d =
      i < 0
        ? await load(lat, lon, get, pixels)
        : JSON.parse(
            new TextDecoder().decode(await get("./data/" + i + ".json")),
          );
    if (id !== version) return;
    locationName = name;
    selection = p;
    build(d);
    setCam(walk);
    restore();
    restart();
  } catch (e) {
    console.error(e);
    if (id === version)
      status.textContent = "Map or terrain failed to load. " + e.message;
  }
}
let timer,
  last = 0;
$("form").onsubmit = (e) => {
  e.preventDefault();
  clearTimeout(timer);
  let q = $("input").value.trim();
  timer = setTimeout(
    async () => {
      try {
        let p =
          places.find((p) => p[0].toLowerCase() === q.toLowerCase()) ||
          JSON.parse(localStorage.getItem("place2:" + q));
        if (!p) {
          last = Date.now();
          status.textContent = "Searching…";
          let number = q.match(/^([0-9]+[a-z]?)\s+/i)?.[1];
          let ordinals = [
            "first",
            "second",
            "third",
            "fourth",
            "fifth",
            "sixth",
            "seventh",
            "eighth",
            "ninth",
            "tenth",
          ];
          let query = number
            ? q.replace(
                /\b(first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth)(?=\s+(?:avenue|street|ave|st)\b)/gi,
                (word) => {
                  let n = ordinals.indexOf(word.toLowerCase()) + 1;
                  return n + (["", "st", "nd", "rd"][n] || "th");
                },
              )
            : q;
          let matches = JSON.parse(
            new TextDecoder().decode(
              await get(
                "https://photon.komoot.io/api/?limit=5&q=" +
                  encodeURIComponent(query),
              ),
            ),
          ).features;
          let f = number
            ? matches.find(
                ({ properties: a }) =>
                  a.housenumber?.toLowerCase() === number.toLowerCase(),
              )
            : matches[0];
          if (number && !f)
            throw Error("No matching house number. Try a landmark or street.");
          if (!f) throw Error("No result. Try a nearby address.");
          let a = f.properties;
          p = [
            [
              a.name || [a.housenumber, a.street].filter(Boolean).join(" "),
              a.city,
              a.country,
            ]
              .filter(Boolean)
              .join(", "),
            ...f.geometry.coordinates.reverse(),
          ];
          localStorage.setItem("place2:" + q, JSON.stringify(p));
        }
        go(p);
      } catch (err) {
        status.textContent = err.message;
      }
    },
    Math.max(450, last + 1500 - Date.now()),
  );
};

function draw(plane) {
  sim?.reflect(renderer, scene, camera, ground, sun, plane);
  renderer.render(scene, camera);
}
if (!film)
  renderer.setAnimationLoop((t) => {
    if (screenBox.open) {
      interval = t;
      frames = 0;
      return;
    }
    animate(t);
    draw(mode === 0 ? level : grid?.[5100] || 0);
    capture?.();
  });
let sim,
  serial = 0,
  n = innerWidth < 700 ? 256 : 400,
  mode = 0,
  level = 7,
  source = [0, 0];
async function restart(previous) {
  let id = ++serial;
  interval = performance.now();
  frames = 0;
  sim?.dispose();
  sim = null;
  try {
    let next = await flow({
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
    });
    if (id !== serial) return next.dispose();
    sim = next;
    $("#readout").textContent =
      "800 M × 800 M   /   " + n + "²   /   " + sim.name;
    hint();
  } catch (e) {
    console.error(e);
    status.textContent = "Water simulation unavailable • " + e.message;
  }
}
window.stats = () => [
  sim?.name,
  sim?.n,
  sim?.steps,
  sim?.data.filter((v, i) => i % 4 === 0 && v > 0.02).length,
];
let walk = false,
  paused = false,
  keys = {},
  lastTime = 0,
  fly = 0,
  drag,
  probe;
let eye = new T.Vector3(),
  yaw = 0,
  pitch = 0;
function buttons(id, i) {
  [...$(id).children].forEach((b, k) => b.classList.toggle("active", k === i));
}
function hint() {
  $("#sea").hidden = mode !== 0;
  $("#hint").textContent =
    [
      level <= Math.min(...grid)
        ? "Terrain above selected level. Try a cloudburst."
        : "Water enters at low edges and mapped water.",
      "Accelerated rainfall · 4 mm per simulated second.",
      "Tap the map to move the water source.",
    ][mode] +
    (walk
      ? " Drag to look. WASD or tap to move."
      : " Tap a building for depth.");
}
function free(x, z) {
  return (
    sim &&
    Math.max(Math.abs(x), Math.abs(z)) < 396 &&
    sim.data[sim.index(x, z) * 4 + 3] < 9e5
  );
}
function near(x, z) {
  if (free(x, z)) return [x, z];
  for (let r = 2; r < 390; r += 2)
    for (let a = 0; a < 6.28; a += 0.18)
      if (free(x + r * Math.cos(a), z + r * Math.sin(a)))
        return [x + r * Math.cos(a), z + r * Math.sin(a)];
  return [x, z];
}
function setCam(v) {
  walk = v;
  controls.enabled = !v;
  buttons("#cams", +walk);
  hint();
  if (walk) {
    let pts = info.roads
      .filter((r) => !["path", "track"].includes(r[0]))
      .flatMap((r) => r[1])
      .sort((a, b) => Math.hypot(...a) - Math.hypot(...b));
    let [x, z] = pts.find((p) => free(...p)) || near(0, 0);
    eye.set(x, 0, z);
    yaw = pitch = 0;
  } else {
    controls.target.set(0, grid[5100] + 28, 0);
    camera.position.set(-351, grid[5100] + 124, 295);
    fly = performance.now();
    controls.autoRotate = true;
    controls.autoRotateSpeed = 0.55;
  }
}
$("#cams").onclick = (e) => {
  if (info && e.target.matches("button"))
    setCam(e.target.textContent === "Walk");
};
$("#modes").onclick = (e) => {
  if (!info || !e.target.matches("button")) return;
  mode = [...$("#modes").children].indexOf(e.target);
  buttons("#modes", mode);
  source = near(0, 0);
  hint();
  restart();
};
let delay;
$("#level").oninput = (e) => {
  level = +e.target.value;
  $("#value").textContent = level.toFixed(1) + " m";
  clearTimeout(delay);
  delay = setTimeout(() => {
    if (info) restart();
  }, 120);
};
$("#reset").onclick = () => {
  if (info) restart();
};
$("#pause").onclick = () => {
  $("#pause").textContent = (paused = !paused) ? "▶" : "Ⅱ";
};
onkeydown = (e) => {
  if (e.target === document.body) keys[e.key.toLowerCase()] = true;
};
onkeyup = (e) => (keys[e.key.toLowerCase()] = false);
onblur = () => (keys = {});
canvas.addEventListener("pointerdown", (e) => {
  drag = [e.clientX, e.clientY, yaw, pitch];
  canvas.setPointerCapture(e.pointerId);
});
canvas.addEventListener("pointermove", (e) => {
  if (walk && drag) {
    yaw = drag[2] - (e.clientX - drag[0]) * 0.005;
    pitch = T.MathUtils.clamp(
      drag[3] - (e.clientY - drag[1]) * 0.005,
      -1.3,
      1.3,
    );
  }
});
let ray = new T.Raycaster();
canvas.addEventListener("pointerup", (e) => {
  let start = drag;
  drag = null;
  if (
    !start ||
    !sim ||
    Math.hypot(start[0] - e.clientX, start[1] - e.clientY) > 5
  )
    return;
  ray.setFromCamera(
    {
      x: (2 * e.clientX) / innerWidth - 1,
      y: 1 - (2 * e.clientY) / innerHeight,
    },
    camera,
  );
  let hit = ray.intersectObjects(blocks ? [ground, blocks] : [ground])[0];
  if (!hit) return;
  let { x, z } = hit.point;
  if (mode === 2) {
    source = near(x, z);
    restart();
  }
  if (hit.object === blocks) {
    let i = spans.findIndex((v) => v > hit.faceIndex),
      ring = info.buildings[i][2][0],
      best = Infinity;
    for (let j = 1; j < ring.length; j++) {
      let [a, b] = ring[j - 1],
        dx = ring[j][0] - a,
        dz = ring[j][1] - b,
        t = T.MathUtils.clamp(
          ((x - a) * dx + (z - b) * dz) / (dx * dx + dz * dz || 1),
          0,
          1,
        );
      let u = a + t * dx,
        v = b + t * dz,
        d = Math.hypot(x - u, z - v);
      if (d < best) {
        best = d;
        probe = near(u, v);
      }
    }
    $("aside").hidden = false;
  } else if (walk && free(x, z)) eye.set(x, 0, z);
});
$("aside").onclick = () => ($("aside").hidden = true);
let interval = 0,
  frames = 0,
  quality = 1;
function animate(t) {
  if (sim && !document.hidden && !capture) {
    frames++;
    if (t - interval > 2200) {
      let fps = (frames * 1000) / (t - interval);
      frames = 0;
      let target = innerWidth < 700 || n <= 256 ? 27 : 50;
      if (interval && fps < target && n > 160) {
        n = n === 400 ? 256 : 160;
        quality *= 0.85;
        renderer.setPixelRatio(quality);
        restart(sim);
      }
      interval = t;
    }
  }
  let dt = Math.min(0.05, (t - lastTime) / 1000);
  lastTime = t;
  if (!paused) sim?.tick(t * 0.001, hour);
  if (!info) return;
  if (!paused) floats?.(sim, mode, t / 1000, dt);
  if (!walk) {
    if (t - fly < 1100)
      camera.position
        .copy(controls.target)
        .addScaledVector(
          new T.Vector3(-351, 96, 295),
          1 + 0.44 * (1 - (t - fly) / 1100) ** 3,
        );
    controls.update(dt);
  } else {
    let f =
        ((keys.w || keys.arrowup ? 1 : 0) -
          (keys.s || keys.arrowdown ? 1 : 0)) *
        dt *
        9,
      r =
        ((keys.d || keys.arrowright ? 1 : 0) -
          (keys.a || keys.arrowleft ? 1 : 0)) *
        dt *
        9;
    let x = eye.x + Math.cos(yaw) * r - Math.sin(yaw) * f,
      z = eye.z - Math.cos(yaw) * f - Math.sin(yaw) * r;
    if (free(x, z)) eye.set(x, 0, z);
    camera.position.set(eye.x, elevation(eye.x, eye.z) + 1.72, eye.z);
    camera.rotation.set(pitch, yaw, 0, "YXZ");
  }
  if (sim && probe && !$("aside").hidden)
    $("aside").innerHTML =
      "<small>EXTERIOR DEPTH &nbsp; ×</small><br><b>" +
      sim.data[4 * sim.index(...probe)].toFixed(2) +
      " m</b><br>Nearest open cell · door location unknown";
}
let capture, saved;
$("#fold").onclick = () => {
  $("#fold").textContent = $("section").classList.toggle("closed") ? "+" : "−";
};
for (let p of places.slice(0, 6)) {
  let b = document.createElement("button");
  b.textContent = p[0];
  b.onclick = () => {
    walk = false;
    source = [0, 0];
    go(p);
  };
  $("nav").append(b);
}
function restore() {
  buttons(
    "nav",
    places.findIndex((p) => p[0] === locationName),
  );
  if (!saved) {
    if (
      innerWidth < 700 &&
      innerHeight > 630 &&
      !$("section").classList.contains("closed")
    )
      $("#fold").click();
    return;
  }
  let s = saved;
  saved = null;
  mode = s.mode;
  source = s.source;
  level = s.level;
  hour = s.hour;
  $("#hour").value = hour;
  $("#hour").oninput({ target: $("#hour") });
  $("#level").value = level;
  $("#value").textContent = level.toFixed(1) + " m";
  buttons("#modes", mode);
  setCam(s.walk);
  fly = -2000;
  camera.position.fromArray(s.position);
  controls.target.fromArray(s.target);
  eye.fromArray(s.eye);
  yaw = s.yaw;
  pitch = s.pitch;
}
$("#share").onclick = async () => {
  if (!selection) return;
  let state = {
    p: selection,
    mode,
    level,
    source,
    hour,
    walk,
    position: camera.position.toArray(),
    target: controls.target.toArray(),
    eye: eye.toArray(),
    yaw,
    pitch,
  };
  let url =
    location.href.split("#")[0] +
    "#" +
    encodeURIComponent(JSON.stringify(state));
  history.replaceState(null, "", url);
  try {
    await navigator.clipboard.writeText(url);
    $("#share").textContent = "Copied ✓";
    setTimeout(() => ($("#share").textContent = "Share ↗"), 1800);
  } catch {
    prompt("Copy scene link", url);
  }
};
$("#record").onclick = () => {
  if (capture) return;
  try {
    let out = document.createElement("canvas");
    out.width = canvas.width;
    out.height = canvas.height;
    let ctx = out.getContext("2d"),
      stream = out.captureStream(30),
      mimeType = ["video/webm;codecs=vp8", "video/mp4", "video/webm"].find(
        (m) => MediaRecorder.isTypeSupported(m),
      );
    let rec = new MediaRecorder(stream, { mimeType }),
      chunks = [],
      start = performance.now();
    rec.ondataavailable = (e) => chunks.push(e.data);
    rec.onstop = () => {
      stream.getTracks().forEach((t) => t.stop());
      let a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob(chunks, { type: rec.mimeType }));
      a.download =
        "flood-your-street." + (rec.mimeType.includes("mp4") ? "mp4" : "webm");
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 30000);
    };
    rec.start();
    capture = () => {
      ctx.drawImage(canvas, 0, 0, out.width, out.height);
      ctx.fillStyle = "#091b2cee";
      ctx.fillRect(0, out.height - 58, out.width, 58);
      ctx.fillStyle = "white";
      ctx.font = "13px sans-serif";
      ctx.fillText(
        "Flood Your Street  /  " +
          locationName +
          "  /  " +
          ["Sea rise " + level + " m", "Cloudburst", "Breach"][mode],
        10,
        out.height - 38,
        out.width - 20,
      );
      ctx.fillText(
        "Illustration, not a flood forecast. Ignores drains, sea walls, and tides.",
        10,
        out.height - 22,
        out.width - 20,
      );
      ctx.fillText(
        "© OpenStreetMap contributors · OpenFreeMap · OpenMapTiles · AWS Terrain Tiles",
        10,
        out.height - 7,
        out.width - 20,
      );
      $("#record").textContent =
        Math.ceil(10 - (performance.now() - start) / 1000) + "s";
    };
    setTimeout(() => {
      capture = null;
      rec.stop();
      $("#record").textContent = "Record";
    }, 10000);
  } catch {
    status.textContent = "Recording unavailable in this browser.";
  }
};
try {
  let s = JSON.parse(decodeURIComponent(location.hash.slice(1)));
  if (
    typeof s.p[0] === "string" &&
    Math.abs(s.p[1]) < 85 &&
    Math.abs(s.p[2]) <= 180 &&
    [0, 1, 2].includes(s.mode) &&
    typeof s.walk === "boolean" &&
    [s.position, s.eye, s.target, s.source].every(
      (a) => Array.isArray(a) && a.every(Number.isFinite),
    ) &&
    [s.level, s.hour, s.yaw, s.pitch].every(Number.isFinite) &&
    s.level >= 0 &&
    s.level <= 10
  )
    saved = s;
} catch {}
go(saved?.p || places[0]);
if (film) {
  const out = document.createElement("canvas"),
    ctx = out.getContext("2d");
  out.width = innerWidth;
  out.height = innerHeight;
  const glow = document.createElement("canvas"),
    soft = glow.getContext("2d");
  glow.width = out.width / 5;
  glow.height = out.height / 5;
  window.shot = async (frame, count = 19, pose) => {
    let u = frame / 299,
      t = frame / 30,
      h = 3.6 + 6.4 * Math.min(1, u * 1.72);
    await sim.tick(t, hour, count, h);
    floats(sim, 0, t, 1 / 30);
    let [x, y, z, a, b, c, fov] = pose || [
      69 - 22 * u + 1.35 * Math.sin(u * Math.PI),
      42 * Math.pow(1 - u, 2.6) + h + 1.38,
      210 - 101 * u,
      29,
      6.5 + u * 11,
      -65,
      57,
    ];
    camera.position.set(x, y, z);
    camera.fov = fov;
    camera.updateProjectionMatrix();
    camera.lookAt(a, b, c);
    draw(h);
    const w = out.width,
      H = out.height;
    ctx.save();
    ctx.drawImage(canvas, 0, 0);
    soft.filter = "brightness(1.1) contrast(1.7) blur(3px)";
    soft.drawImage(canvas, 0, 0, glow.width, glow.height);
    ctx.globalCompositeOperation = "screen";
    ctx.globalAlpha = 0.135;
    ctx.drawImage(glow, 0, 0, w, H);
    ctx.restore();
    let vignette = ctx.createRadialGradient(
      w * 0.5,
      H * 0.48,
      w * 0.155,
      w * 0.5,
      H * 0.5,
      w * 0.61,
    );
    vignette.addColorStop(0, "#00000000");
    vignette.addColorStop(1, "#04122085");
    ctx.fillStyle = vignette;
    ctx.fillRect(0, 0, w, H);
    ctx.save();
    ctx.scale(w / 1920, w / 1920);
    ctx.fillStyle = "#050f18";
    ctx.fillRect(0, 0, 1920, 56);
    ctx.fillRect(0, 1024, 1920, 56);
    ctx.font = "600 18px Arial";
    ctx.fillStyle = "#eaf1f2";
    ctx.letterSpacing = "3px";
    ctx.fillText("LOWER MANHATTAN   /   FLOOD YOUR STREET", 38, 35);
    ctx.textAlign = "right";
    ctx.fillStyle = "#a9dedc";
    ctx.fillText("SIMULATION    +" + h.toFixed(1) + " M", 1882, 35);
    ctx.font = "18px Arial";
    ctx.letterSpacing = "0px";
    ctx.fillStyle = "#cad3d9";
    ctx.fillText(
      "© OpenStreetMap contributors  ·  OpenFreeMap  ·  OpenMapTiles  ·  AWS Terrain Tiles",
      1882,
      1058,
    );
    ctx.textAlign = "left";
    ctx.fillText(
      "Illustration, not a flood forecast. Ignores drains, sea walls, and tides.",
      38,
      1058,
    );
    ctx.restore();
    return out.toDataURL("image/jpeg", 0.97).split(",")[1];
  };
}
const screenBox = $("#screen"),
  movie = $("#screen video");
$("#cinema").onclick = () => {
  movie.src = "./Lower-Manhattan.mp4";
  screenBox.showModal();
  movie.play().catch(() => {});
};
$("#closeFilm").onclick = () => screenBox.close();
screenBox.onclose = () => {
  movie.pause();
  movie.removeAttribute("src");
  movie.load();
};
