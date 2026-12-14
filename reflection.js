import * as T from "three";
// Project a mirrored second view into the water. The shared horizontal plane
// approximates the local surface. Geometry and shoreline still follow solver data.
export function reflection() {
  const target = new T.WebGLRenderTarget(32, 32, {
    colorSpace: T.SRGBColorSpace,
  });
  const virtual = new T.PerspectiveCamera(),
    matrix = new T.Matrix4();
  const size = new T.Vector2(),
    dir = new T.Vector3();
  const uniforms = {
    mirror: { value: target.texture },
    mirrorVP: { value: matrix },
    datum: { value: 0 },
    sunDir: { value: new T.Vector3() },
    mist: { value: new T.Color() },
  };
  return {
    uniforms,
    dispose: () => target.dispose(),
    draw(renderer, scene, camera, water, ground, sun, height, film) {
      renderer.getDrawingBufferSize(size);
      let scale = film ? 1 : 0.65;
      target.setSize(Math.floor(size.x * scale), Math.floor(size.y * scale));
      uniforms.datum.value = height;
      uniforms.sunDir.value.copy(sun.position).normalize();
      uniforms.mist.value.copy(scene.fog.color);
      camera.updateMatrixWorld();
      virtual.projectionMatrix.copy(camera.projectionMatrix);
      virtual.projectionMatrixInverse.copy(camera.projectionMatrixInverse);
      virtual.position.copy(camera.position);
      virtual.position.y = 2 * height - camera.position.y;
      camera.getWorldDirection(dir);
      dir.y *= -1;
      virtual.up.set(0, 1, 0).applyQuaternion(camera.quaternion);
      virtual.up.y *= -1;
      virtual.lookAt(dir.add(virtual.position));
      virtual.updateMatrixWorld();
      matrix.multiplyMatrices(
        virtual.projectionMatrix,
        virtual.matrixWorldInverse,
      );
      let old = renderer.getRenderTarget();
      let planes = renderer.clippingPlanes;
      renderer.clippingPlanes = [
        new T.Plane(new T.Vector3(0, 1, 0), -height + 0.35),
      ];
      ground.visible = water.visible = false;
      renderer.setRenderTarget(target);
      renderer.render(scene, virtual);
      renderer.setRenderTarget(old);
      renderer.clippingPlanes = planes;
      ground.visible = water.visible = true;
    },
  };
}
export const vertex = `
uniform sampler2D field;uniform float res,time;
varying vec2 st,flowVec; varying float depth,bank;varying vec3 point;
void main(){
vec2 p=vec2(uv.x,1.-uv.y);st=uv;
vec4 q=texture2D(field,p);
vec2 dx=vec2(1./res,0.);
vec4 a=texture2D(field,p+dx),b=texture2D(field,p-dx),c=texture2D(field,p+dx.yx),d=texture2D(field,p-dx.yx);
bank=step(900000.,max(max(a.w,b.w),max(c.w,d.w)));
if(q.w>900000.){
vec4 best=a.x>b.x?a:b;
if(c.x>best.x)best=c;
if(d.x>best.x)best=d;
for(int i=-1;i<=1;i+=2)for(int j=-1;j<=1;j+=2){vec4 corner=texture2D(field,p+vec2(i,j)/res);if(corner.x>best.x)best=corner;}q=best;
}
depth=q.x;flowVec=q.yz/max(.01,q.x);
float h=depth>0.?min(q.w,90000.)+depth:position.y;
point=vec3(position.x,h+.045,position.z);
gl_Position=projectionMatrix*viewMatrix*vec4(point,1.);}`;
export const fragment = `
uniform float time,rain,res,lightFactor,datum;
uniform vec3 sunDir,mist;
uniform sampler2D field,road,mirror;
uniform mat4 mirrorVP;
varying float depth,bank; varying vec2 st,flowVec;varying vec3 point;
float hash(vec2 p){vec3 u=fract(p.xyx*vec3(.1031,.1030,.0973));u+=dot(u,u.yzx+33.33);return fract((u.x+u.y)*u.z);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);}
void main(){
if(depth<.018)discard;
vec3 view=normalize(cameraPosition-point);
float range=distance(cameraPosition,point);
float speed=length(flowVec);
vec2 p=point.xz-.32*flowVec;
vec2 t=vec2(.45,.19)*time;
vec2 q=p+1.8*noise(p*.26-t*.45);
float chop=noise(q*vec2(.72,2.1)+t);
float sw=noise(q*vec2(.18,.62)-t*.65);
float fine=noise(q*vec2(2.5,6.)-t*2.);
float gust=noise(p*.12+time*.15);
float ripple=rain*sin(length(fract(q*.78)-.5)*26.-time*13.);
float aa=1.-smoothstep(90.,410.,range);
vec2 tilt=vec2(.62*sw+.38*chop-.5,.46*chop+.54*sw-.5)+(fine-.5)*vec2(.33,.62)*aa+ripple*.16;
tilt*=.074+.051*gust+.009*min(4.,speed);
vec3 n=normalize(vec3(tilt.x,1.,tilt.y));
float eye=clamp(dot(view,n),0.,1.);
float fres=.16+.81*pow(1.-eye,2.75);
vec4 sc=mirrorVP*vec4(point.x,datum,point.z,1.);
vec2 uv=sc.xy/max(sc.w,.01)*.5+.5;
uv+=tilt*vec2(.16,.37)*smoothstep(.0,.5,depth);
vec3 refl=texture2D(mirror,clamp(uv,.002,.998)).rgb;
float edge=smoothstep(0.,.03,min(min(uv.x,uv.y),min(1.-uv.x,1.-uv.y)));
refl=mix(mist*.47,refl,edge);
vec3 bed=texture2D(road,st+tilt*.016*min(depth,1.)).rgb;
vec3 water=mix(vec3(.073,.157,.142),vec3(.009,.043,.060),1.-exp(-.7*depth));
water*=lightFactor*(.78+.4*gust);
water=mix(bed*lightFactor,water,1.-exp(-depth*1.4/max(.15,eye)));
water=mix(water,refl,fres);
float spec=max(0.,dot(reflect(-view,n),sunDir));
water+=vec3(1.,.72,.4)*lightFactor*(pow(spec,950.)*4.+pow(spec,55.)*.11);
float turbulence=clamp(.22*speed,.0,1.);
float foam=(.85*bank+.84*(1.-smoothstep(.04,.6,depth))+.22*turbulence)*turbulence;
water=mix(water,vec3(.81,.86,.82)*lightFactor,clamp(foam*smoothstep(.41,.81,.34*fine+.45*chop+.21*sw),0.,1.));
water=mix(water,mist,1.-exp(-range*range*.00000025));
gl_FragColor=vec4(water,1.);
#include <colorspace_fragment>
}`;
