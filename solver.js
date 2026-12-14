// One finite-volume stencil, translated to GLSL ES for the fragment backend.
// State = water column, discharge east, discharge south, bed elevation.
const common = `
fn velocity(a:vec4f)->vec2f{
return a.yz/max(a.x,0.0001);
}
fn face(a:vec4f,b0:vec4f,n:vec2f)->vec3f{
var b=b0;
let u=velocity(a);
if(b.w>900000.0){b=vec4f(a.x,a.yz-2.0*n*dot(n,a.yz),a.w);}
let v=velocity(b);
let z=max(a.w,b.w);
let h=max(0.0,a.x+a.w-z);
let k=max(0.0,b.x+b.w-z);
let un=dot(u,n);
let vn=dot(v,n);
let speed=max(abs(un)+sqrt(9.81*h),abs(vn)+sqrt(9.81*k));
let l=vec3f(h,h*u);
let r=vec3f(k,k*v);
return 0.5*(un*l+vn*r-speed*(r-l))+vec3f(0.0,2.4525*(k*k-h*h)*n);
}
fn updateCell(p:vec2i,a:vec4f,src:f32,params:vec4f,forcing:vec4f)->vec4f{
if(a.w>900000.0){return a;}
let ex=vec2i(1,0);
let ey=vec2i(0,1);
let flux=face(a,readAt(p+ex),vec2f(1.0,0.0))+face(a,readAt(p-ex),vec2f(-1.0,0.0))+face(a,readAt(p+ey),vec2f(0.0,1.0))+face(a,readAt(p-ey),vec2f(0.0,-1.0));
let q=a.xyz-params.x*flux;
var h=max(0.0,q.x)+params.y;
if(src>0.5 && params.z>-9999.0){h=max(h,min(params.z-a.w,h+params.w));}
if(distance(vec2f(p),forcing.xy)<forcing.z){h+=forcing.w;}
let momentum=q.yz*min(1.0,20.0*h/max(length(q.yz),0.000001));
if(h<0.0001){return vec4f(h,0.0,0.0,a.w);}
return vec4f(h,momentum,a.w);
}`;
export async function solver(
  w,
  h,
  data,
  mask = new Float32Array(w * h),
  fallback = false,
) {
  let dev;
  if (!fallback)
    try {
      dev = await (await navigator.gpu?.requestAdapter())?.requestDevice();
    } catch {}
  let code =
    `fn readAt(p:vec2i)->vec4f{
if(p.x<0||p.y<0||p.x>=${w}||p.y>=${h}){return vec4f(0.0,0.0,0.0,1000000.0);}
return INPUT;
}` + common;
  if (dev) {
    let U = GPUBufferUsage;
    function buf(arr, usage) {
      let b = dev.createBuffer({
        size: arr.byteLength,
        usage: usage | U.COPY_DST,
      });
      dev.queue.writeBuffer(b, 0, arr);
      return b;
    }
    let a = buf(data, U.STORAGE | U.COPY_SRC),
      b = buf(data, U.STORAGE | U.COPY_SRC),
      s = buf(mask, U.STORAGE),
      params = buf(new Float32Array(8), U.UNIFORM),
      out = dev.createBuffer({
        size: data.byteLength,
        usage: U.COPY_DST | U.MAP_READ,
      });
    let module = dev.createShaderModule({
      code: `
@group(0) @binding(0) var<storage,read> state:array<vec4f>;
@group(0) @binding(1) var<storage,read_write> nextState:array<vec4f>;
@group(0) @binding(2) var<storage,read> srcs:array<f32>;
@group(0) @binding(3) var<uniform> args:array<vec4f,2>;
${code.replace("INPUT", "state[p.y*" + w + "+p.x]")}
@compute @workgroup_size(8,8) fn main(@builtin(global_invocation_id) id:vec3u){
if(id.x>=${w}u||id.y>=${h}u){return;}
let i=id.y*${w}u+id.x;
nextState[i]=updateCell(vec2i(id.xy),state[i],srcs[i],args[0],args[1]);
}`,
    });
    let pipeline = await dev.createComputePipelineAsync({
      layout: "auto",
      compute: { module, entryPoint: "main" },
    });
    let sets = [
      [a, b],
      [b, a],
    ].map((pair) =>
      dev.createBindGroup({
        layout: pipeline.getBindGroupLayout(0),
        entries: [...pair, s, params].map((buffer, binding) => ({
          binding,
          resource: { buffer },
        })),
      }),
    );
    let index = 0;
    return {
      name: "WebGPU",
      dispose: () => dev.destroy(),
      async step(n, args) {
        dev.queue.writeBuffer(params, 0, args);
        let encoder = dev.createCommandEncoder(),
          pass = encoder.beginComputePass();
        pass.setPipeline(pipeline);
        for (let i = 0; i < n; i++) {
          pass.setBindGroup(0, sets[index]);
          pass.dispatchWorkgroups(Math.ceil(w / 8), Math.ceil(h / 8));
          index ^= 1;
        }
        pass.end();
        encoder.copyBufferToBuffer(index ? b : a, 0, out, 0, data.byteLength);
        dev.queue.submit([encoder.finish()]);
        await out.mapAsync(GPUMapMode.READ);
        data.set(new Float32Array(out.getMappedRange()));
        out.unmap();
        return data;
      },
    };
  }
  let gl = document.createElement("canvas").getContext("webgl2");
  if (!gl?.getExtension("EXT_color_buffer_float"))
    throw Error("Floating point WebGL2 unavailable");
  let prog = gl.createProgram();
  function shader(kind, str) {
    let sh = gl.createShader(kind);
    gl.shaderSource(sh, "#version 300 es\n" + str);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS))
      throw Error(gl.getShaderInfoLog(sh));
    gl.attachShader(prog, sh);
  }
  shader(
    gl.VERTEX_SHADER,
    "void main(){gl_Position=vec4(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.,0.,1.);}",
  );
  let glsl = code
    .replace("INPUT", "texelFetch(state,p,0)")
    .replace(
      /fn (\w+)\((.*?)\)->(\w+)/g,
      (_, name, args, type) =>
        type + " " + name + "(" + args.replace(/(\w+):(\w+)/g, "$2 $1") + ")",
    )
    .replace(/vec2i/g, "ivec2")
    .replace(/vec(\d)f/g, "vec$1")
    .replace(/f32/g, "float")
    .replace(
      /(let|var) (\w+)=/g,
      (_, k, v) =>
        (({
          b: "vec4",
          u: "vec2",
          v: "vec2",
          l: "vec3",
          r: "vec3",
          ex: "ivec2",
          ey: "ivec2",
          flux: "vec3",
          q: "vec3",
          momentum: "vec2",
        })[v] || "float") +
        " " +
        v +
        "=",
    );
  shader(
    gl.FRAGMENT_SHADER,
    `precision highp float;precision highp int;uniform highp sampler2D state,srcs;uniform vec4 args,force;out vec4 result;
${glsl}
void main(){ivec2 p=ivec2(gl_FragCoord.xy);result=updateCell(p,readAt(p),texelFetch(srcs,p,0).x,args,force);}`,
  );
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS))
    throw Error(gl.getProgramInfoLog(prog));
  gl.useProgram(prog);
  gl.viewport(0, 0, w, h);
  function texture(arr, one = false) {
    let t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      one ? gl.R32F : gl.RGBA32F,
      w,
      h,
      0,
      one ? gl.RED : gl.RGBA,
      gl.FLOAT,
      arr,
    );
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    return t;
  }
  let a = texture(data),
    b = texture(null);
  gl.activeTexture(gl.TEXTURE1);
  texture(mask, true);
  gl.uniform1i(gl.getUniformLocation(prog, "srcs"), 1);
  gl.activeTexture(gl.TEXTURE0);
  gl.bindFramebuffer(gl.FRAMEBUFFER, gl.createFramebuffer());
  return {
    name: "WebGL2",
    dispose: () => gl.getExtension("WEBGL_lose_context")?.loseContext(),
    async step(n, args) {
      gl.uniform4fv(gl.getUniformLocation(prog, "args"), args.subarray(0, 4));
      gl.uniform4fv(gl.getUniformLocation(prog, "force"), args.subarray(4));
      while (n--) {
        gl.bindTexture(gl.TEXTURE_2D, a);
        gl.framebufferTexture2D(
          gl.FRAMEBUFFER,
          gl.COLOR_ATTACHMENT0,
          gl.TEXTURE_2D,
          b,
          0,
        );
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        [a, b] = [b, a];
      }
      gl.readPixels(0, 0, w, h, gl.RGBA, gl.FLOAT, data);
      return data;
    },
  };
}
