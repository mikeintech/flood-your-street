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
    data[4 * i] = Math.max(0, level - 2 - data[4 * i + 3]);
    for (let j of [i - 1, i + 1, i - n, i + n])
      if (
        !seen[j] &&
        Math.abs((i % n) - (j % n)) <= 1 &&
        data[4 * j + 3] < level - 2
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
  let mat = new T.ShaderMaterial({
    transparent: true,
    side: T.DoubleSide,
    uniforms: {
      field: { value: tex },
      time: { value: 0 },
      lightFactor: { value: 1 },
      rain: { value: mode === 1 ? 1 : 0 },
      res: { value: n },
      road: { value: world.children[0].material.map },
    },
    vertexShader: `uniform sampler2D field; varying vec2 st; varying float speed;varying float depth;varying vec3 point;
void main(){vec4 q=texture2D(field,vec2(uv.x,1.-uv.y));st=uv;depth=q.x;speed=length(q.yz)/max(.01,q.x);point=position+vec3(0.,depth+.06,0.);gl_Position=projectionMatrix*viewMatrix*vec4(point,1.);}`,
    fragmentShader: `uniform float time,rain,res,lightFactor;uniform sampler2D field,road;
varying float depth,speed;varying vec2 st;varying vec3 point;
void main(){
if(depth<.012)discard;
vec2 p=point.xz;
vec2 swell=p+vec2(sin(p.y*.23+time),cos(p.x*.17-time))*.9;
float wave=.43*sin(dot(swell,vec2(.38,.71))+time*1.3)+.35*sin(dot(swell,vec2(.15,1.46))-time*1.9)+.22*cos(dot(swell,vec2(.56,2.62))+time*2.7);
wave+=rain*sin(length(fract(swell*.34)-.5)*32.-time*9.)*.58;
vec3 view=normalize(cameraPosition-point);
vec3 n=normalize(vec3(.045*wave,1.,.04*sin(wave*3.+swell.y)));
float fresnel=pow(1.-max(.0,dot(n,view)),3.);
vec3 reflection=mix(vec3(.49,.77,.91),vec3(1.,.76,.55),smoothstep(.18,.7,fresnel));
vec3 bed=pow(texture2D(road,st+.0014*vec2(wave,sin(wave))).rgb,vec3(.4545));
vec3 water=mix(vec3(.10,.62,.64),vec3(.012,.235,.355),smoothstep(.2,4.8,depth));
water=mix(bed,water,1.-.88*exp(-1.2*depth));
water=mix(water,reflection,.12+.68*fresnel+.022*wave);
float shine=pow(max(dot(reflect(-view,n),normalize(vec3(-.9,.43,.31))),0.),100.);
vec2 uv=vec2(st.x,1.-st.y);
float wall=step(900000.,max(texture2D(field,uv+vec2(1./res,0.)).w,texture2D(field,uv+vec2(0.,1./res)).w));
float foam=clamp(((.36-.36*smoothstep(.02,.18,depth))+.7*wall)*min(speed*.32,1.)*(.58+.42*wave),0.,1.);
gl_FragColor=vec4(lightFactor*mix(water+vec3(1.,.85,.65)*shine,vec3(.91,.99,1.),foam),.94);}`,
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
    async tick(t, hour) {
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
      if (!busy) engine.dispose();
    },
  };
}
