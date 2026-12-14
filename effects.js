import * as T from "three";
export function facade() {
  let mat = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.75 });
  mat.onBeforeCompile = (s) => {
    s.vertexShader =
      "varying vec3 wp; varying vec3 wn;\n" +
      s.vertexShader.replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\nwp=position;wn=normal;",
      );
    s.fragmentShader =
      "varying vec3 wp; varying vec3 wn;\n" +
      s.fragmentShader.replace(
        "#include <color_fragment>",
        `#include <color_fragment>
float seed=fract(sin(floor(dot(wn,wp)*4.)*.19)*473.41);
vec2 coord=vec2(dot(wp.xz,vec2(wn.z,-wn.x))/(2.3+seed),wp.y/3.5);
vec2 cell=fract(coord);
float lit=step(.83,fract(sin(dot(floor(coord),vec2(45.13,12.57)))*542.13));
vec2 fade=smoothstep(vec2(.0),max(fwidth(coord),vec2(.025)),min(cell,1.-cell)-vec2(.10,.16));
float glass=fade.x*fade.y;
vec3 base=diffuseColor.rgb*(.62+.44*seed);
if(abs(wn.y)<.2){
diffuseColor.rgb=mix(base,mix(vec3(.056,.125,.17)+.07*seed,vec3(.93,.6,.25),lit),glass)*mix(.58,1.,smoothstep(0.,25.,wp.y));
totalEmissiveRadiance+=glass*lit*vec3(.38,.19,.06);
}else{diffuseColor.rgb*=.63+.25*fract(sin(floor(wp.y))*47.);}`,
      );
  };
  return mat;
}
export function atmosphere(scene, renderer, sun, sky) {
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  sun.castShadow = true;
  Object.assign(sun.shadow.camera, {
    left: -560,
    right: 560,
    top: 560,
    bottom: -560,
    near: 10,
    far: 2000,
  });
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.mapSize.set(1536, 1536);
  sun.shadow.normalBias = 0.9;
  sun.shadow.bias = -0.0002;
  let dome = new T.Mesh(
    new T.SphereGeometry(2600, 48, 24),
    new T.ShaderMaterial({
      side: T.BackSide,
      depthWrite: false,
      uniforms: { day: { value: 1 }, dir: { value: sun.position } },
      vertexShader: `varying vec3 v;void main(){v=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader: `varying vec3 v;uniform float day;uniform vec3 dir;
void main(){vec3 d=normalize(v);float glow=max(0.,dot(normalize(dir),d));vec3 sky=mix(vec3(1.,.75,.54),vec3(.23,.55,.83),smoothstep(-.13,.52,d.y));sky=mix(sky,vec3(.20,.40,.49),smoothstep(.0,.54,-d.y));gl_FragColor=vec4(mix(vec3(.045,.095,.16),sky,day)+day*(pow(glow,16.)*.35+smoothstep(.9996,.9998,glow)),1.);}`,
    }),
  );
  scene.add(dome);
  return (hour) => {
    let a = ((hour - 6) * Math.PI) / 12,
      d = T.MathUtils.clamp(Math.sin(a) * 1.3 + 0.47, 0.04, 1);
    sun.position.set(Math.cos(a) * 750, Math.max(100, Math.sin(a) * 840), 240);
    sun.intensity = 2.6 * d;
    sky.intensity = 0.28 + 1.25 * d;
    sun.color
      .set(0xffb575)
      .lerp(new T.Color(0xfff4e9), Math.max(0, Math.sin(a)));
    scene.fog.color.set(0x203451).lerp(new T.Color(0xf7d9c6), d);
    scene.fog.density = 0.00106;
    dome.material.uniforms.day.value = d;
    renderer.shadowMap.needsUpdate = true;
  };
}
export function traffic(world, info, elevation) {
  let objects = [],
    rain = new Float32Array(5000 * 3);
  for (let i = 0; i < rain.length; i++) rain[i] = (Math.random() - 0.5) * 800;
  let cloud = new T.Points(
    new T.BufferGeometry().setAttribute(
      "position",
      new T.BufferAttribute(rain, 3),
    ),
    new T.PointsMaterial({
      size: 0.63,
      color: 0xdcfaff,
      opacity: 0.66,
      transparent: true,
    }),
  );
  world.add(cloud);
  for (let [type, line] of info.roads) {
    if (
      ![
        "minor",
        "primary",
        "secondary",
        "tertiary",
        "motorway",
        "trunk",
        "service",
      ].includes(type)
    )
      continue;
    let [x, z] = line[0],
      [u, v] = line[1] || line[0];
    if (
      Math.max(Math.abs(x), Math.abs(z)) > 370 ||
      Math.hypot(x - u, z - v) < 6
    )
      continue;
    let car = new T.Group(),
      isCar = objects.length % 3 !== 2;
    function box(w, h, l, y, color) {
      let o = new T.Mesh(
        new T.BoxGeometry(w, h, l),
        new T.MeshLambertMaterial({ color }),
      );
      o.position.y = y;
      car.add(o);
    }
    if (isCar) {
      box(
        1.85,
        0.8,
        4.4,
        0.55,
        [0xedb435, 0xd8ddd7, 0xad331b, 0x315876][objects.length % 4],
      );
      box(1.6, 0.64, 2.6, 1.25, 0x27384b);
    } else box(0.8, 0.35, 1.5, 0.23, 0xa3673b);
    car.position.set(x, elevation(x, z), z);
    car.rotation.y = Math.atan2(u - x, v - z);
    objects.push(car);
    world.add(car);
    if (objects.length >= 80) break;
  }
  return (sim, mode, t, dt) => {
    cloud.visible = mode === 1;
    cloud.position.y = 100 + elevation(0, 0) - ((t * 45) % 95);
    if (!sim) return;
    for (let o of objects) {
      let p = o.position,
        i = sim.index(p.x, p.z) * 4,
        d = sim.data,
        h = d[i];
      o.visible = d[i + 3] < 9e5;
      if (!o.visible) continue;
      if (h > 0.45) {
        let x = p.x + (d[i + 1] / h) * dt,
          z = p.z + (d[i + 2] / h) * dt;
        if (
          Math.max(Math.abs(x), Math.abs(z)) < 397 &&
          d[sim.index(x, z) * 4 + 3] < 9e5
        ) {
          p.x = x;
          p.z = z;
        }
        o.rotation.z = 0.07 * Math.sin(t * 3 + p.x);
      }
      p.y = elevation(p.x, p.z) + Math.max(0, h - 0.32);
    }
  };
}
