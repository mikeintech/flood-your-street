import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import * as T from "three";
export function facade() {
  const mat = new T.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.79,
  });
  mat.onBeforeCompile = (s) => {
    const head = "varying vec3 wp,wn,lot;\n";
    s.vertexShader =
      "attribute vec3 parcel;\n" +
      head +
      s.vertexShader.replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\nwp=position;wn=normal;lot=parcel;",
      );
    s.fragmentShader =
      head +
      `
 float rand2(vec2 p){vec3 q=fract(p.xyx*vec3(.1031,.11369,.13787));q+=dot(q,q.yzx+19.19);return fract((q.x+q.y)*q.z);}
 float edgeAA(float x,float w,float aa){return smoothstep(w-aa,w+aa,x);}
 ` +
      s.fragmentShader.replace(
        "#include <color_fragment>",
        `#include <color_fragment>
 float seed=lot.z;
 float H=lot.y-lot.x;
 float y=wp.y-lot.x;
 float u=dot(wp.xz,vec2(wn.z,-wn.x));
 float rng=rand2(vec2(floor(seed*231.),1.));
 float modern=step(.58,seed)*step(29.,H);
 float column=mix(2.1+.96*rng,1.5+.46*rng,modern);
 float floorH=H/max(1.,floor(H/(3.12+seed*.84)));
 vec2 grid=vec2(u/column,y/floorH);
 vec2 cell=fract(grid);
 vec2 id=floor(grid);
 vec2 aa=clamp(fwidth(grid)*.58,.001,.5);
 vec2 rim=min(cell,1.-cell);
 float weather=rand2(floor(wp.xz*4.+wp.y*3.));
 float paneRand=rand2(id+floor(seed*107.));
 float band=rand2(vec2(seed,floor(grid.y)));
 vec3 stone=mix(vec3(.36,.26,.185),vec3(.63,.59,.51),rng);
 if(seed<.18)stone=vec3(.27,.127,.071);
 if(seed>.82)stone=vec3(.14,.173,.19);
 if(vColor.b>vColor.r)stone=vec3(.28,.36,.4);
 if(abs(wn.y)<.4){
 float lobby=1.-step(5.8,y);
 float style=max(modern,lobby);
 float wx=mix(.174,.037,style);
 float wy=mix(.19,.055,style);
 float windowX=edgeAA(rim.x,wx,aa.x);
 float windowY=edgeAA(rim.y,wy,aa.y);
 float glass=windowX*windowY;
 float sill=edgeAA(rim.y,wy-.036,aa.y)-windowY;
 float reveal=edgeAA(rim.x,wx-.04,aa.x)-windowX;
 float joint=edgeAA(rim.y,.024,aa.y);
 float pilaster=1.-edgeAA(rim.x,.087,aa.x);
 float cornice=1.-smoothstep(.08,.15,abs(lot.y-wp.y-.46));
 float seam=1.-edgeAA(abs(cell.x-.5),.013,aa.x);
 float sash=1.-edgeAA(abs(cell.y-.72),.012,aa.y);
 float blind=step(.72,paneRand)*smoothstep(.4,.46,cell.y-.25*band);
 float rooms=rand2(vec2(floor(grid.x*.39),id.y)+floor(seed*101.));
 float lit=smoothstep(.77,.83,rooms*.73+paneRand*.27);
 float occlusion=.45+.55*smoothstep(0.,34.,y);
 vec3 shell=stone*(.82+.15*band+.07*weather)*(.68+.32*joint)*(1.-.36*reveal-.38*sill+.22*pilaster+.2*cornice);
 vec3 gaze=normalize(cameraPosition-wp);
 vec3 R=reflect(-gaze,wn);
 float br=pow(1.-abs(dot(gaze,wn)),3.);
 float skyline=.45+.3*sin((R.x+R.z)*14.+u*.02)+.22*sin(R.z*42.+u*.027);
 float env=smoothstep(-.12,.18,R.y+y*.0025-.37*skyline);
 vec3 skyGlass=mix(vec3(.028,.051,.067),vec3(.25,.39,.46),env);
 skyGlass+=vec3(.53,.29,.13)*pow(max(0.,dot(R,normalize(vec3(-.96,.28,.3)))),10.);
 vec3 glassCol=skyGlass*(.59+.46*paneRand+.42*br)+.105*blind;
 float frame=max(seam,sash)*.77;
 float recess=1.-smoothstep(0.,.09,cell.x-wx);
 glassCol*=1.-.55*recess;
 glassCol+=.038*step(.91,fract(cell.y*13.))*blind;
 shell*=1.-.31*(1.-edgeAA(abs(cell.y-.06),.018,aa.y));
 diffuseColor.rgb=mix(shell,mix(glassCol,stone*.46,frame),glass)*occlusion;
 totalEmissiveRadiance+=glass*(1.-frame)*(lit*mix(vec3(.96,.48,.17),vec3(1.,.83,.52),band)*(.30+.46*cell.y)+.15*glassCol);
 }else{
 vec2 m=fract(wp.xz*.28);
 float grout=smoothstep(.0,.05,min(m.x,m.y));
 diffuseColor.rgb=vec3(.19,.19,.18)*(.66+.5*rng+.13*weather+.12*grout);
 }`,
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
  let resolution = location.search.includes("film") ? 3072 : 2048;
  sun.shadow.mapSize.set(resolution, resolution);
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
void main(){vec3 d=normalize(v);float glow=max(0.,dot(normalize(dir),d));vec3 sky=mix(vec3(1.,.82,.65),vec3(.16,.38,.58),smoothstep(.0,.58,d.y));sky=mix(sky,vec3(.20,.40,.49),smoothstep(.0,.54,-d.y));gl_FragColor=vec4(mix(vec3(.045,.095,.16),sky,day)+day*(pow(glow,16.)*.35+smoothstep(.9996,.9998,glow)),1.);}`,
    }),
  );
  scene.add(dome);
  return (hour) => {
    let a = ((hour - 6) * Math.PI) / 12,
      d = T.MathUtils.clamp(Math.sin(a) * 1.3 + 0.47, 0.04, 1);
    sun.position.set(Math.cos(a) * 750, Math.max(100, Math.sin(a) * 840), 240);
    sun.intensity = 3.65 * d;
    sky.intensity = 0.22 + 1.08 * d;
    sun.color
      .set(0xffb575)
      .lerp(new T.Color(0xfff4e9), Math.max(0, Math.sin(a)));
    scene.fog.color.set(0x203451).lerp(new T.Color(0xd8d9d6), d);
    scene.fog.density = 0.00078;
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
  let routes = [];
  for (let [type, line] of info.roads) {
    for (let j = 1; j < line.length; j++) {
      let [x, z] = line[j - 1],
        dx = line[j][0] - x,
        dz = line[j][1] - z,
        L = Math.hypot(dx, dz);
      for (let d = 9; d < L - 2; d += 28) {
        let a = x + (d * dx + dz * 2.65) / L,
          b = z + (d * dz - dx * 2.65) / L;
        routes.push([
          type,
          [
            [a, b],
            [a + dx, b + dz],
          ],
        ]);
      }
    }
  }
  routes.sort((a, b) => Math.hypot(...a[1][0]) - Math.hypot(...b[1][0]));
  for (let [type, line] of routes) {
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
      return o;
    }
    if (isCar) {
      let paint = [
        0xc49932, 0xc3c9c8, 0x5d2021, 0x283642, 0x9da3a8, 0x272e33, 0xe1a326,
      ][objects.length % 7];
      function profile(points, width, bevel, color) {
        let shape = new T.Shape(points.map(([z, y]) => new T.Vector2(-z, y)));
        let geometry = new T.ExtrudeGeometry(shape, {
          depth: width,
          bevelThickness: bevel,
          bevelSize: bevel,
          bevelSegments: 3,
        })
          .translate(0, 0, -width / 2)
          .rotateY(Math.PI / 2);
        car.add(new T.Mesh(geometry, new T.MeshStandardMaterial({ color })));
      }
      profile(
        [
          [-2.18, 0.36],
          [-2.16, 0.85],
          [-1.86, 0.94],
          [1.16, 0.87],
          [2.04, 0.73],
          [2.19, 0.48],
          [2.07, 0.31],
        ],
        1.62,
        0.092,
        paint,
      );
      profile(
        [
          [-1.81, 0.98],
          [-0.91, 1.43],
          [0.43, 1.41],
          [1.34, 0.92],
        ],
        1.48,
        0.034,
        0x233441,
      );
      profile(
        [
          [-1.03, 1.42],
          [-0.72, 1.49],
          [0.31, 1.48],
          [0.62, 1.408],
        ],
        1.45,
        0.041,
        paint,
      );
      box(0.47, 0.16, 0.06, 0.56, 0xf7d7a1).position.z = -2.27;
      box(1.61, 0.114, 0.13, 0.36, 0x17191b).position.z = -2.22;
      box(0.94, 0.17, 0.14, 0.51, 0x12191e).position.z = 2.21;
      for (let side of [-1, 1]) {
        box(0.51, 0.155, 0.123, 0.806, 0xaa1a10).position.set(
          0.565 * side,
          0.806,
          -2.208,
        );
        box(0.42, 0.045, 0.13, 0.83, 0xff5220).position.set(
          0.6 * side,
          0.83,
          -2.215,
        );
        box(0.47, 0.105, 0.1, 0.684, 0xfeefba).position.set(
          0.59 * side,
          0.684,
          2.143,
        );
        box(0.08, 0.49, 0.105, 1.2, 0x111519).position.set(
          0.758 * side,
          1.2,
          -0.24,
        );
        box(0.21, 0.123, 0.24, 1, paint).position.set(0.918 * side, 1, 0.91);
        let trim = box(0.066, 0.6, 0.17, 1.184, paint);
        trim.position.x = 0.754 * side;
        trim.position.z = -1.34;
        trim.rotation.x = 1.05;
        for (let end of [-1, 1]) {
          for (let [radius, width, col] of [
            [0.361, 0.234, 0x0b0c0e],
            [0.215, 0.246, 0x9ba0a1],
          ]) {
            let wheel = new T.Mesh(
              new T.CylinderGeometry(radius, radius, width, 16),
              new T.MeshStandardMaterial({ color: col }),
            );
            wheel.rotation.z = 1.571;
            wheel.position.set(0.825 * side, 0.36, 1.36 * end);
            car.add(wheel);
          }
        }
      }
    } else box(0.64, 0.18, 1.45, 0.12, 0x71513c);
    let parts = car.children.map((o) => {
      o.updateMatrix();
      let g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry;
      g.applyMatrix4(o.matrix);
      let cols = new Float32Array(g.attributes.position.count * 3);
      for (let i = 0; i < cols.length; i += 3)
        o.material.color.toArray(cols, i);
      g.setAttribute("color", new T.BufferAttribute(cols, 3));
      return g;
    });
    car = new T.Mesh(
      mergeGeometries(parts),
      new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.48 }),
    );
    car.castShadow = false;
    car.receiveShadow = true;
    car.position.set(x, elevation(x, z), z);
    car.rotation.y = Math.atan2(u - x, v - z);
    objects.push(car);
    world.add(car);
    if (objects.length >= (location.search.includes("film") ? 80 : 48)) break;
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
        o.rotation.x = 0.075 * Math.cos(t * 2 + p.z);
        o.rotation.z = 0.106 * Math.sin(t * 3 + p.x);
      }
      p.y = elevation(p.x, p.z) + Math.max(0, h - 0.49);
    }
  };
}

// Procedural street furniture follows road tangents. Positions are decorative.
export function streets(world, info, elevation) {
  let posts = [],
    cases = [],
    lights = [];
  for (let [type, line] of info.roads) {
    if (!["minor", "secondary", "primary", "tertiary", "trunk"].includes(type))
      continue;
    for (let j = 1; j < line.length; j++) {
      let [x, z] = line[j - 1],
        dx = line[j][0] - x,
        dz = line[j][1] - z,
        L = Math.hypot(dx, dz);
      for (let d = 13; d < L - 3; d += 32)
        for (let sign of [-1, 1]) {
          let offset = sign * (type === "minor" ? 5 : 7),
            a = x + (d * dx + offset * dz) / L,
            b = z + (d * dz - offset * dx) / L;
          if (Math.max(Math.abs(a), Math.abs(b)) > 394) continue;
          let h = elevation(a, b);
          posts.push([a, h + 3.76, b, 0]);
          let angle = Math.atan2(-sign * dz, sign * dx);
          cases.push([
            a - (0.76 * sign * dz) / L,
            h + 7.55,
            b + (0.76 * sign * dx) / L,
            angle,
          ]);
          lights.push([
            a - (1.52 * sign * dz) / L,
            h + 7.46,
            b + (1.52 * sign * dx) / L,
            angle,
          ]);
        }
    }
  }
  function batch(items, geo, mat) {
    if (!items.length) return;
    let m = new T.InstancedMesh(geo, mat, items.length),
      obj = new T.Object3D();
    items.forEach(([x, y, z, angle], i) => {
      obj.position.set(x, y, z);
      obj.rotation.y = angle;
      obj.updateMatrix();
      m.setMatrixAt(i, obj.matrix);
    });
    m.castShadow = true;
    world.add(m);
  }
  let metal = new T.MeshStandardMaterial({ color: 0x343e48 });
  batch(posts, new T.CylinderGeometry(0.071, 0.12, 7.65, 8), metal);
  batch(cases, new T.BoxGeometry(0.2, 0.16, 1.8), metal);
  batch(
    lights,
    new T.BoxGeometry(0.38, 0.09, 0.8),
    new T.MeshBasicMaterial({ color: 0xffe5ad }),
  );
}

export function rooftops(world, info, elevation) {
  const units = [],
    rims = [];
  for (let [height, , rings] of info.buildings) {
    const outline = rings[0].slice(0, -1);
    if (height < 12 || outline.length < 3) continue;
    const top = height + Math.max(...outline.map((p) => elevation(...p)));
    const center = outline.reduce(
      (c, p) => [c[0] + p[0] / outline.length, c[1] + p[1] / outline.length],
      [0, 0],
    );
    let radius = Infinity,
      inside = false;
    for (let j = 0; j < outline.length; j++) {
      const [a, b] = outline[j],
        [x, z] = outline[(j + 1) % outline.length],
        dx = x - a,
        dz = z - b,
        L = Math.hypot(dx, dz);
      if (L < 0.01) continue;
      if (L > 2)
        rims.push([
          (a + x) / 2,
          top + 0.21,
          (b + z) / 2,
          Math.atan2(dx, dz),
          0.27,
          0.53,
          L,
        ]);
      let t = T.MathUtils.clamp(
        ((center[0] - a) * dx + (center[1] - b) * dz) / (L * L),
        0,
        1,
      );
      radius = Math.min(
        radius,
        Math.hypot(center[0] - a - dx * t, center[1] - b - dz * t),
      );
      if (
        b > center[1] !== z > center[1] &&
        center[0] < a + (dx * (center[1] - b)) / dz
      )
        inside = !inside;
    }
    if (!inside || rings.length > 1 || radius < 5) continue;
    for (let j = -1; j <= 1; j++) {
      let x = center[0] + j * 2.5,
        z = center[1];
      units.push([x, top + 0.77, z, 0, 2, 1.54, 3.4]);
      rims.push([x, top + 1.58, z, 0, 2.13, 0.14, 3.53]);
      for (let k of [-1, 1])
        units.push([x, top + 1.69, z + k * 0.8, 0, 1.25, 0.15, 1.26]);
    }
  }
  for (let [items, color] of [
    [units, 0x51585a],
    [rims, 0xa6a39b],
  ]) {
    if (!items.length) continue;
    let m = new T.InstancedMesh(
        new T.BoxGeometry(),
        new T.MeshStandardMaterial({ color }),
        items.length,
      ),
      o = new T.Object3D();
    items.forEach(([x, y, z, a, w, h, d], i) => {
      o.scale.set(w, h, d);
      o.position.set(x, y, z);
      o.rotation.y = a;
      o.updateMatrix();
      m.setMatrixAt(i, o.matrix);
    });
    m.castShadow = m.receiveShadow = true;
    world.add(m);
  }
}
