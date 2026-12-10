import * as THREE from 'three';
import { OrbitControls } from './vendor/controls/OrbitControls.js';
import { RGBELoader } from './vendor/loaders/RGBELoader.js';
import { GLTFLoader } from './vendor/loaders/GLTFLoader.js';
import { DRACOLoader } from './vendor/loaders/DRACOLoader.js';
import { mergeGeometries } from './vendor/utils/BufferGeometryUtils.js';

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x080e12);
scene.fog = new THREE.FogExp2(0x080e12, .008);
const renderer = new THREE.WebGLRenderer({antialias:true, alpha:false, preserveDrawingBuffer:true});
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.4));
renderer.setSize(innerWidth,innerHeight);
renderer.shadowMap.enabled=true;
renderer.shadowMap.type=THREE.PCFSoftShadowMap;
renderer.toneMapping=THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure=1.08;
document.getElementById('scene').append(renderer.domElement);
const camera = new THREE.PerspectiveCamera(33,innerWidth/innerHeight,.1,180);
const target=new THREE.Vector3(0,2.1,0);

// Studio reflections, generated entirely from geometry.
const env=new THREE.Scene();env.background=new THREE.Color(0x303d48);
const emat=(c,i=1)=>new THREE.MeshBasicMaterial({color:new THREE.Color(c).multiplyScalar(i),side:THREE.DoubleSide});
function softbox(w,h,x,y,z,ry=0,c=0xffffff,i=3){const p=new THREE.Mesh(new THREE.PlaneGeometry(w,h),emat(c,i));p.position.set(x,y,z);p.rotation.y=ry;env.add(p);return p;}
softbox(30,8,0,12,-20,0,0xb7d9ee,3);softbox(25,4,0,8,18,Math.PI,0xffffff,4);softbox(12,9,-18,6,0,Math.PI/2,0xf5c38b,2);softbox(8,12,20,7,0,-Math.PI/2,0x68b4cc,3);
const ceiling=softbox(30,30,0,20,0,0,0xa9d0df,1.7);ceiling.rotation.x=Math.PI/2;
const pmrem=new THREE.PMREMGenerator(renderer);scene.environment=pmrem.fromScene(env,.04).texture;pmrem.dispose();
scene.add(new THREE.HemisphereLight(0xb9dcec,0x242a2d,.33));
const key=new THREE.DirectionalLight(0xb7d2ef,1.05);key.position.set(-13,15,3);key.castShadow=true;key.shadow.mapSize.set(2048,2048);Object.assign(key.shadow.camera,{left:-20,right:20,top:17,bottom:-17,near:1,far:60});key.shadow.bias=-.00015;key.shadow.normalBias=.035;scene.add(key);
const rim=new THREE.DirectionalLight(0x76b8ce,1.0);rim.position.set(8,12,-12);scene.add(rim);
const warm=new THREE.DirectionalLight(0xffbb75,.35);warm.position.set(-15,8,3);scene.add(warm);

const material=(c,metal=.0,rough=.6)=>new THREE.MeshStandardMaterial({color:c,metalness:metal,roughness:rough});
const M={steel:material(0x344c56,.8,.34),dark:material(0x111f26,.65,.38),edge:material(0x68828a,.85,.29),concrete:material(0x505b5e,.05,.92),slab:material(0x27363b,.2,.85),road:material(0x293337,.05,.94),orange:material(0xd05d20,.55,.31),orangeLight:material(0xe17c32,.4,.32),silver:material(0xa6b8bf,.88,.23),rubber:material(0x10191c,.1,.85),glass:material(0x0b2630,.83,.15),teal:material(0x07545d,.86,.22),yellow:material(0xd0a657,.32,.6),white:material(0xb6c4be,.3,.5),brick:material(0x523c31,.12,.87),box:material(0x8e704d,.0,.86),black:material(0x091318,.2,.55),jacket:material(0xe6b950,.1,.55),pants:material(0x263e48,.1,.8)};
// Scan-based surfaces are mapped in metres so patterns keep their scale across the dock.
const loaderSurface = new THREE.TextureLoader();
const surfaceScale = new Map();
async function scannedSurface(material, asset, metres, normalStrength, tint) {
  const maps = await Promise.all(['diff', 'nor_gl', 'rough'].map(channel =>
    loaderSurface.loadAsync('./assets/' + asset + '-' + channel + '.webp')
  ));
  for (const texture of maps) {
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
  }
  maps[0].colorSpace = THREE.SRGBColorSpace;
  [material.map, material.normalMap, material.roughnessMap] = maps;
  material.normalScale.setScalar(normalStrength);
  material.color.set(tint);
  material.roughness = 1;
  surfaceScale.set(material, metres);
}
await Promise.all([
  scannedSurface(M.concrete, 'concrete_floor_02', 3.2, .65, 0x87908d),
  scannedSurface(M.road, 'asphalt_04', 2.8, .48, 0x8e999e),
  scannedSurface(M.slab, 'rusty_metal_02', 2.2, .4, 0x616d73)
]);

function projectSurfaceUVs(geometry, metres) {
  if (!metres) return;
  const { position, normal, uv } = geometry.attributes;
  for (let i=0; i<position.count; i++) {
    const x=position.getX(i), y=position.getY(i), z=position.getZ(i);
    const nx=Math.abs(normal.getX(i)), ny=Math.abs(normal.getY(i)), nz=Math.abs(normal.getZ(i));
    if (ny >= nx && ny >= nz) uv.setXY(i, x/metres, z/metres);
    else if (nx > nz) uv.setXY(i, z/metres, y/metres);
    else uv.setXY(i, x/metres, y/metres);
  }
}

function luminous(c,intensity=3){return new THREE.MeshStandardMaterial({color:c,emissive:c,emissiveIntensity:intensity,metalness:.1,roughness:.3});}
M.cyan=luminous(0x7ceeff,4);M.lamp=luminous(0xffe6b3,2.1);M.red=luminous(0xfc4a25,3);M.green=luminous(0x8edcb8,3);
const boxGeo=new THREE.BoxGeometry(1,1,1);const cylCache={};
function box(w,h,d,x,y,z,mat=M.steel,parent=scene){const o=new THREE.Mesh(boxGeo,mat);o.scale.set(w,h,d);o.position.set(x,y,z);o.castShadow=true;o.receiveShadow=true;parent.add(o);return o;}
function cyl(r,h,x,y,z,mat=M.steel,parent=scene,segments=16){const k=[r,h,segments].join(',');const geo=cylCache[k]??=new THREE.CylinderGeometry(r,r,h,segments);const o=new THREE.Mesh(geo,mat);o.position.set(x,y,z);o.castShadow=true;o.receiveShadow=true;parent.add(o);return o;}
function ball(r,x,y,z,mat,parent=scene){const o=new THREE.Mesh(new THREE.SphereGeometry(r,12,8),mat);o.position.set(x,y,z);o.castShadow=true;parent.add(o);return o;}
function beam(a,b,w,d,mat=M.steel,parent=scene){const av=new THREE.Vector3(...a),bv=new THREE.Vector3(...b);const o=box(w,av.distanceTo(bv),d,0,0,0,mat,parent);o.position.copy(av).add(bv).multiplyScalar(.5);o.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),bv.sub(av).normalize());return o;}
function pipe(points,r,mat=M.steel,parent=scene){const c=new THREE.CatmullRomCurve3(points.map(p=>new THREE.Vector3(...p)));const o=new THREE.Mesh(new THREE.TubeGeometry(c,32,r,8,false),mat);parent.add(o);return o;}
function label(text,w,h,x,y,z,opts={}){const cv=document.createElement('canvas');cv.width=1024;cv.height=Math.round(1024*h/w);const ctx=cv.getContext('2d');ctx.fillStyle=opts.bg||'#14252b';ctx.fillRect(0,0,cv.width,cv.height);ctx.fillStyle=opts.color||'#c8d6d3';ctx.textAlign='center';ctx.textBaseline='middle';ctx.font=`${opts.weight||600} ${opts.size||Math.round(cv.height*.52)}px Arial`;ctx.fillText(text,cv.width/2,cv.height/2);const tex=new THREE.CanvasTexture(cv);tex.colorSpace=THREE.SRGBColorSpace;const o=new THREE.Mesh(new THREE.PlaneGeometry(w,h),new THREE.MeshStandardMaterial({map:tex,roughness:.8,metalness:.15,side:THREE.DoubleSide}));o.position.set(x,y,z);if(opts.rx)o.rotation.x=opts.rx;if(opts.ry)o.rotation.y=opts.ry;(opts.parent||scene).add(o);return o;}
function light(color,intensity,x,y,z,distance){const o=new THREE.PointLight(color,intensity,distance,2);o.position.set(x,y,z);scene.add(o);return o;}
let seed=83;function rand(){seed=(seed*1664525+1013904223)>>>0;return seed/4294967296;}

// Floating cutaway foundation and the wet service lane.
box(27,.7,16,0,-.35,0,M.slab);box(26.9,.12,15.9,0,.03,0,M.concrete);
box(27,.13,.15,0,-.12,8.02,M.edge);box(.15,.13,16,13.52,-.12,0,M.edge);
box(25.5,.04,3.4,0,.115,5.55,M.road);
const roadMark=material(0xb0aaa0,.05,.9);
for(let x=-12;x<12;x+=2.2)box(1.05,.014,.045,x,.145,5.8,roadMark);
box(25,.015,.045,0,.15,3.97,M.yellow);box(25,.015,.045,0,.15,7.12,M.yellow);
for(let i=0;i<38;i++){const x=rand()*25-12.5,z=rand()*15-7.5;box(.012,.006,.2+rand()*1.7,x,.103,z,M.slab);}
for(let x=-12.3;x<13;x+=2.5){cyl(.045,.65,x,.44,7.6,M.dark);box(.09,.07,.09,x,.7,7.6,M.white);if(x<10.5)beam([x,.53,7.6],[x+2.5,.53,7.6],.035,.035,M.edge);}
// A raised production floor leaves the logistics bay exposed.
box(25,.3,8.2,0,2.75,-1.6,M.steel);box(24.9,.06,8.1,0,2.93,-1.6,M.concrete);
for(let x=-11.7;x<=12;x+=3.9){for(const z of [-5.4,2.1]){box(.24,2.65,.24,x,1.45,z,M.dark);box(.55,.12,.55,x,.16,z,M.steel);for(const dx of [-.19,.19])for(const dz of [-.19,.19])cyl(.035,.035,x+dx,.24,z+dz,M.edge,scene,8);}box(.16,.3,7.5,x,2.5,-1.6,M.dark);}
for(let x=-12;x<12;x+=.5){box(.018,.012,8,x,2.973,-1.6,M.edge);}
for(const z of [-5.55,2.4]){for(let x=-12.2;x<=12.3;x+=1.55){box(.045,.9,.045,x,3.43,z,M.dark);box(.12,.07,.12,x,3.02,z,M.edge);}box(24.6,.055,.055,0,3.88,z,M.edge);box(24.6,.035,.035,0,3.42,z,M.dark);box(24.6,.13,.055,0,3.03,z,M.yellow);}

// Rear brickwork, windows and industrial shell.
box(25,.95,.24,0,3.46,-5.7,M.brick);
for(let j=0;j<5;j++)for(let i=0;i<55;i++){box(.006,.17,.008,-12.3+i*.46+(j%2)*.23,3.08+j*.18,-5.571,M.slab);}
for(let j=0;j<6;j++)box(25,.012,.008,0,3+j*.18,-5.565,M.slab);
for(let x=-11.7;x<11.6;x+=3.9){box(.24,4.2,.25,x,5.0,-5.65,M.dark);box(3.55,1.6,.08,x+1.9,5.0,-5.67,M.glass);for(let dx=.25;dx<3.6;dx+=.6)box(.045,1.6,.13,x+dx,5,-5.58,M.steel);box(3.6,.06,.12,x+1.9,5,-5.55,M.edge);}
box(25,.22,.25,0,6.45,-5.65,M.dark);
for(const z of [-5.4,1.95]){for(const x of [-11.7,-3.9,3.9,11.7]){box(.18,4.55,.18,x,5.15,z,M.dark);box(.36,.1,.36,x,3.01,z,M.edge);}box(24,.18,.18,0,7.38,z,M.steel);}
for(const x of [-11.7,-7.8,-3.9,0,3.9,7.8,11.7]){box(.12,.16,7.45,x,7.38,-1.73,M.steel);beam([x,6.5,-5.4],[x,7.35,-4.2],.06,.06,M.edge);beam([x,6.5,1.95],[x,7.35,.8],.06,.06,M.edge);}
for(const z of [-4.6,-1.9,.9])box(24,.065,.065,0,7.43,z,M.steel);
for(let x=-11;x<=11;x+=2.4){box(.04,.55,.04,x,7.13,-1.3,M.edge);box(1.2,.07,.23,x,6.82,-1.3,M.dark);box(1.1,.035,.18,x,6.77,-1.3,M.lamp);}
for(const z of [-4.95,-4.7]){const p=cyl(.075,25,0,6.25,z,M.edge);p.rotation.z=Math.PI/2;}
pipe([[-12,3.2,-5.3],[-12,5.7,-5.3],[-11.7,6,-5.3],[11.5,6,-5.3],[12,5.7,-5.3],[12,3.2,-5.3]],.04,M.orange);
label('///  AFTERHOURS',6.3,1.0,-6.8,8.04,-5.65,{size:112});label('M O T O R   W O R K S',6.3,.28,-6.8,7.4,-5.65,{size:25});
// Rear overhead carriage rail.
box(24,.18,.2,0,6.9,-3.6,M.dark);
for(let x=-10;x<12;x+=5.5){box(.6,.15,.65,x,6.75,-3.6,M.orange);beam([x,6.7,-3.6],[x,5.5,-3.6],.04,.04,M.edge);}

const rollers=[];
function conveyor(z){box(24,.25,1.74,0,3.08,z,M.dark);for(const zz of [z-.87,z+.87])box(24,.14,.08,0,3.28,zz,M.edge);for(let x=-11.8;x<12;x+=.28){const r=cyl(.075,1.6,x,3.26,z,M.edge,scene,10);r.rotation.x=Math.PI/2;rollers.push(r);}for(let x=-11;x<=11;x+=2.4){box(.18,.28,1.92,x,3.01,z,M.steel);box(.18,.05,.11,x,3.4,z+.9,M.yellow);}}
conveyor(-3.6);conveyor(.15);
// Guide arrows and service walkways.
for(let x=-10;x<12;x+=3){label('→',.7,.5,x,2.983,-1.63,{rx:-Math.PI/2,bg:'#505b5e',color:'#b8bbae',size:480});}
box(23,.012,.035,0,2.985,-1.1,M.yellow);box(23,.012,.035,0,2.985,-2.05,M.yellow);

// Cars are meshes, with shaped metal bodies, glass cabins, trim and running gear.
function ringMesh(rings,mat,parent){const verts=[],idx=[];for(const [x,yb,yt,wb,wt] of rings){verts.push(x,yb,-wb,x,yb,wb,x,yt,wt,x,yt,-wt);}for(let i=0;i<rings.length-1;i++)for(let j=0;j<4;j++){let a=i*4+j,b=i*4+(j+1)%4,c=(i+1)*4+(j+1)%4,d=(i+1)*4+j;idx.push(a,b,d,b,c,d);}idx.push(0,3,2,0,2,1);let k=(rings.length-1)*4;idx.push(k,k+1,k+2,k,k+2,k+3);const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(verts,3));for(let i=0;i<idx.length;i+=3){const v=idx[i+1];idx[i+1]=idx[i+2];idx[i+2]=v;}g.setIndex(idx);g.computeVertexNormals();const o=new THREE.Mesh(g,mat);o.castShadow=true;o.receiveShadow=true;parent.add(o);return o;}
function quad(points,mat,parent){const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(points.flat(),3));g.setIndex([0,1,2,0,2,3]);g.computeVertexNormals();const o=new THREE.Mesh(g,mat);parent.add(o);return o;}
const wheels=[];
function car(color=M.silver,finished=false){const g=new THREE.Group();
ringMesh([[-2.15,.42,.67,.67,.7],[-1.85,.30,.88,.85,.85],[-1.15,.28,.96,.89,.86],[.8,.28,.92,.89,.86],[1.75,.34,.81,.82,.8],[2.12,.47,.68,.67,.68]],color,g);
box(3.85,.14,1.45,0,.32,0,M.dark,g);
// Greenhouse: black glass is framed by steel pillars and roof.
ringMesh([[-1.18,.88,1.02,.75,.73],[-.65,.95,1.55,.79,.64],[.58,.95,1.54,.79,.64],[1.23,.86,.94,.75,.73]],finished?M.glass:M.dark,g);
ringMesh([[-.7,1.51,1.56,.64,.62],[-.45,1.56,1.61,.64,.62],[.45,1.55,1.60,.64,.62],[.63,1.51,1.55,.64,.62]],color,g);
for(const s of [-1,1]){
beam([-1.18,.93,s*.77],[-.65,1.55,s*.64],.065,.055,color,g);beam([.62,1.55,s*.64],[1.23,.9,s*.76],.065,.055,color,g);beam([.03,.96,s*.79],[.03,1.56,s*.64],.055,.045,color,g);beam([-1.15,.96,s*.79],[1.2,.93,s*.79],.025,.025,M.edge,g);
box(.27,.025,.025,.4,.89,s*.873,M.edge,g);box(.23,.025,.025,-.55,.89,s*.873,M.edge,g);
beam([.1,.4,s*.894],[.1,.91,s*.865],.012,.012,M.dark,g);
box(3.1,.045,.045,0,.37,s*.88,M.edge,g);box(.23,.12,.16,.85,1.02,s*.87,color,g);
for(const x of [-1.35,1.32]){const tire=cyl(.36,.21,x,.36,s*.84,M.rubber,g,24);tire.rotation.x=Math.PI/2;const rim=cyl(.25,.222,x,.36,s*.85,M.edge,g,16);rim.rotation.x=Math.PI/2;const inner=cyl(.195,.229,x,.36,s*.85,M.dark,g,16);inner.rotation.x=Math.PI/2;const hub=cyl(.085,.245,x,.36,s*.85,M.silver,g,12);hub.rotation.x=Math.PI/2;const wg=new THREE.Group();wg.position.set(x,.36,s*.974);for(let a=0;a<5;a++){const sp=box(.035,.37,.017,0,0,0,M.silver,wg);sp.rotation.z=a*Math.PI/5;}g.add(wg);wheels.push(wg);}
box(.08,.09,.43,2.08,.64,s*.43,finished?M.lamp:M.white,g);box(.06,.085,.5,-2.1,.62,s*.4,finished?M.red:M.dark,g);
}
box(.05,.18,.75,2.1,.47,0,M.black,g);for(let z=-.34;z<.35;z+=.085)box(.06,.13,.025,2.13,.47,z,M.edge,g);
box(.06,.085,.32,-2.14,.47,0,M.white,g);box(1.05,.015,.014,1.52,.865,0,M.edge,g);
if(!finished){box(2.4,.03,.02,-.1,1.4,0,M.edge,g);}
return g;}
const factoryCars=[];
for(const z of [-3.6,.15])for(let i=0;i<4;i++){const g=car(M.silver,false);g.scale.setScalar(.84);g.position.set(-10+i*6,3.4,z);scene.add(g);factoryCars.push({g,x:-10+i*6,z});}
const roadCar=car(M.teal,true);roadCar.position.set(5,.16,5.55);scene.add(roadCar);
// Reflections below the road car are soft emissive pools, not extra lights.
function glowTexture(){const c=document.createElement('canvas');c.width=c.height=128;const ctx=c.getContext('2d');const g=ctx.createRadialGradient(64,64,0,64,64,64);g.addColorStop(0,'rgba(255,255,255,1)');g.addColorStop(.15,'rgba(255,255,255,.55)');g.addColorStop(1,'rgba(255,255,255,0)');ctx.fillStyle=g;ctx.fillRect(0,0,128,128);return new THREE.CanvasTexture(c);}
const glowTex=glowTexture();function glow(color,size,x,y,z,parent=scene,opacity=.5){const s=new THREE.Sprite(new THREE.SpriteMaterial({map:glowTex,color,transparent:true,opacity,blending:THREE.AdditiveBlending,depthWrite:false}));s.position.set(x,y,z);s.scale.set(size,size,1);parent.add(s);return s;}
for(const z of [-.43,.43])glow(0xffecd0,.7,2.13,.64,z,roadCar,.33);

// Six articulated robot cells. Local negative Z points toward the production line.
const robots=[];const sparks=[];
function castLink(parent, length, radius, finish) {
  // Flared bosses at the two pivots and a narrower forged section between them.
  const contour = [[0,0],[.82,0],[1,.055],[1,.14],[.77,.23],[.62,.65],[.74,.79],[.95,.87],[.95,.95],[.81,1],[0,1]];
  const profile = contour.map(([width,height]) => new THREE.Vector2(width*radius,height*length));
  const link = new THREE.Mesh(new THREE.LatheGeometry(profile,24),finish);
  link.scale.x=.88;
  link.castShadow=true;
  link.receiveShadow=true;
  parent.add(link);
}

function robot(x,z,flip,phase){const g=new THREE.Group();g.position.set(x,2.98,z);g.rotation.y=flip?Math.PI:0;scene.add(g);
box(.96,.18,.94,0,.09,0,M.dark,g);box(.82,.09,.8,0,.22,0,M.orange,g);cyl(.32,.33,0,.42,0,M.dark,g);cyl(.27,.12,0,.63,0,M.orangeLight,g);
const turret=new THREE.Group();turret.position.y=.69;g.add(turret);box(.43,.5,.5,0,.15,0,M.orange,turret);
const arm=new THREE.Group();arm.position.set(0,.35,0);turret.add(arm);const pivot=cyl(.25,.56,0,0,0,M.dark,arm);pivot.rotation.z=Math.PI/2;const cap=cyl(.15,.58,0,0,0,M.edge,arm);cap.rotation.z=Math.PI/2;
castLink(arm,1.2,.26,M.orange);
cyl(.068,.55,.18,.39,.11,M.dark,arm,16);
cyl(.038,.47,.18,.87,.11,M.edge,arm,16);
const elbow=new THREE.Group();elbow.position.y=1.2;arm.add(elbow);const ep=cyl(.22,.44,0,0,0,M.dark,elbow);ep.rotation.z=Math.PI/2;castLink(elbow,1.04,.21,M.orangeLight);
pipe([[-.16,.06,.07],[-.21,.31,.16],[-.17,.76,.14],[-.12,.96,.04]],.029,M.rubber,elbow);
const elbowCap=cyl(.145,.055,.23,0,0,M.edge,elbow,20);
elbowCap.rotation.z=Math.PI/2;
const wrist=new THREE.Group();wrist.position.y=1.04;elbow.add(wrist);ball(.17,0,0,0,M.dark,wrist);beam([0,0,0],[0,.32,0],.1,.1,M.edge,wrist);beam([0,.27,0],[0,.52,-.12],.06,.06,M.dark,wrist);
const tip=new THREE.Object3D();tip.position.set(0,.52,-.12);wrist.add(tip);
pipe([[.22,.05,.13],[.24,.5,.23],[.21,1,.15]],.038,M.black,arm);
pipe([[.18,-.1,.15],[.19,.45,.2],[.16,.85,.14]],.03,M.black,elbow);
// Ribs, cable clamps, a copper electrode and machined end caps remain attached to each moving link.
for (const side of [-1,1]) {
  const flange=cyl(.18,.028,side*.30,0,0,M.edge,arm,24);
  flange.rotation.z=Math.PI/2;
  for(let bolt=0;bolt<6;bolt++){
    const angle=bolt*Math.PI/3;
    const head=cyl(.024,.022,side*.324,.135*Math.cos(angle),.135*Math.sin(angle),M.dark,arm,6);
    head.rotation.z=Math.PI/2;
  }
}
for(const height of [.25,.85]) box(.095,.06,.10,.22,height,.17,M.edge,arm);
const copper=material(0xb87549,.82,.29);
beam([0,.31,-.015],[0,.52,-.12],.052,.052,copper,wrist);
robots.push({g,turret,arm,elbow,wrist,tip,phase});
// Each spark is a short line segment with its own looping ballistic trajectory.
const count=38,positions=new Float32Array(count*6);const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.BufferAttribute(positions,3));const sm=new THREE.LineBasicMaterial({color:0xffba57,transparent:true,opacity:.9,blending:THREE.AdditiveBlending,depthWrite:false});const lines=new THREE.LineSegments(geo,sm);scene.add(lines);const star=glow(0xffc073,.9,0,0,0,scene,.9);const spot=light(0xffa143,20,x,4,z,4);const parts=Array.from({length:count},()=>({dx:(rand()-.5)*5,dz:(rand()-.5)*4,dy:1.2+rand()*3.8,delay:rand()}));sparks.push({robot:robots.at(-1),lines,positions,star,spot,parts,phase});
}
robot(-7.1,1.75,false,0);robot(-4.9,1.75,false,1.7);robot(1.2,1.75,false,3.2);robot(-6.3,-2.0,true,.8);robot(-.9,-2.0,true,2.2);robot(9.4,-2.0,true,4.1);

// A cyan optical inspection portal.
const scanX=6.4,scanZ=.15;
for(const x of [scanX-1.6,scanX+1.6]){for(const z of [scanZ-1.12,scanZ+1.12]){box(.17,2.45,.17,x,4.2,z,M.edge);box(.07,2.15,.06,x,4.23,z+(z<scanZ?.11:-.11),M.cyan);}box(.23,.2,2.45,x,5.44,scanZ,M.steel);box(.1,.045,2.13,x,5.3,scanZ,M.cyan);}
for(const z of [scanZ-1.17,scanZ+1.17])box(3.45,.18,.17,scanX,5.45,z,M.steel);
box(3.45,.15,2.45,scanX,5.58,scanZ,M.dark);
label('OPTICAL QUALITY CONTROL',2.8,.25,scanX,5.58,scanZ+1.255,{size:49});
light(0x97e6ff,34,scanX,4.8,scanZ,6);
const scanPlane=new THREE.Mesh(new THREE.PlaneGeometry(1.92,1.85),new THREE.MeshBasicMaterial({color:0x68dcff,transparent:true,opacity:.09,side:THREE.DoubleSide,depthWrite:false,blending:THREE.AdditiveBlending}));scanPlane.rotation.y=Math.PI/2;scanPlane.position.set(scanX,4.25,scanZ);scene.add(scanPlane);
for(let i=0;i<0;i++){const l=box(.01,1.85,.012,scanX,4.25,scanZ-.9+i*.3,M.cyan);l.material=new THREE.MeshBasicMaterial({color:0x6bddea,transparent:true,opacity:.2});scanPlane.add(new THREE.Object3D());}
// Service cabinets and control panels.
function cabinet(x,y,z,rot=0){const g=new THREE.Group();g.position.set(x,y,z);g.rotation.y=rot;scene.add(g);box(.8,1.1,.55,0,.55,0,M.steel,g);box(.7,.95,.025,0,.56,.29,M.edge,g);box(.34,.24,.035,0,.8,.31,M.dark,g);box(.28,.17,.04,0,.8,.335,luminous(0x4ca3b2,.8),g);for(let i=0;i<3;i++){ball(.035,-.19+i*.18,.52,.33,i===0?M.red:M.green,g);}for(let i=0;i<6;i++)box(.48,.015,.014,0,.12+i*.045,.315,M.dark,g);pipe([[.25,.1,0],[.5,.1,0],[.6,0,.2],[.7,0,.6]],.025,M.black,g);}
cabinet(-10.8,3,1.3);cabinet(-1.7,3,1.6);cabinet(9.3,3,1.5);
// Taped cartons carry printed shipping labels at different shelf depths.
const cardboard = [0x887459,0x997e59,0x746657].map(color=>material(color,.02,.94));
const tape = material(0x9a8b68,.08,.53);
const labelCanvas = document.createElement('canvas');
labelCanvas.width=256; labelCanvas.height=128;
const ink=labelCanvas.getContext('2d');
ink.fillStyle='#cec9af'; ink.fillRect(0,0,256,128);
ink.fillStyle='#30332e'; ink.font='bold 22px monospace'; ink.fillText('AH / PARTS',12,28);
let barcodeX=12;
while(barcodeX<243){const width=2+Math.floor(rand()*5);ink.fillRect(barcodeX,41,width,48);barcodeX+=width+2+Math.floor(rand()*3);}
ink.font='18px monospace';ink.fillText('MW    004-726',12,113);
const labelTexture=new THREE.CanvasTexture(labelCanvas);labelTexture.colorSpace=THREE.SRGBColorSpace;
const shippingLabel=new THREE.MeshStandardMaterial({map:labelTexture,roughness:.92});
for(const sx of [-7,-1.2,5]) {
  for(const x of [sx-2.1,sx+2.1]) for(const z of [.05,1.5]) box(.09,2.3,.09,x,1.25,z,M.orange);
  for(const y of [.35,1.13,1.94]){
    box(4.3,.1,1.4,sx,y,.77,M.edge);box(4.4,.12,.09,sx,y+.05,1.62,M.orangeLight);
    for(let j=0;j<6;j++){
      if(rand()<.15)continue;
      const x=sx-1.75+j*.69, h=.29+rand()*.31, z=.89+rand()*.22, top=y+h+.07;
      box(.48+rand()*.14,h,.6,x,top-h/2,z,cardboard[j%3]);
      box(.065,.005,.605,x,top+.002,z,tape);
      box(.065,.10,.005,x,top-.05,z+.301,tape);
      box(.23,.115,.008,x+.1,top-h*.56,z+.305,shippingLabel);
    }
  }
}
// Pallets, shipping crates and floor machinery.
for(const [x,z] of [[-10.4,3.1],[2.5,3.1],[10.4,2.9]]){for(let i=0;i<7;i++)box(1.25,.05,.12,x,.25,z-.43+i*.14,M.box);for(const dx of [-.45,.45])box(.15,.15,1,x+dx,.15,z,M.box);box(1.03,.78,.9,x,.66,z,M.steel);for(let i=0;i<8;i++)box(1.05,.023,.025,x,.36+i*.08,z+.46,M.edge);for(let i=0;i<6;i++)box(.025,.02,.9,x-.43+i*.17,1.06,z,M.edge);}
function palletJack(x,z){box(.7,.15,.65,x,.27,z,M.yellow);box(.13,.1,1.2,x-.22,.19,z+.55,M.yellow);box(.13,.1,1.2,x+.22,.19,z+.55,M.yellow);for(const dx of [-.25,.25]){const wh=cyl(.12,.09,x+dx,.18,z,M.rubber);wh.rotation.z=Math.PI/2;}beam([x,.3,z-.2],[x,.9,z-.4],.045,.045,M.dark);box(.4,.055,.055,x,.91,z-.4,M.dark);}
palletJack(-4,3.15);palletJack(7.5,3.15);
// Workers lend scale to the machinery.
function worker(x,y,z,rotation=0){const g=new THREE.Group();g.position.set(x,y,z);g.rotation.y=rotation;g.scale.setScalar(1.35);scene.add(g);const skin=material(0xa7886c,.05,.82);function limb(a,b,r,mat){const av=new THREE.Vector3(...a),bv=new THREE.Vector3(...b);const o=cyl(r,av.distanceTo(bv),0,0,0,mat,g,10);o.position.copy(av).add(bv).multiplyScalar(.5);o.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),bv.sub(av).normalize());return o;}for(const sign of [-1,1]){limb([sign*.085,.13,0],[sign*.08,.5,0],.065,M.pants);box(.14,.08,.23,sign*.09,.065,.045,M.dark,g);limb([sign*.18,.82,0],[sign*.21,.64,.04],.052,M.pants);limb([sign*.21,.64,.04],[sign*.24,.49,.08],.047,M.pants);ball(.055,sign*.24,.46,.08,skin,g);}const torso=new THREE.Mesh(new THREE.CapsuleGeometry(.16,.18,6,12),M.jacket);torso.position.y=.69;torso.scale.z=.66;g.add(torso);box(.285,.035,.23,0,.7,0,M.white,g);for(const sign of [-1,1])box(.028,.3,.22,sign*.09,.73,0,M.white,g);cyl(.05,.07,0,.94,0,skin,g);const head=ball(.103,0,1.055,0,skin,g);head.scale.y=1.1;const helmet=new THREE.Mesh(new THREE.SphereGeometry(.13,16,10,0,Math.PI*2,0,Math.PI/2),M.yellow);helmet.position.y=1.105;g.add(helmet);cyl(.145,.025,0,1.11,0,M.yellow,g);}
worker(-10.9,.13,2.55,.3);worker(3.2,2.99,1.4,-.4);worker(-8.7,.13,2.7,-.5);worker(10.8,.13,2.45,-.65);worker(10.3,2.99,-4.9,1.4);
// Loading bay shutter and hazard protection at the right end.
box(.2,3.1,3.5,12.05,4.5,-3.7,M.dark);
for(let y=3;y<6;y+=.17)box(.25,.045,3.1,11.92,y,-3.7,M.edge);
for(const z of [-5.4,-2]){box(.35,3.1,.3,11.85,4.5,z,M.orange);for(let y=3.1;y<5.9;y+=.43){const b=box(.025,.15,.34,11.66,y,z,M.dark);b.rotation.x=-.35;}}
label('LOGISTICS   /   04',2.7,.34,11.7,6.25,-3.7,{ry:-Math.PI/2,size:76});
// Industrial ventilation on the left end, cut away to reveal the line.
for(let x=-12.5;x<-10.9;x+=.32){const p=pipe([[x,.25,-.6],[x,2.7,-.6],[x,4.8,-1.3],[x,5.4,-3],[x,5.4,-5.6]],.1,M.edge);}
box(1.8,2.6,1.8,-12,.95,-3.8,M.dark);
for(let i=0;i<15;i++)box(1.85,.035,.025,-12,.2+i*.14,-2.88,M.edge);
// Stairs, stringers and guardrails at the near left corner.
for(let i=0;i<13;i++){const x=-10.3+i*.23,y=.2+i*.213;box(.28,.08,1.05,x,y,2.85,M.edge);box(.03,.015,1.04,x+.12,y+.05,2.85,M.yellow);}
for(const z of [2.28,3.42]){beam([-10.5,.05,z],[-7.45,2.87,z],.12,.12,M.dark);beam([-10.5,1.05,z],[-7.45,3.86,z],.045,.045,M.edge);for(let i=0;i<4;i++)beam([-10.4+i*.94,.2+i*.85,z],[-10.4+i*.94,1.14+i*.85,z],.04,.04,M.dark);}
// Warm utility lighting underneath the deck.
for(const x of [-8,-2,4,10]){box(1.4,.04,.16,x,2.53,1.1,M.lamp);light(0xffb978,9,x,2.2,1.8,5);}
for(const x of [-11.5,11.5]){cyl(.055,2.8,x,1.55,6.85,M.dark);beam([x,2.9,6.85],[x,2.9,6.35],.045,.045,M.dark);box(.22,.06,.55,x,2.9,6.3,M.dark);box(.18,.015,.45,x,2.86,6.3,M.lamp);light(0xffdfad,14,x,2.7,6.3,5);}
// A few safety cones and small details.
for(const x of [-11.3,-10.7,11.4]){box(.3,.04,.3,x,.17,3.7,M.dark);const co=new THREE.Mesh(new THREE.ConeGeometry(.12,.37,12),M.orange);co.position.set(x,.37,3.7);scene.add(co);cyl(.074,.05,x,.37,3.7,M.white);}
label('MOTOR WORKS  /  NIGHT OPERATIONS',8,.35,0,-.35,8.055,{size:34,bg:'#27363b',color:'#8a9e9f'});

// Small, separable bloom pass for the welding arcs and inspection lights.
const rt=new THREE.WebGLRenderTarget(innerWidth,innerHeight,{type:THREE.HalfFloatType});
rt.samples=4;
const bloomA=new THREE.WebGLRenderTarget(Math.ceil(innerWidth/3),Math.ceil(innerHeight/3),{type:THREE.HalfFloatType});
const bloomB=bloomA.clone();const postScene=new THREE.Scene();const postCamera=new THREE.OrthographicCamera(-1,1,1,-1,0,1);
const vertexShader='varying vec2 vUv; void main(){vUv=uv; gl_Position=vec4(position.xy,0.,1.);}';
const brightMaterial=new THREE.ShaderMaterial({vertexShader,fragmentShader:'uniform sampler2D tex; varying vec2 vUv; void main(){vec3 c=texture2D(tex,vUv).rgb;float b=max(c.r,max(c.g,c.b));gl_FragColor=vec4(c*smoothstep(1.3,3.8,b),1.);}',uniforms:{tex:{value:rt.texture}},depthWrite:false,depthTest:false});
const blurMaterial=new THREE.ShaderMaterial({vertexShader,fragmentShader:'uniform sampler2D tex;uniform vec2 direction;varying vec2 vUv;void main(){vec3 c=texture2D(tex,vUv).rgb*.137027;c+=texture2D(tex,vUv+direction*1.384615).rgb*.316216;c+=texture2D(tex,vUv-direction*1.384615).rgb*.316216;c+=texture2D(tex,vUv+direction*3.230769).rgb*.070270;c+=texture2D(tex,vUv-direction*3.230769).rgb*.070270;gl_FragColor=vec4(c,1.);}',uniforms:{tex:{value:bloomA.texture},direction:{value:new THREE.Vector2()}},depthWrite:false,depthTest:false});
const finalMaterial=new THREE.ShaderMaterial({vertexShader,fragmentShader:'uniform sampler2D tex;uniform sampler2D bloom;varying vec2 vUv;void main(){vec3 c=texture2D(tex,vUv).rgb+texture2D(bloom,vUv).rgb*.13;c*=.92;c=clamp((c*(2.51*c+.03))/(c*(2.43*c+.59)+.14),0.,1.);c=pow(c,vec3(1./2.2));float vignette=1.-.17*pow(length((vUv-.5)*1.3),2.);gl_FragColor=vec4(c*vignette,1.);}',uniforms:{tex:{value:rt.texture},bloom:{value:bloomA.texture}},depthWrite:false,depthTest:false});
const postQuad=new THREE.Mesh(new THREE.PlaneGeometry(2,2),brightMaterial);postScene.add(postQuad);
function renderFrame(){
 renderer.info.autoReset=false;renderer.info.reset();
 if (!state.highQuality) {
   renderer.setRenderTarget(null);
   renderer.render(scene, camera);
   return;
 }
 const size=renderer.getDrawingBufferSize(new THREE.Vector2());if(rt.width!==size.x||rt.height!==size.y){rt.setSize(size.x,size.y);bloomA.setSize(Math.ceil(size.x/3),Math.ceil(size.y/3));bloomB.setSize(Math.ceil(size.x/3),Math.ceil(size.y/3));}
 renderer.setRenderTarget(rt);renderer.render(scene,camera);
 postQuad.material=brightMaterial;renderer.setRenderTarget(bloomA);renderer.render(postScene,postCamera);
 postQuad.material=blurMaterial;blurMaterial.uniforms.tex.value=bloomA.texture;blurMaterial.uniforms.direction.value.set(1.8/bloomA.width,0);renderer.setRenderTarget(bloomB);renderer.render(postScene,postCamera);
 blurMaterial.uniforms.tex.value=bloomB.texture;blurMaterial.uniforms.direction.value.set(0,1.8/bloomA.height);renderer.setRenderTarget(bloomA);renderer.render(postScene,postCamera);
 postQuad.material=finalMaterial;renderer.setRenderTarget(null);renderer.render(postScene,postCamera);
}


// Overhead luminaires throw separate pools of working light across the floor.
for (const x of [-9, -3, 3, 9]) {
  const fixture = new THREE.SpotLight(0xc5ddf0, 75, 12, .91, .82, 2);
  fixture.position.set(x, 6.72, -1.3);
  fixture.target.position.set(x, 2.85, .3);
  scene.add(fixture, fixture.target);
}
const productSpot = new THREE.SpotLight(0xffdfb1, 100, 14, .74, .83, 2);
productSpot.position.set(6, 6.7, 6);
productSpot.target.position.set(4, .6, 5.55);
scene.add(productSpot, productSpot.target);

// A cutaway paint cell with real inspection lighting and restrained spray mist.
for(const x of [-1.7,1.7]){for(const z of [-1.05,1.32]){box(.12,2.55,.12,x,4.2,z,M.edge);box(.055,2.23,.035,x,4.2,z+(z<0?.09:-.09),M.lamp);}box(.16,.15,2.5,x,5.48,.14,M.dark);}
box(3.55,.12,.8,0,5.57,-.72,M.dark);label('SURFACE / FINISH',2.8,.26,0,5.58,-.2,{size:60});
const paintGlass=new THREE.MeshPhysicalMaterial({color:0x9caeaa,metalness:.2,roughness:.2,transparent:true,opacity:.11,side:THREE.DoubleSide,depthWrite:false});
box(3.4,2.4,.025,0,4.2,-1.02,paintGlass);light(0xffdfae,28,0,4.8,.15,5);
const mistPositions=new Float32Array(60*3);const mistSeed=Array.from({length:60},()=>[rand(),rand(),rand()]);const mistGeo=new THREE.BufferGeometry();mistGeo.setAttribute('position',new THREE.BufferAttribute(mistPositions,3));
const mistMaterial=new THREE.PointsMaterial({color:0x709a95,size:.23,map:glowTex,transparent:true,opacity:.18,depthWrite:false});const mist=new THREE.Points(mistGeo,mistMaterial);scene.add(mist);
// Flanges, gussets and bolted foot plates describe the load path of the elevated deck.
for (const x of [-11.7,-7.8,-3.9,0,3.9,7.8,11.7]) {
  for (const z of [-5.4,2.1]) {
    for(const side of [-1,1]) box(.39,2.56,.042,x,1.44,z+side*.13,M.steel);
    beam([x,2.06,z],[x+.48,2.57,z],.085,.10,M.edge);
    beam([x,2.06,z],[x-.48,2.57,z],.085,.10,M.edge);
    for(const dx of [-.19,.19])for(const dz of [-.19,.19])
      cyl(.046,.044,x+dx,.246,z+dz,M.edge,scene,6);
  }
  for(const z of [-5.45,2.19])box(3.84,.045,.30,x,2.52,z,M.edge);
}
// Segmented sheet-metal extraction duct, flanged joints and overhead supports.
const galvanized=material(0x899498,.76,.35);
const duct=cyl(.24,23.5,0,6.65,-4.55,galvanized,scene,32);
duct.rotation.z=Math.PI/2;
for(let x=-11.4;x<12;x+=1.35){
  const collar=cyl(.257,.055,x,6.65,-4.55,M.edge,scene,32);
  collar.rotation.z=Math.PI/2;
  if(x<11) beam([x,6.88,-4.55],[x,7.4,-4.55],.024,.045,M.dark);
}
for(const x of [-8,-2,4,10]){
  const branch=pipe([[x,6.65,-4.55],[x,6.65,-3.87],[x,6.51,-3.55],[x,6.18,-3.55]],.105,galvanized);
  cyl(.18,.065,x,6.16,-3.55,M.dark);
}

// Batching the fixed factory keeps the scene responsive while all the machinery animates.
scene.updateMatrixWorld(true);const batches=new Map();
for(const o of [...scene.children]){if(!o.isMesh||o===scanPlane||Array.isArray(o.material)||o.material.transparent)continue;const key=o.material.uuid;const list=batches.get(key)||[];list.push(o);batches.set(key,list);}
for(const list of batches.values()){if(list.length<3&&!surfaceScale.has(list[0].material))continue;const geometries=list.map(o=>{const g=o.geometry.clone();g.applyMatrix4(o.matrixWorld);projectSurfaceUVs(g,surfaceScale.get(o.material));return g.index?g:g.toNonIndexed();});try{const merged=mergeGeometries(geometries,false);if(merged){const mesh=new THREE.Mesh(merged,list[0].material);mesh.castShadow=true;mesh.receiveShadow=true;scene.add(mesh);list.forEach(o=>scene.remove(o));}}finally{geometries.forEach(g=>g.dispose());}}

// Detailed, attributed automotive mesh. Every production vehicle has its own paint material.
const draco=new DRACOLoader();draco.setDecoderPath('./vendor/draco/');draco.setDecoderConfig({type:'wasm'});const loader=new GLTFLoader();loader.setDRACOLoader(draco);
document.getElementById('load-message').textContent='Loading vehicles and equipment…';
const [gltf,hdr]=await Promise.all([loader.loadAsync('./assets/ferrari.glb'),new RGBELoader().loadAsync('./assets/warehouse.hdr')]);hdr.mapping=THREE.EquirectangularReflectionMapping;scene.environment.dispose();scene.environment=hdr;scene.environmentIntensity=.35;const source=gltf.scene;source.rotation.y=Math.PI/2;source.updateMatrixWorld(true);const bounds=new THREE.Box3().setFromObject(source),size=bounds.getSize(new THREE.Vector3()),center=bounds.getCenter(new THREE.Vector3());source.position.set(-center.x,-bounds.min.y,-center.z);const normalization=4.25/size.x;source.scale.multiplyScalar(normalization);source.position.multiplyScalar(normalization);
const shadowTex=await new THREE.TextureLoader().loadAsync('./assets/car-shadow.png');shadowTex.center.set(.5,.5);shadowTex.rotation=Math.PI/2;
const rawPaint=new THREE.Color(0x9caaa8);let finishColor=new THREE.Color(0x08555b);const vehicleRecords=[];const clickableVehicles=[];
function grainTexture() {
  const size=128, pixels=new Uint8Array(size*size*4);
  for(let i=0;i<pixels.length;i+=4){
    const value=155+Math.floor(rand()*94);
    pixels.set([value,value,value,255],i);
  }
  const texture=new THREE.DataTexture(pixels,size,size);
  texture.wrapS=texture.wrapT=THREE.RepeatWrapping;
  texture.repeat.set(28,28);
  texture.generateMipmaps=true;
  texture.minFilter=THREE.LinearMipmapLinearFilter;
  texture.magFilter=THREE.LinearFilter;
  texture.needsUpdate=true;
  return texture;
}
const finishGrain=grainTexture();
const tyreFinish=new THREE.MeshStandardMaterial({color:0x15181b,roughness:.91,bumpMap:finishGrain,bumpScale:.0012});
const leatherFinish=new THREE.MeshStandardMaterial({color:0x212426,roughness:.78,bumpMap:finishGrain,bumpScale:.001});
const lensFinish=new THREE.MeshPhysicalMaterial({color:0xaec1c9,metalness:.36,roughness:.11,clearcoat:1,emissive:0x567083,emissiveIntensity:.3});
const tailLens=new THREE.MeshPhysicalMaterial({color:0x771c19,roughness:.13,clearcoat:1,emissive:0xa91e0c,emissiveIntensity:.55});

function fitVehicle(group,finished){group.clear();const clone=source.clone(true);group.add(clone);const paint=new THREE.MeshPhysicalMaterial({color:finished?finishColor:rawPaint,metalness:finished?.54:.83,roughness:.31,clearcoat:finished?1:0,roughnessMap:finishGrain,clearcoatRoughness:.105});const record={group,clone,paint,finished,wheels:[],glass:[],interior:[]};
 clone.traverse(o=>{if(!o.isMesh)return;
 if(!finished && /steering|carpet|leather|carbon|interior|wiper|nuts|centre/i.test(o.name)){
   o.visible=false;
 }o.castShadow=true;o.receiveShadow=true;o.userData.vehicle=record;clickableVehicles.push(o);if(o.name==='body')o.material=paint;else if(o.name==='glass'){o.material=new THREE.MeshPhysicalMaterial({color:0x273b40,metalness:.08,roughness:.07,transparent:true,opacity:.28,depthWrite:false});record.glass.push(o);}else if(o.name.startsWith('rim_')){o.material=new THREE.MeshStandardMaterial({color:0x78838a,metalness:.85,roughness:.32});}else if(o.name==='trim'||o.name==='plastic_gray'||o.name==='grills'){o.material=M.rubber;}else if(/interior|leather|carpet|carbon/.test(o.name)){o.material=leatherFinish;}else if(o.name==='metal'){o.material=M.steel;}else if(/^tire/.test(o.name)){o.material=tyreFinish;}
 else if(o.name==='lights_red'){o.material=tailLens;}
 else if(o.name==='lights'){o.material=finished?lensFinish:matteLamp;}
 else if(o.name==='leds'){o.material=finished?M.lamp:matteLamp;}if(/steering|carpet|leather|carbon|interior|wiper|nuts|centre/i.test(o.name))record.interior.push(o);});
 for(const name of ['wheel_fl','wheel_fr','wheel_rl','wheel_rr']){const w=clone.getObjectByName(name);if(w)record.wheels.push(w);}
 const sh=new THREE.Mesh(new THREE.PlaneGeometry(4.7,2.3),new THREE.MeshBasicMaterial({map:shadowTex,transparent:true,opacity:.65,depthWrite:false,blending:THREE.MultiplyBlending}));sh.rotation.x=-Math.PI/2;sh.position.y=.018;sh.renderOrder=1;group.add(sh);
 if(!finished){box(2.6,.12,1.05,0,-.04,0,M.dark,group);for(const x of [-.9,.9])for(const z of [-.48,.48])box(.13,.25,.13,x,.08,z,M.orange,group);}
 vehicleRecords.push(record);return record;
}
const matteLamp=new THREE.MeshStandardMaterial({color:0xc9d1c9,metalness:.35,roughness:.26});
for(const item of factoryCars){
 item.record=fitVehicle(item.g,false);
 if(item.z<0) item.record.clone.traverse(part=>{
   if(part.isMesh && !['body','trim','grills'].includes(part.name))part.visible=false;
 });
}
const hero=fitVehicle(roadCar,true);draco.dispose();

// Capture the lit steelwork once for reflections on moving bodies.
// The HDR environment still supplies the overhead light beyond the cutaway.
const reflectionBuilder = new THREE.PMREMGenerator(renderer);
const temporaryCards = new THREE.Group();
scene.add(temporaryCards);
function reflectionCard(x,y,z,width,height,colour) {
  const card=new THREE.Mesh(new THREE.PlaneGeometry(width,height),
    new THREE.MeshBasicMaterial({color:new THREE.Color(colour).multiplyScalar(3),side:THREE.DoubleSide}));
  card.position.set(x,y,z);
  card.lookAt(x,2,0);
  temporaryCards.add(card);
}
reflectionCard(-2,8,7,18,.36,0xe5f1ff);
reflectionCard(4,5,-8,12,.55,0xd3eafd);
reflectionCard(1,2.5,9,10,.12,0xffdbac);
const captureTarget = new THREE.WebGLCubeRenderTarget(128,{type:THREE.HalfFloatType});
const probeCamera = new THREE.CubeCamera(.15,80,captureTarget);
for(const record of vehicleRecords)record.group.visible=false;
const originalBackground=scene.background;
scene.background=hdr;
function captureFinish(x,y,z){
  probeCamera.position.set(x,y,z);
  probeCamera.update(renderer,scene);
  return reflectionBuilder.fromCubemap(captureTarget.texture).texture;
}
const floorReflection=captureFinish(0,4,.15);
const laneReflection=captureFinish(5,1.05,5.55);
for(const record of vehicleRecords){
  record.group.visible=true;
  record.paint.envMap=record.finished?laneReflection:floorReflection;
  record.paint.envMapIntensity=record.finished?.68:.87;
  for(const pane of record.glass){pane.material.envMap=record.paint.envMap;pane.material.envMapIntensity=.9;}
}
scene.background=originalBackground;
scene.remove(temporaryCards);
temporaryCards.children.forEach(card=>{card.material.dispose();card.geometry.dispose();});
captureTarget.dispose();
reflectionBuilder.dispose();

const controls=new OrbitControls(camera,renderer.domElement);controls.enableDamping=true;controls.dampingFactor=.075;controls.target.copy(target);controls.minDistance=5;controls.maxDistance=innerWidth<760?130:65;controls.maxPolarAngle=Math.PI*.48;controls.minPolarAngle=.12;controls.enablePan=true;controls.panSpeed=.55;controls.rotateSpeed=.55;controls.zoomSpeed=.8;
const mobile=()=>innerWidth<760;
const state={time:0,speed:1,paused:false,selected:'overview',follow:false,highQuality:true,tour:false,completed:0,assetsLoaded:true};
let cameraTween=null,followVehicle=null,last=performance.now(),dragStart=null,frameCount=0,autoOrbit=!matchMedia('(prefers-reduced-motion: reduce)').matches;
const overviewPosition=()=>new THREE.Vector3(-22,25,34).multiplyScalar(mobile()?2.45:1);
const views={overview:{target:[0,2.4,-.2]},welding:{target:[-6.1,4.08,.22],position:[-9.85,7.85,5.25]},painting:{target:[0,4,.1],position:[-5,7.4,11]},inspection:{target:[6.5,4,.1],position:[13,7.3,10]},finished:{target:[5.2,.9,5.55],position:[1.75,2.38,9.12]}};
const zoneDefs=[{id:'welding',label:'Welding',pos:[-8.5,5,.3],size:[6,3,4],pick:[-7.6,4,.1]},{id:'painting',label:'Paint',pos:[0,5.6,.15],size:[3.8,3,2.6],pick:[0,4,.15]},{id:'inspection',label:'Optical inspection',pos:[6.5,5.8,.15],size:[3.5,3,2.8],pick:[6.4,4,.15]},{id:'finished',label:'Finished car',pos:[5.2,1.9,5.55],size:[5,2,2.4],pick:[5.2,1,5.55]}];
const pickZones=[];for(const z of zoneDefs){const pick=box(...z.size,...z.pick,new THREE.MeshBasicMaterial({visible:false}));pick.userData.zone=z.id;pickZones.push(pick);}
function setView(id,{immediate=false,preserveTour=false}={}){if(!views[id])return;state.selected=id;state.follow=false;followVehicle=null;autoOrbit=false;if(!preserveTour)state.tour=false;const v=views[id];const target=new THREE.Vector3(...v.target);let pos=id==='overview'?overviewPosition():new THREE.Vector3(...v.position);if(id!=='overview'&&mobile()){pos.sub(target).multiplyScalar(1.3).add(target);camera.setViewOffset(innerWidth,innerHeight,0,innerHeight*.22,innerWidth,innerHeight);}else camera.clearViewOffset();if(immediate){camera.position.copy(pos);controls.target.copy(target);controls.update();cameraTween=null;}else cameraTween={from:camera.position.clone(),to:pos,fromTarget:controls.target.clone(),toTarget:target,start:performance.now(),duration:1250};api.onSelection?.(id);}
function follow(){state.follow=!state.follow;if(state.follow){followVehicle=factoryCars.filter(c=>c.z>.0).reduce((a,b)=>Math.abs(a.g.position.x-views[state.selected].target[0])<Math.abs(b.g.position.x-views[state.selected].target[0])?a:b);cameraTween=null;autoOrbit=false;}else followVehicle=null;return state.follow;}
function pause(){state.paused=!state.paused;return state.paused;}
function setColor(hex){finishColor.set(hex);hero.paint.color.copy(finishColor);mistMaterial.color.copy(finishColor).lerp(new THREE.Color(0xe4e9e2),.6);}
function quality(){state.highQuality=!state.highQuality;renderer.setPixelRatio(state.highQuality?Math.min(devicePixelRatio,1.4):1);renderer.shadowMap.enabled=state.highQuality;rt.samples=state.highQuality?4:0;rt.dispose();return state.highQuality;}
function zoom(mult){cameraTween=null;camera.position.sub(controls.target).multiplyScalar(mult).add(controls.target);controls.update();}
const sparkPos=new THREE.Vector3();const screen=new THREE.Vector3();
const dwellSeconds = 4;
const cycleSeconds = 7;
const weldStations = new Map([[0, -1.05], [1, 1.05], [3, -.3]]);
const probe = new THREE.Raycaster();
const down = new THREE.Vector3(0, -1, 0);
const sampleCar = factoryCars.find(car => car.z > 0);
const bodyMesh = sampleCar.record.clone.getObjectByName('body');
scene.updateMatrixWorld(true);

// Sample the actual panel once. Identical carriers reuse these local contact points.
for (const [index, offset] of weldStations) {
  const robot = robots[index];
  const side = index === 3 ? -.55 : .55;
  for (const lateral of [side, side * .7, 0]) {
    const origin = sampleCar.g.position.clone().add(new THREE.Vector3(offset, 3, lateral));
    probe.set(origin, down);
    const hit = probe.intersectObject(bodyMesh, true)[0];
    if (hit) {
      robot.contact = sampleCar.g.worldToLocal(hit.point.clone());
      break;
    }
  }
}

function aimWeldingArm(robot, carrier, elapsed) {
  robot.welding = false;
  if (!robot.contact || !carrier) return;
  const point = carrier.g.localToWorld(robot.contact.clone());
  const approach = THREE.MathUtils.smoothstep(elapsed, 0, .8);
  const retreat = THREE.MathUtils.smoothstep(elapsed, 3.2, 4);
  point.y += .48 * (1 - approach + retreat);
  const local = robot.g.worldToLocal(point.clone());
  const reach = Math.hypot(local.x, local.z);
  const height = local.y - 1.04;
  const upper = 1.2;
  const lower = Math.hypot(1.56, .12);
  const bend = -Math.acos(THREE.MathUtils.clamp((reach*reach + height*height - upper*upper - lower*lower)/(2*upper*lower), -1, 1));
  robot.turret.rotation.y = Math.atan2(-local.x, -local.z);
  robot.arm.rotation.set(Math.atan2(-reach, height) - Math.atan2(lower*Math.sin(bend), upper+lower*Math.cos(bend)), 0, 0);
  robot.elbow.rotation.x = bend + Math.atan2(.12, 1.56);
  robot.wrist.rotation.x = 0;
  robot.welding = elapsed >= .8 && elapsed < 3.2 && Math.sin(elapsed*16+robot.phase) > -.15;
}

function updateSimulation(t){
 const elapsed=t%cycleSeconds;
 const transfer=THREE.MathUtils.smoothstep(elapsed,dwellSeconds,cycleSeconds);
 const pitch=Math.floor(t/cycleSeconds)+transfer;
 state.transferring=elapsed>=dwellSeconds;
 state.progress=state.transferring?(elapsed-dwellSeconds)/(cycleSeconds-dwellSeconds):elapsed/dwellSeconds;

 for(const c of factoryCars){const prev=c.g.position.x;const x=((c.x+10+pitch*6)%24)-12;c.g.position.x=x;c.g.visible=x>-11.5&&x<11.5;if(c.z>0 && prev>10 && x<-10){
   state.completed++;
   if(state.follow && followVehicle===c)setView('finished');
 }const ratio=c.z<0||x<-.001?0:x>.001?1:THREE.MathUtils.smoothstep(elapsed,.35,3.55);c.record.paint.color.copy(rawPaint).lerp(finishColor,ratio);c.record.paint.roughness=.38-ratio*.19;c.record.paint.clearcoat=ratio;c.record.paint.metalness=.83-ratio*.29;const assembled=c.z>0&&x>3.1;c.record.wheels.forEach(w=>w.visible=assembled);c.record.glass.forEach(w=>w.visible=assembled);c.record.interior.forEach(w=>w.visible=assembled);}
 roadCar.position.x=state.selected==='finished'?5.2:((t*.55+17)%30)-15;roadCar.visible=Math.abs(roadCar.position.x)<12.5;hero.wheels.forEach(w=>w.rotation.x=state.selected==='finished'?0:-t*.9);
 const weldingCar=factoryCars.find(car=>car.z>0 && Math.abs(car.g.position.x+6)<.01);
 robots.forEach((r,i)=>{
 if(weldStations.has(i) && weldingCar && !state.transferring){
   aimWeldingArm(r,weldingCar,elapsed);
   return;
 }
 r.welding=false;
 const a=t*1.35+r.phase;r.turret.rotation.y=Math.sin(a*.45)*.13;r.arm.rotation.x=-.58+Math.sin(a)*.12;r.arm.rotation.z=Math.sin(a*.7)*.09;r.elbow.rotation.x=-1.52+Math.cos(a+.5)*.2;r.wrist.rotation.x=-.35+Math.sin(a*.9)*.13;});scene.updateMatrixWorld(true);
 sparks.forEach((s,i)=>{s.robot.tip.getWorldPosition(sparkPos);const active=s.robot.welding;s.lines.visible=active;s.star.visible=active;s.spot.intensity=active?10+Math.sin(t*75+i)*4:0;s.star.position.copy(sparkPos);s.star.scale.setScalar(.55+Math.sin(t*83+i)*.12);s.spot.position.copy(sparkPos);s.parts.forEach((p,j)=>{const life=((t*1.9+p.delay)%1)*.38;const k=j*6;s.positions[k]=sparkPos.x+p.dx*life;s.positions[k+1]=sparkPos.y+p.dy*life-5.8*life*life;s.positions[k+2]=sparkPos.z+p.dz*life;s.positions[k+3]=s.positions[k]-p.dx*.028;s.positions[k+4]=s.positions[k+1]-(p.dy-11.6*life)*.028;s.positions[k+5]=s.positions[k+2]-p.dz*.028;});s.lines.geometry.attributes.position.needsUpdate=true;});
 scanPlane.visible=!state.transferring;
 scanPlane.position.x=6-1.6+3.2*state.progress;
 mist.visible=!state.transferring && elapsed>.35 && elapsed<3.55;mistSeed.forEach((p,i)=>{mistPositions[i*3]=(p[0]-.5)*2.8;mistPositions[i*3+1]=3.7+((p[1]+t*.3)%1)*1.1;mistPositions[i*3+2]=(p[2]-.5)*1.8+.15;});mistGeo.attributes.position.needsUpdate=true;
}
function frame(now){requestAnimationFrame(frame);const dt=Math.min((now-last)/1000,.06);last=now;if(document.hidden)return;if(!state.paused)state.time+=dt*state.speed;updateSimulation(state.time);
 if(cameraTween){const p=Math.min(1,(now-cameraTween.start)/cameraTween.duration),e=p<.5?4*p*p*p:1-Math.pow(-2*p+2,3)/2;camera.position.lerpVectors(cameraTween.from,cameraTween.to,e);controls.target.lerpVectors(cameraTween.fromTarget,cameraTween.toTarget,e);if(p===1)cameraTween=null;}
 else if(state.follow&&followVehicle){const g=followVehicle.g;const currentStage=g.position.x< -3?'welding':g.position.x<3?'painting':'inspection';
 if(state.selected!==currentStage){
   state.selected=currentStage;
   api.onSelection?.(currentStage);
 }
 const tgt=new THREE.Vector3(g.position.x,4.05,g.position.z);controls.target.lerp(tgt,.035);camera.position.lerp(tgt.clone().add(new THREE.Vector3(-6,4,8)),.025);}
 else if(autoOrbit&&state.selected==='overview'&&!state.paused){const p=overviewPosition();p.x+=Math.sin(state.time*.065)*1.7;camera.position.lerp(p,.012);}
 controls.update();renderFrame();frameCount++;
 if(frameCount%2===0){const markers=zoneDefs.map(z=>{screen.set(...z.pos);if(z.id==='finished')screen.x=roadCar.position.x;screen.project(camera);return {...z,x:(screen.x*.5+.5)*innerWidth,y:(-.5*screen.y+.5)*innerHeight,visible:screen.z<1&&Math.abs(screen.x)<.95&&Math.abs(screen.y)<.9&&(z.id!=='finished'||roadCar.visible)};});api.onUpdate?.(state,markers);}
}
controls.addEventListener('start',()=>{cameraTween=null;autoOrbit=false;if(state.follow){state.follow=false;followVehicle=null;api.onFollowStop?.();}});
const raycaster=new THREE.Raycaster();const pointer=new THREE.Vector2();renderer.domElement.addEventListener('pointerdown',e=>dragStart={x:e.clientX,y:e.clientY});renderer.domElement.addEventListener('pointerup',e=>{if(!dragStart||Math.hypot(e.clientX-dragStart.x,e.clientY-dragStart.y)>5)return;pointer.set(e.clientX/innerWidth*2-1,-e.clientY/innerHeight*2+1);raycaster.setFromCamera(pointer,camera);const hits=raycaster.intersectObjects([...pickZones,...clickableVehicles],false).filter(({object})=>{
 for(let node=object;node;node=node.parent)if(!node.visible)return false;
 return true;
 });if(hits.length){const hit=hits[0].object;let id=hit.userData.zone;if(!id&&hit.userData.vehicle){const rec=hit.userData.vehicle;id=rec.finished?'finished':rec.group.position.x<-2?'welding':rec.group.position.x<3?'painting':'inspection';}if(id)setView(id);}});
window.addEventListener('resize',()=>{renderer.setSize(innerWidth,innerHeight);camera.aspect=innerWidth/innerHeight;if(mobile()&&state.selected!=='overview')camera.setViewOffset(innerWidth,innerHeight,0,innerHeight*.22,innerWidth,innerHeight);else camera.clearViewOffset();camera.updateProjectionMatrix();controls.maxDistance=mobile()?130:65;});
export const api={state,setView,follow,pause,setColor,quality,zoom,zoneDefs,onUpdate:null,onSelection:null,onFollowStop:null,screenshot(){renderFrame();return renderer.domElement.toDataURL('image/png');},debug(){return {assetsLoaded:true,carBounds:size.toArray(),meshCount:clickableVehicles.length,drawCalls:renderer.info.render.calls,triangles:renderer.info.render.triangles,time:state.time,selected:state.selected,paused:state.paused,follow:state.follow,
 carriers:factoryCars.filter(c=>c.z>0).map(c=>c.g.position.x),
 welding:robots.filter(r=>r.welding).map(r=>{
   const car=factoryCars.find(c=>c.z>0 && Math.abs(c.g.position.x+6)<.01);
   return car ? r.tip.getWorldPosition(new THREE.Vector3()).distanceTo(car.g.localToWorld(r.contact.clone())) : null;
 }), spray:mist.visible, scanning:scanPlane.visible};}};
setView('overview',{immediate:true});autoOrbit=!matchMedia('(prefers-reduced-motion: reduce)').matches;updateSimulation(0);renderFrame();requestAnimationFrame(frame);window.factory=api;
