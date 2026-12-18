import * as THREE from 'three';
import {STLLoader} from '/three/examples/jsm/loaders/STLLoader.js';
import {ThreeMFLoader} from '/three/examples/jsm/loaders/3MFLoader.js';
import {unzipSync} from '/three/examples/jsm/libs/fflate.module.js';

export async function modelPreview(file,container){
  if(file.size>80000000)throw Error('Choose a model under 80 MB.');
  const bytes=await file.arrayBuffer();
  const scene=new THREE.Scene();
  let object;
  if(/\.stl$/i.test(file.name)){
    object=new THREE.Mesh(new STLLoader().parse(bytes),new THREE.MeshStandardMaterial({color:0x1ab580,roughness:.55}));
  }else{
    const archive=unzipSync(new Uint8Array(bytes),{filter:f=>/plate_1\.png$/i.test(f.name)&&f.originalSize<10000000});
    const plate=Object.values(archive)[0];
    if(plate){
      const url=await thumbnail(new Blob([plate],{type:'image/png'}));
      const img=new Image();img.src=url;img.style.width='100%';container.replaceChildren(img);
      return ()=>url;
    }
    const manager=new THREE.LoadingManager();
    manager.setURLModifier(url=>url.startsWith('blob:')?url:'');
    object=new ThreeMFLoader(manager).parse(bytes);
  }
  const size=new THREE.Box3().setFromObject(object);
  if(size.isEmpty())throw Error('No printable meshes. Choose a product photo instead.');
  const pivot=new THREE.Group();
  object.position.sub(size.getCenter(new THREE.Vector3()));
  pivot.add(object);
  pivot.rotation.x=-Math.PI*.37;
  pivot.scale.setScalar(3.8/size.getSize(new THREE.Vector3()).length());
  scene.add(pivot,new THREE.HemisphereLight(0xffffff,0x7ba694,2));
  const key=new THREE.DirectionalLight(0xffffff,2.4);
  key.position.set(3,5,4);scene.add(key);
  const camera=new THREE.OrthographicCamera(-2,2,2,-2,.1,100);
  camera.position.z=8;
  const renderer=new THREE.WebGLRenderer({antialias:true,preserveDrawingBuffer:true});
  renderer.setSize(600,600,false);
  renderer.setClearColor(0xe6f6ee);
  const canvas=renderer.domElement;
  function draw(){renderer.render(scene,camera)}
  canvas.onpointerdown=e=>canvas.setPointerCapture(e.pointerId);
  canvas.onpointermove=e=>{
    if(!canvas.hasPointerCapture(e.pointerId))return;
    pivot.rotation.z+=e.movementX*.014;pivot.rotation.x+=e.movementY*.014;draw();
  };
  container.replaceChildren(canvas,document.createTextNode('Drag to rotate. Save to keep this view.'));
  draw();
  document.querySelector('dialog').addEventListener('close',()=>renderer.dispose(),{once:true});
  return ()=>canvas.toDataURL('image/jpeg',.85);
}
