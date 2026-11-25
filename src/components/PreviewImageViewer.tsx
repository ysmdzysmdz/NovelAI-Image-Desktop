import {useCallback,useEffect,useRef,useState,type ReactNode} from 'react';
import {Button} from './ui';
import {ImageActionMenu} from './ImageContextMenu';
import {useAppStore} from '../app/store';
import {desktopUiText} from '../shared/i18n';
import {imageActionText} from '../shared/images/image-actions';
import {zoomImageAt,type ImageView} from '../shared/images/image-zoom';
import type {AppLanguage} from '../shared/types';
export type PreviewImage={src:string;alt:string};
function imageAnchor(frame: HTMLElement, clientX: number, clientY: number) {
 const rect = frame.getBoundingClientRect();
 const matrix = new DOMMatrix(getComputedStyle(frame).transform);
 return {x:clientX-rect.left+matrix.e, y:clientY-rect.top+matrix.f};
}
export function PreviewImageViewer({images,index,onIndex,renderImage,onImageLoad,onImageError,showNavigation=true,onBackgroundClick,fitToWindow=false,clickToZoom=false,localImageMenu=false,language:previewLanguage}:{images:PreviewImage[];index:number;onIndex:(index:number)=>void;renderImage?:ReactNode;onImageLoad?:(image:HTMLImageElement)=>void;onImageError?:()=>void;showNavigation?:boolean;onBackgroundClick?:()=>void;fitToWindow?:boolean;clickToZoom?:boolean;localImageMenu?:boolean;language?:AppLanguage}) {
 const storedLanguage=useAppStore(s=>s.settings?.language),language=previewLanguage??storedLanguage;
 const actionText=imageActionText(language);
 const navigationLabels:Record<string,string[]>={'zh-CN':['上一页','下一页'],'zh-TW':['上一頁','下一頁'],'ja-JP':['前へ','次へ'],'ko-KR':['이전','다음']};
 const navigationText=navigationLabels[String(language)]??['Previous','Next'];
 const zoomLabels:Record<string,string[]>={'zh-CN':['缩小','放大'],'zh-TW':['縮小','放大'],'ja-JP':['縮小','拡大'],'ko-KR':['축소','확대']};
 const zoomText=zoomLabels[String(language)]??['Zoom out','Zoom in'];
 const [{zoom:scale,pan},setView]=useState<ImageView>({zoom:1,pan:{x:0,y:0}});
 const [aspectRatio,setAspectRatio]=useState(1);
 const [menu,setMenu]=useState<{src:string;x:number;y:number}|null>(null);
 const [notice,setNotice]=useState<{message:string}|null>(null);
 const closeMenu=useCallback(()=>setMenu(null),[]);
 const root=useRef<HTMLDivElement>(null),stage=useRef<HTMLDivElement>(null),img=useRef<HTMLImageElement>(null),transform=useRef<HTMLDivElement>(null),drag=useRef<{x:number;y:number;px:number;py:number}|null>(null);
 const moved=useRef(false);
 const image=images[index];
 const reset=()=>{setView({zoom:1,pan:{x:0,y:0}});};
 useEffect(()=>{reset();drag.current=null;closeMenu();},[image?.src,closeMenu]);
 useEffect(()=>{
  if(!notice)return;
  const timeout=window.setTimeout(()=>setNotice(null),3000);
  return ()=>window.clearTimeout(timeout);
 },[notice]);
 useEffect(()=>{root.current?.focus({preventScroll:true});},[]);
 useEffect(()=>{
  const viewport=stage.current;
  if(!viewport)return;
  const handleWheel=(event:WheelEvent)=>{
   event.preventDefault();
   if(event.deltaY===0)return;
   const frame=transform.current??img.current;
   if(!frame)return;
   // Recover the fitted top-left from the rendered translation. Both reads
   // describe the same DOM frame, including fractional pixels at Windows DPI.
   const anchor=imageAnchor(frame,event.clientX,event.clientY);
   setView(view=>zoomImageAt(view,anchor,event.deltaY<0?1.16:1/1.16));
  };
  // Match the main viewer: a non-passive listener can cancel native scrolling.
  viewport.addEventListener('wheel',handleWheel,{passive:false});
  return ()=>viewport.removeEventListener('wheel',handleWheel);
 },[]);
 function move(delta:number){const next=index+delta;if(next>=0&&next<images.length)onIndex(next);}
 async function copyLocalImage(src:string,target:'image'|'path'){
  await window.naiDesktop.copyLocalMediaToClipboard(src,target);
  setNotice({message:target==='image'?actionText.copied:actionText.pathCopied});
 }
 function zoom(factor:number){
  const frame=transform.current??img.current;
  if(frame)setView(view=>zoomImageAt(view,{x:frame.offsetWidth/2,y:frame.offsetHeight/2},factor));
 }
 function clampPan(nextPan:{x:number;y:number},zoom:number){
  const frame=transform.current??img.current,viewport=stage.current;
  if(!frame||!viewport)return nextPan;
  const baseLeft=(viewport.clientWidth-frame.offsetWidth)/2;
  const baseTop=(viewport.clientHeight-frame.offsetHeight)/2;
  const scaledWidth=frame.offsetWidth*zoom,scaledHeight=frame.offsetHeight*zoom;
  const minX=Math.min(frame.offsetWidth-scaledWidth,viewport.clientWidth-baseLeft-scaledWidth);
  const minY=Math.min(frame.offsetHeight-scaledHeight,viewport.clientHeight-baseTop-scaledHeight);
  const maxX=Math.max(0,-baseLeft),maxY=Math.max(0,-baseTop);
  return {
   x:Math.max(minX,Math.min(maxX,nextPan.x)),
   y:Math.max(minY,Math.min(maxY,nextPan.y)),
  };
 }
 return <div ref={root} className="image-preview-viewer" tabIndex={0} onMouseDown={e=>e.stopPropagation()} onClick={e=>{e.stopPropagation();if(moved.current){moved.current=false;return;}if(e.target===stage.current)onBackgroundClick?.();}} onKeyDown={e=>{
  if((e.target as HTMLElement).closest('input,textarea,[contenteditable="true"]'))return;
  if(localImageMenu&&image&&img.current&&stage.current&&e.target===root.current&&(e.key==='ContextMenu'||(e.shiftKey&&e.key==='F10'))){
   e.preventDefault();e.stopPropagation();
   const bounds=img.current.getBoundingClientRect();
   const viewport=stage.current.getBoundingClientRect();
   setMenu({src:image.src,x:Math.max(bounds.left,viewport.left),y:Math.max(bounds.top,viewport.top)});
   return;
  }
  const delta=e.key==='ArrowRight'||e.key==='ArrowDown'?1:e.key==='ArrowLeft'||e.key==='ArrowUp'?-1:0;
  if(delta&&showNavigation){e.preventDefault();e.stopPropagation();move(delta);}
 }}>
 <div className={`image-preview-controls${fitToWindow?' image-preview-controls-stacked':''}`}>
  {showNavigation&&<div className="image-preview-navigation"><Button disabled={index<=0} onClick={()=>move(-1)}>{navigationText[0]}</Button><span>{index+1} / {images.length}</span><Button disabled={index+1>=images.length} onClick={()=>move(1)}>{navigationText[1]}</Button></div>}
  <div className="image-preview-zoom"><Button aria-label={zoomText[0]} disabled={scale<=1} onClick={()=>zoom(1/1.25)}>−</Button><span>{Math.round(scale*100)}%</span><Button aria-label={zoomText[1]} disabled={scale>=8} onClick={()=>zoom(1.25)}>+</Button>{!fitToWindow&&<Button onClick={reset}>{desktopUiText(language,'viewer.reset')}</Button>}</div>
 </div>
 <div ref={stage} className="image-preview-stage" style={{cursor:scale>1?'grab':'default'}} onClick={e=>{
  if(!clickToZoom||moved.current||e.button!==0)return;
  const frame=transform.current??img.current;
  if(!frame)return;
  const bounds=frame.getBoundingClientRect();
  if(e.clientX<bounds.left||e.clientX>bounds.right||e.clientY<bounds.top||e.clientY>bounds.bottom)return;
  e.stopPropagation();
  const anchor=imageAnchor(frame,e.clientX,e.clientY);
  setView(view=>zoomImageAt(view,anchor,view.zoom>1?1/view.zoom:2));
 }} onPointerDown={e=>{
  moved.current=false;root.current?.focus({preventScroll:true});if(scale<=1||e.button!==0)return;e.preventDefault();e.currentTarget.setPointerCapture(e.pointerId);drag.current={x:e.clientX,y:e.clientY,px:pan.x,py:pan.y};
 }} onPointerMove={e=>{if(!drag.current)return;const d=drag.current; if(Math.abs(e.clientX-d.x)+Math.abs(e.clientY-d.y)>4)moved.current=true; const nextPan={x:d.px+e.clientX-d.x,y:d.py+e.clientY-d.y};setView(view=>({...view,pan:clampPan(nextPan,view.zoom)}));}} onPointerUp={()=>{drag.current=null;}} onPointerCancel={()=>{drag.current=null;}} onLostPointerCapture={()=>{drag.current=null;}}>
 {renderImage?<div ref={transform} className="image-preview-transform" style={{transform:`translate(${pan.x}px,${pan.y}px) scale(${scale})`}} onDragStart={e=>e.preventDefault()}>{renderImage}</div>:image&&<img ref={img} src={image.src} alt={image.alt} draggable={false}
  onContextMenu={localImageMenu?event=>{
   event.preventDefault();event.stopPropagation();
   setMenu({src:image.src,x:event.clientX,y:event.clientY});
  }:undefined}
  onError={onImageError} onLoad={event=>{const image=event.currentTarget;if(image.naturalHeight)setAspectRatio(image.naturalWidth/image.naturalHeight);onImageLoad?.(image);}} style={{cursor:clickToZoom?(scale>1?'zoom-out':'zoom-in'):undefined,width:fitToWindow?`min(100vw, ${100*aspectRatio}dvh)`:undefined,transform:`translate(${pan.x}px,${pan.y}px) scale(${scale})`}}/>}
 </div>
 {localImageMenu&&menu&&image?.src===menu.src&&<ImageActionMenu inline name={image.alt} x={menu.x} y={menu.y}
  onClose={closeMenu} onError={message=>setNotice({message})} actions={[
   {label:actionText.copy,run:()=>copyLocalImage(menu.src,'image')},
   {label:actionText.copyPath,run:()=>copyLocalImage(menu.src,'path')},
  ]}/>}
 {localImageMenu&&<div className="image-preview-notice" role="status">{notice?.message}</div>}
 </div>;
}
