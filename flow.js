import * as T from 'three'
import {solver} from './solver.js'
export async function flow({world,info,elevation,raster,path,n,mode,level,source,previous}){
let mask=raster(n)
mask.fillStyle='#fff'
for(let [,min,rings] of info.buildings)if(min<1){path(mask,rings);mask.fill('evenodd');mask.lineWidth=400/n;mask.strokeStyle='#fff';mask.stroke()}
let walls=mask.getImageData(0,0,n,n).data
mask.clearRect(-400,-400,800,800)
for(let rings of info.water){path(mask,rings);mask.fill('evenodd')}
let wet=mask.getImageData(0,0,n,n).data
let dx=800/n,data=new Float32Array(4*n*n),sea=new Float32Array(n*n),queue=[],seen=new Uint8Array(n*n)
function index(x,z){return Math.max(0,Math.min(n-1,Math.floor((x+400)/dx)))+n*Math.max(0,Math.min(n-1,Math.floor((z+400)/dx)))}
let geo=new T.PlaneGeometry(800-dx,800-dx,n-1,n-1).rotateX(-Math.PI/2),pos=geo.attributes.position
for(let i=0;i<n*n;i++){
let x=pos.getX(i),z=pos.getZ(i),bed=elevation(x,z)
pos.setY(i,bed)
let solid=walls[i*4+3]>80
data[4*i+3]=solid?1e6:bed
if(solid)continue
if(previous){let j=previous.index(x,z)*4;data.set(previous.data.subarray(j,j+3),4*i)}
if(wet[i*4+3]>128||i<n||i>=n*n-n||i%n===0||i%n===n-1){
sea[i]=1
if(mode===0&&!previous&&bed<level){queue.push(i);seen[i]=1}
}}
for(let k=0;k<queue.length;k++){
let i=queue[k];data[4*i]=Math.max(0,level-2-data[4*i+3])
for(let j of [i-1,i+1,i-n,i+n])if(!seen[j]&&Math.abs(i%n-j%n)<=1&&data[4*j+3]<level-2){seen[j]=1;queue.push(j)}}
let engine=await solver(n,n,data,sea,new URLSearchParams(location.search).has('gl'))
let tex=new T.DataTexture(data,n,n,T.RGBAFormat,T.FloatType);tex.needsUpdate=true
let mat=new T.ShaderMaterial({transparent:true,side:T.DoubleSide,uniforms:{field:{value:tex},time:{value:0}},
vertexShader:`uniform sampler2D field; varying float depth;varying vec3 point;
void main(){vec4 q=texture2D(field,vec2(uv.x,1.-uv.y));depth=q.x;point=position+vec3(0.,depth+.06,0.);gl_Position=projectionMatrix*viewMatrix*vec4(point,1.);}`,
fragmentShader:`varying float depth; varying vec3 point;void main(){if(depth<.015)discard;gl_FragColor=vec4(mix(vec3(.24,.78,.78),vec3(.03,.37,.58),smoothstep(0.,4.,depth)),.85);}`})
let surface=new T.Mesh(geo,mat);surface.frustumCulled=false;world.add(surface)
let args=new Float32Array([.01,mode===1?.004*dx*.01:0,mode===0?level:-10000,.15,(source[0]+400)/dx,(source[1]+400)/dx,mode===2?10/dx:0,.06*dx/2])
let busy=false,dead=false,steps=0
return {index,n,data,name:engine.name,get steps(){return steps},async tick(t){
mat.uniforms.time.value=t
if(busy||dead)return
busy=true
try{let count=engine.name==='WebGPU'?8:4;await engine.step(count,args);steps+=count;tex.needsUpdate=true}finally{busy=false;if(dead)engine.dispose()}},
dispose(){dead=true;world.remove(surface);geo.dispose();mat.dispose();tex.dispose();if(!busy)engine.dispose()}}
}
