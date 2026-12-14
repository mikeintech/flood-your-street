import {flow} from "./flow.js"
import * as T from 'three'
import {OrbitControls} from 'three/addons/controls/OrbitControls.js'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'
import {places,load} from './data.js'
const $=s=>document.querySelector(s),status=$('#status'),renderer=new T.WebGLRenderer({antialias:true,preserveDrawingBuffer:true}),canvas=renderer.domElement
document.body.prepend(canvas)
const scene=new T.Scene(),camera=new T.PerspectiveCamera(52,1,.4,4000),controls=new OrbitControls(camera,canvas)
camera.position.set(-385,285,295);controls.target.set(0,30,0);controls.maxPolarAngle=1.53;controls.maxDistance=900;controls.enableDamping=true
scene.background=new T.Color(0xffdfbf)
scene.fog=new T.FogExp2(0xf9dbc8,.00092)
let sun=new T.DirectionalLight(0xffdda0,2.4),sky=new T.HemisphereLight(0xfffafa,0x8f9bb3,1.65)
sun.position.set(-500,450,100);scene.add(sun,sky)
function resize(){camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();renderer.setSize(innerWidth,innerHeight)}
onresize=resize;resize()
let world,ground,blocks,grid,info,locationName,selection,version=0
function elevation(x,z){
let a=T.MathUtils.clamp((x+400)/8,0,99.999),b=T.MathUtils.clamp((z+400)/8,0,99.999),i=Math.floor(a)+101*Math.floor(b),u=a%1,v=b%1
return (1-v)*((1-u)*grid[i]+u*grid[i+1])+v*((1-u)*grid[i+101]+u*grid[i+102])}
function raster(n){
let el=document.createElement('canvas');el.width=el.height=n;let ctx=el.getContext('2d');ctx.scale(n/800,n/800);ctx.translate(400,400);return ctx}
function path(ctx,rings){ctx.beginPath();for(let r of rings){ctx.moveTo(...r[0]);for(let p of r)ctx.lineTo(...p)}}
function mesh(geometry,material){let m=new T.Mesh(geometry,material);world.add(m);return m}
let spans=[]
function build(d){
if(world){scene.remove(world);world.traverse(o=>{o.geometry?.dispose();o.material?.map?.dispose();o.material?.dispose()})}
scene.add(world=new T.Group());info=d
grid=d.heights.map((h,i,arr)=>{let values=[];for(let j=-2;j<=2;j++)for(let k=-2;k<=2;k++){let t=arr[i+101*j+k];if(t!=null&&i%101+k>=0&&i%101+k<=100)values.push(t)}
let med=values.sort((a,b)=>a-b)[values.length>>1];return Math.abs(h-med)>12?med:h})
let sorted=[...grid].sort((a,b)=>a-b),low=sorted[505]-15,high=sorted[9690]+20
grid=grid.map(h=>T.MathUtils.clamp(h,low,high))
let ctx=raster(2048);ctx.fillStyle='#989787';ctx.fillRect(-400,-400,800,800)
for(let [type,line] of d.roads){path(ctx,[line]);ctx.strokeStyle='#51585e';ctx.lineWidth=['path','track'].includes(type)?2:type==='minor'?6:10;ctx.stroke();if(ctx.lineWidth>6){ctx.lineWidth=.32;ctx.strokeStyle='#ffe6ac';ctx.stroke()}}
for(let r of d.water){path(ctx,r);ctx.fillStyle='#236580';ctx.fill('evenodd')}
let map=new T.CanvasTexture(ctx.canvas);map.colorSpace=T.SRGBColorSpace;map.anisotropy=4
let geo=new T.PlaneGeometry(800,800,100,100).rotateX(-Math.PI/2)
grid.forEach((h,i)=>geo.attributes.position.setY(i,h));geo.computeVertexNormals()
ground=mesh(geo,new T.MeshStandardMaterial({map}))
let gs=[],count=0;spans=[];blocks=null
for(let [height,min,rings] of d.buildings){
let paths=rings.map(r=>r.map(([x,z])=>new T.Vector2(x,-z))),s=new T.Shape(paths[0]);s.holes=paths.slice(1).map(p=>new T.Path(p))
let h=rings[0].map(p=>elevation(...p)),base=Math.min(...h)+(min||-1),top=Math.max(...h)+height
let g=new T.ExtrudeGeometry(s,{depth:top-base,bevelEnabled:false}).rotateX(-Math.PI/2).translate(0,base,0)
let col=new T.Color(height===6||height===10?0x9eb2be:0xd4c5b4),colors=new Float32Array(g.attributes.position.count*3)
for(let i=0;i<colors.length;i+=3)col.toArray(colors,i)
g.setAttribute('color',new T.BufferAttribute(colors,3));gs.push(g);count+=colors.length/9;spans.push(count)}
if(gs.length)blocks=mesh(mergeGeometries(gs),new T.MeshStandardMaterial({vertexColors:true}))
status.textContent=locationName+' · '+(gs.length?gs.length+' building parts · Heights inferred or unverified':'No mapped buildings here')
}
async function get(url){let r=await fetch(url);if(!r.ok)throw Error('Data unavailable • '+new URL(url,location.href).hostname);return new Uint8Array(await r.arrayBuffer())}
async function pixels(b){let img=await createImageBitmap(new Blob([b]),{colorSpaceConversion:'none'}),ctx=raster(256);ctx.resetTransform();ctx.drawImage(img,0,0);return ctx.getImageData(0,0,256,256).data}
async function go(p){
let id=++version,[name,lat,lon]=p,i=places.findIndex(q=>q[1]===lat&&q[2]===lon)
status.textContent='Loading '+name+'…'
try{let d=i<0?await load(lat,lon,get,pixels):JSON.parse(new TextDecoder().decode(await get('./data/'+i+'.json')))
if(id!==version)return
locationName=name;selection=p;build(d);camera.position.y=grid[5100]+285;controls.target.y=grid[5100]+30;restart()}catch(e){console.error(e);if(id===version)status.textContent='Map or terrain failed to load. '+e.message}}
let timer,last=0
$('form').onsubmit=e=>{e.preventDefault();clearTimeout(timer);let q=$('input').value.trim()
timer=setTimeout(async()=>{try{
let p=places.find(p=>p[0].toLowerCase()===q.toLowerCase())||JSON.parse(localStorage.getItem('place:'+q))
if(!p){last=Date.now();status.textContent='Searching…';let f=JSON.parse(new TextDecoder().decode(await get('https://photon.komoot.io/api/?limit=1&q='+encodeURIComponent(q)))).features[0]
if(!f)throw Error('No result. Try a nearby address.')
let a=f.properties;p=[[a.name||a.street,a.city,a.country].filter(Boolean).join(', '),...f.geometry.coordinates.reverse()];localStorage.setItem('place:'+q,JSON.stringify(p))}
go(p)}catch(err){status.textContent=err.message}},Math.max(450,last+1500-Date.now()))}
go(places[0])
renderer.setAnimationLoop(t=>{sim?.tick(t*.001);controls.update();renderer.render(scene,camera)})
let sim,serial=0,n=400,mode=0,level=7,source=[0,0]
async function restart(previous){
let id=++serial
sim?.dispose();sim=null
try{
let next=await flow({world,info,elevation,raster,path,n,mode,level,source,previous})
if(id!==serial)return next.dispose()
sim=next;console.log(sim.name,n)
}catch(e){console.error(e);status.textContent='Water simulation unavailable • '+e.message}}
window.stats=()=>[sim?.name,sim?.n,sim?.steps,sim?.data.filter((v,i)=>i%4===0&&v>.02).length]
