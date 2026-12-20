// CPU perspective renderer for browsers where the WebGL context is disabled.
// Uses the same Three.js geometry, camera and backend-driven scene transforms.
import { Matrix4, Vector3 } from 'three';

export function canvasStage() {
  const domElement=document.createElement('canvas');
  const ctx=domElement.getContext('2d',{alpha:false});
  if(!ctx)throw new Error('No canvas context available');
  let w=1,h=1;
  const position=new Vector3(), world=new Matrix4(), projected=new Matrix4();
  const sun=new Vector3(-.44,.77,.46).normalize();
  const drawables=[];
  const background='#dce6e3';
  const palette=new Map();
  function shaded(material,light){
    const q=Math.max(0,Math.min(18,Math.round(light*16)));
    const color=material.color?.getHex()??0xa8bdae;
    const key=color*19+q;
    if(!palette.has(key)){
      const f=q/16;
      const sr=(k)=>Math.max(0,Math.min(255,Math.round(k*f+(1-f)*18)));
      palette.set(key,`rgb(${sr(color>>16)},${sr((color>>8)&255)},${sr(color&255)})`);
    }
    return palette.get(key);
  }
  return {
    domElement, setPixelRatio(){}, setClearColor(){},
    setSize(width,height){w=domElement.width=Math.max(1,Math.round(width));h=domElement.height=Math.max(1,Math.round(height));},
    render(scene,camera){
      scene.updateMatrixWorld();camera.updateMatrixWorld();
      projected.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
      drawables.length=0;
      scene.traverseVisible(m=>{
        if(!m.isMesh||m.material?.map||m.geometry.parameters?.width>100)return;
        const g=m.geometry,a=g.attributes.position,idx=g.index;
        if(!a)return;
        const points=new Array(a.count), normals=g.attributes.normal;
        world.copy(m.matrixWorld);
        for(let i=0;i<a.count;i++){
          position.fromBufferAttribute(a,i).applyMatrix4(world).applyMatrix4(projected);
          points[i]=[(position.x+1)*w*.5,(1-position.y)*h*.5,position.z];
        }
        const facing=new Vector3();
        const factor=m.material.isMeshBasicMaterial?1:null;
        const alpha=m.material.transparent?m.material.opacity:1;
        for(let i=0,len=idx?.count??a.count;i<len;i+=3){
          const ia=idx?idx.getX(i):i,ib=idx?idx.getX(i+1):i+1,ic=idx?idx.getX(i+2):i+2;
          const p=points[ia],q=points[ib],r=points[ic];
          const area=(q[0]-p[0])*(r[1]-p[1])-(q[1]-p[1])*(r[0]-p[0]);
          if((area>=0&&m.material.side!==2)||Math.max(p[2],q[2],r[2])>=1)continue;
          if(Math.max(p[0],q[0],r[0])<0||Math.min(p[0],q[0],r[0])>w||Math.max(p[1],q[1],r[1])<0||Math.min(p[1],q[1],r[1])>h)continue;
          const light=factor ?? (normals?.count ? .77 + Math.max(0,facing.fromBufferAttribute(normals,ia).transformDirection(world).dot(sun))*.33 : .92);
          drawables.push({p,q,r,z:(p[2]+q[2]+r[2])/3,fill:shaded(m.material,light),alpha,layer:m.userData.layer??6});
        }
      });
      drawables.sort((a,b)=>a.layer-b.layer||b.z-a.z);
      ctx.globalAlpha=1;ctx.fillStyle=background;ctx.fillRect(0,0,w,h);
      for(const {p,q,r,fill,alpha} of drawables){
        ctx.fillStyle=fill;ctx.globalAlpha=alpha;ctx.beginPath();ctx.moveTo(p[0],p[1]);ctx.lineTo(q[0],q[1]);ctx.lineTo(r[0],r[1]);ctx.closePath();ctx.fill();
      }
    },
    dispose(){drawables.length=0;palette.clear();}
  };
}
