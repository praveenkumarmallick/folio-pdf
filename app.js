import {installIcons} from './icons.js';
const $ = id => document.getElementById(id);
installIcons();
let worker, workerReady=false, serial=0, pending=new Map();
let index=0, state, rendering, filename, active=false, original, dirty=false;
let zoom=1, fit=true, tool='select', selection, placement, hits=[], gesture, currentUrl, version=0, observer, urls=[], busy=false, toastTimer;
let inkColor='#4f35c8', inkWidth=2;
const bounds=(a,b)=>[Math.min(a[0],b[0]),Math.min(a[1],b[1]),Math.max(a[0],b[0]),Math.max(a[1],b[1])];
function call(method,...args) {
  if (!worker) {
    worker = new Worker(new URL('./worker.js',import.meta.url),{type:'module'});
    workerReady=false;
    worker.onmessage=({data:{id,value,error,ready}})=>{
      if(ready) {
        workerReady=true;
        for(const request of pending.values()) worker.postMessage(request.message);
        return;
      }
      const entry=pending.get(id); pending.delete(id);
      if(entry) error ? entry.reject(Error(error)) : entry.resolve(value);
    };
    worker.onerror=()=>{
      for (const request of pending.values()) request.reject(Error('The PDF engine could not start. Reload the page and try again.'));
      pending.clear(); worker.terminate(); worker=null;
    };
  }
  return new Promise((resolve,reject)=>{
    const id=++serial;
    const message={id,method,args};
    pending.set(id,{resolve,reject,message});
    if(workerReady) worker.postMessage(message);
  });
}
function say(message) {
  $('operation').textContent=message;
  const toast=$('toast');
  toast.hidden=false; toast.textContent=message;
  clearTimeout(toastTimer);
  toastTimer=setTimeout(()=>{toast.hidden=true;},4300);
}
async function run(message, task) {
  if(busy) return;
  busy=true;
  $('operation').textContent=message;
  try {
    await task();
    if($('operation').textContent===message) $('operation').textContent='';
  } catch(e) { say(e.message || 'Unable to complete the operation.'); }
  finally { busy=false; }
}
function element(tag,text,className) {
  const el=document.createElement(tag);
  if(text) el.textContent=text;
  if(className) el.className=className;
  return el;
}
function button(label,action,style='outline') {
  const item=element('button',label,'button '+style);
  item.type='button';
  item.onclick=action;
  return item;
}
function fileInput(accept,action) {
  const file=element('input');
  file.type='file'; file.accept=accept; file.hidden=true;
  document.body.append(file);
  file.onchange=()=>{ if(file.files[0]) action(file.files[0]); file.remove(); };
  file.oncancel=()=>file.remove();
  file.click();
}
const imageTypes='image/png,image/jpeg,image/webp,image/svg+xml';
async function imageData(file) {
  if(file.size>20*1024*1024) throw Error('Choose an image smaller than 20 MB.');
  if (file.type==='image/png'||file.type==='image/jpeg') return new Uint8Array(await file.arrayBuffer());
  const url=URL.createObjectURL(file);
  try {
    const img=new Image();
    img.src=url;
    await img.decode();
    if(img.naturalWidth*img.naturalHeight>20e6) throw Error('Choose an image below 20 megapixels.');
    const canvas=element('canvas');
    canvas.width=img.naturalWidth;
    canvas.height=img.naturalHeight;
    canvas.getContext('2d').drawImage(img,0,0);
    return new Uint8Array(await (await new Promise(resolve=>canvas.toBlob(resolve,'image/png'))).arrayBuffer());
  } finally {URL.revokeObjectURL(url);}
}
function modal(title,body,opts={}) {
  const dlg=$('modal'), form=$('modal-form'), ok=$('modal-ok');
  $('modal-title').textContent=title;
  $('modal-body').replaceChildren(...(Array.isArray(body)?body:[body]));
  ok.hidden=!opts.submit;
  ok.textContent=opts.label||'Apply';
  $('modal-cancel').textContent=opts.submit?'Cancel':'Close';
  form.onsubmit=event=>{
    event.preventDefault();
    if(!opts.submit) return;
    if(opts.submit()!==false) dlg.close();
  };
  if(!dlg.open) dlg.showModal();
}
function label(text,control) {
  const el=element('label',text);
  el.append(control);
  return el;
}
function input(type,value) {
  const control=element('input');
  control.type=type;
  if(value!==undefined) control.value=value;
  return control;
}
function verifyDiscard() {return !dirty || confirm('Discard unsaved edits?');}
async function openFile(file,password) {
  if(!file || busy || (password===undefined && !verifyDiscard())) return;
  if(file.size>60*1024*1024) { say('Choose a PDF up to 60 MB.'); return; }
  await run('Opening PDF…',async()=>{
    const bytes=new Uint8Array(await file.arrayBuffer());
    if(!new TextDecoder().decode(bytes.slice(0,1024)).includes('%PDF-')) throw Error('Choose a valid PDF file.');
    try { state=await call('open',bytes,password); }
    catch(error) {
      if(!error.message.includes('requires a valid password')) throw error;
      const pass=input('password');
      const body=element('div',null,'fields');
      body.append(element('p',password===undefined?'Enter the password to open this PDF.':'The password was rejected. Try again.'),label('PDF password',pass));
      modal('Unlock PDF',body,{label:'Open PDF',submit:()=>openFile(file,pass.value)});
      return;
    }
    await enter(file.name,bytes);
  });
}
async function enter(name,bytes) {
  filename=name;
  original=bytes;
  dirty=false;
  index=0; zoom=1; fit=true; hits=[]; selection=null;
  $('filename').textContent=name;
  $('landing').hidden=true;
  $('landing-nav').hidden=true;
  $('workspace').hidden=false;
  $('editor-nav').hidden=false;
  active=true;
  renderPages();
  await showPage(0);
  $('stage').focus();
}
async function fresh(sample=false) {
  if(!verifyDiscard()) return;
  await run('Creating PDF…',async()=>{
    state=await call('open');
    if(sample) {
      for(const [value,x,y,size,font,color] of [
        ['FOLIO PDF  /  SAMPLE DOCUMENT',58,65,12,'Helvetica-Bold','#4930c5'],
        ['Field notes',58,151,52,'Times-Bold','#24203a'],
        ['A working PDF for exploring the editor.',58,201,20,'Helvetica','#28243c'],
        ['Click any word to see its detected formatting.',58,251,15,'Helvetica','#565d74'],
        ['Try changing the word notes to plan.',58,278,15,'Helvetica','#565d74'],
        ['Add a signature or a sketch below, then export a copy.',58,305,15,'Helvetica','#565d74'],
      ]) await call('apply',0,{type:'text',value,x,y,size,font,color});
      const bytes=await call('export');
      state=await call('open',bytes);
      await enter('Folio sample.pdf',bytes);
    } else await enter('Untitled.pdf',await call('export'));
  });
}
function leave() {
  if(!active || busy || !verifyDiscard()) return;
  active=false; dirty=false; version++;
  $('landing').hidden=false;
  $('landing-nav').hidden=false;
  $('editor-nav').hidden=true;
  $('workspace').hidden=true;
  releaseThumbs();
  worker?.terminate();
  worker=null; pending.clear(); rendering=null; original=null;
  if(currentUrl) URL.revokeObjectURL(currentUrl);
  currentUrl=null;
  window.scrollTo(0,0);
}
function releaseThumbs() {
  observer?.disconnect();
  urls.forEach(url=>URL.revokeObjectURL(url));
  urls=[];
}
function renderPages() {
  releaseThumbs();
  const epoch=++version, list=$('page-list');
  const fragment=document.createDocumentFragment();
  observer=new IntersectionObserver(entries=>{
    for(const entry of entries) {
      if(!entry.isIntersecting) continue;
      const node=entry.target;
      observer.unobserve(node);
      call('render',Number(node.dataset.index),.15,false).then(result=>{
        if(epoch!==version || !active) return;
        const url=URL.createObjectURL(new Blob([result.png],{type:'image/png'}));
        urls.push(url);
        const img=element('img');
        img.alt=''; img.src=url;
        node.firstElementChild.replaceChildren(img);
      }).catch(()=>{});
    }
  },{root:$('pages')});
  for(let n=0;n<state.count;n++) {
    const card=element('button',null,'page-card');
    card.type='button'; card.dataset.index=n;
    card.draggable=true;
    card.append(element('span',String(n+1),'thumb'),element('span','Page '+(n+1)));
    card.onclick=()=>run('Loading page…',()=>showPage(n));
    card.ondragstart=e=>e.dataTransfer.setData('text/folio-page',String(n));
    card.ondragover=e=>{ if(e.dataTransfer.types.includes('text/folio-page')) e.preventDefault(); };
    card.ondrop=e=>{
      e.preventDefault();
      const value=e.dataTransfer.getData('text/folio-page');
      if(value==='' || Number(value)===n) return;
      change({type:'move',to:n},n,Number(value));
    };
    fragment.append(card); observer.observe(card);
  }
  list.replaceChildren(fragment);
}
function setZoomSize() {
  if(!rendering || !active) return;
  const [x,y,x1,y1]=rendering.box, w=x1-x, h=y1-y;
  if(fit) {
    const inset=parseFloat(getComputedStyle($('stage')).paddingLeft)*2;
    zoom=Math.max(.08,Math.min(1.55,($('stage').clientWidth-inset-3)/w));
  }
  const sheet=$('sheet');
  sheet.style.width=w*zoom+'px'; sheet.style.height=h*zoom+'px';
  $('gesture').width=Math.max(1,Math.round(w*zoom));
  $('gesture').height=Math.max(1,Math.round(h*zoom));
  $('zoom').textContent=Math.round(zoom*100)+'%';
}
function clearSelection() {selection=null; if(rendering){ drawHits(); inspector(); }}
async function showPage(n,{preserveScroll=false}={}) {
  index=Math.max(0,Math.min(state.count-1,n));
  selection=null;
  const page=await call('render',index,Math.max(1.65,Math.min(3,zoom*1.5)));
  rendering=page;
  if(currentUrl) URL.revokeObjectURL(currentUrl);
  currentUrl=URL.createObjectURL(new Blob([page.png],{type:'image/png'}));
  $('paper').src=currentUrl;
  $('page-status').textContent=(index+1)+' / '+state.count;
  const [x,y,x1,y1]=page.box;
  $('dimensions').textContent=Math.round(x1-x)+' × '+Math.round(y1-y)+' pt';
  $('prev').disabled=index<=0; $('next').disabled=index>=state.count-1;
  $('undo').disabled=!state.undo; $('redo').disabled=!state.redo;
  for(const item of $('page-list').children) item.classList.toggle('current',Number(item.dataset.index)===index);
  if(!preserveScroll) $('stage').scrollTo(0,0);
  setZoomSize(); switchTool('select',false); drawHits(); inspector();
}
function setBox(el,box) {
  const [x,y,x1,y1]=rendering.box;
  const [a,b,c,d]=box;
  el.style.left=(a-x)/(x1-x)*100+'%'; el.style.top=(b-y)/(y1-y)*100+'%';
  el.style.width=(c-a)/(x1-x)*100+'%'; el.style.height=(d-b)/(y1-y)*100+'%';
}
let proportional=true;
function imageControls(root,target) {
  const [x,y,r,b]=target.box, ratio=(r-x)/(b-y);
  const fields=element('div',null,'fields');
  const width=input('number'), height=input('number'), lock=input('checkbox');
  lock.checked=proportional;
  lock.onchange=()=>{proportional=lock.checked;};
  for(const field of [width,height]) { field.min=.01; field.step='any'; }
  const round=n=>Number(n.toFixed(2));
  width.value=round(r-x); height.value=round(b-y);
  width.oninput=()=>{if(lock.checked) height.value=round(+width.value/ratio);};
  height.oninput=()=>{if(lock.checked) width.value=round(+height.value*ratio);};
  const apply=()=>{
    const w=+width.value,h=+height.value;
    if(!(w>0 && h>0)) return say('Enter a positive width and height.');
    transform(target,x,y,w,h);
  };
  const scale=k=>transform(target,x,y,(r-x)*k,(b-y)*k);
  const row=element('div',null,'actions');
  row.append(button('− 10%',()=>scale(.9)),button('+ 10%',()=>scale(1.1)));
  fields.append(label('Width (pt)',width),label('Height (pt)',height),label('Lock proportions',lock),row,button('Apply size',apply,'primary'));
  root.append(element('p','Drag to move. Drag a corner to resize. Sizes are in PDF points.'),fields);
}
function fitImage(x,y,w,h) {
  const [l,t,r,b]=rendering.box;
  const k=Math.min(1,(r-l)/w,(b-t)/h);
  w*=k; h*=k;
  x=Math.max(l,Math.min(r-w,x)); y=Math.max(t,Math.min(b-h,y));
  return [x,y,x+w,y+h];
}
function transform(target,x,y,w,h) {
  change({type:'transformImage',target,box:fitImage(x,y,w,h)});
}
function enableDrag(hit,target) {
  Object.assign(hit.style,{touchAction:'none',cursor:'move'});
  if(selection?.target===target) {
    Object.assign(hit.style,{zIndex:3,overflow:'visible'});
    for(const sx of [-1,1]) for(const sy of [-1,1]) {
      const grip=element('span');
      grip.dataset.corner=[sx,sy].join(',');
      grip.style.cssText='position:absolute;width:13px;height:13px;border-radius:50%;background:#5636ce;border:2px solid white;touch-action:none;'+
        (sx<0?'left':'right')+':-7px;'+(sy<0?'top':'bottom')+':-7px;cursor:'+(sx===sy?'nwse':'nesw')+'-resize';
      hit.append(grip);
    }
  }
  hit.onpointerdown=e=>{
    if(busy || e.button!==0 || !e.isPrimary) return;
    const [x,y,r,b]=target.box, w=r-x,h=b-y;
    const [l,t,right,bottom]=rendering.box;
    const rect=$('objects').getBoundingClientRect();
    const corner=e.target.dataset.corner;
    let box;
    hit.setPointerCapture(e.pointerId);
    hit.onpointermove=p=>{
      const dx=(p.clientX-e.clientX)*(right-l)/rect.width;
      const dy=(p.clientY-e.clientY)*(bottom-t)/rect.height;
      if(!box && Math.hypot(dx,dy)*zoom<2) return;
      if(!corner) box=fitImage(x+dx,y+dy,w,h);
      else {
        const [sx,sy]=corner.split(',').map(Number);
        const maxW=sx>0?right-x:r-l, maxH=sy>0?bottom-y:b-t;
        let nw=Math.min(maxW,Math.max(2,w+sx*dx)),nh=Math.min(maxH,Math.max(2,h+sy*dy));
        if(proportional) {
          const k=Math.min(maxW/w,maxH/h,(nw*w+nh*h)/(w*w+h*h));
          nw=w*k; nh=h*k;
        }
        box=[sx>0?x:r-nw,sy>0?y:b-nh,sx>0?x+nw:r,sy>0?y+nh:b];
      }
      hit.style.outline='2px solid #5636ce';
      setBox(hit,box);
    };
    hit.onpointerup=hit.onpointercancel=hit.onlostpointercapture=p=>{
      hit.onpointermove=hit.onpointerup=hit.onpointercancel=hit.onlostpointercapture=null;
      hit.style.outline='';
      setBox(hit,target.box);
      if(box && p.type==='pointerup') change({type:'transformImage',target,box});
    };
  };
}
function drawHits() {
  const nodes=document.createDocumentFragment();
  const add=(target,kind)=>{
    const hit=element('button',null,'hit');
    hit.type='button'; hit.setAttribute('aria-label',kind==='word'?'Edit '+target.value:'Inspect image');
    if(selection?.target===target) hit.classList.add('selected');
    setBox(hit,target.box);
    if(kind==='image') enableDrag(hit,target);
    hit.onclick=()=>{
      if(busy) return;
      selection={kind,target};
      drawHits(); inspector();
      if(kind==='word') {const field=$('edit-value'); field.focus({preventScroll:true}); field.select();}
    };
    nodes.append(hit);
  };
  rendering.images.forEach(target=>add(target,'image'));
  rendering.words.forEach(target=>add(target,'word'));
  for(const box of hits.find(result=>result.index===index)?.boxes||[]) {
    const mark=element('span',null,'hit match');
    mark.style.pointerEvents='none'; setBox(mark,box); nodes.append(mark);
  }
  $('objects').replaceChildren(nodes);
}
async function change(edit,next=index,at=index) {
  return run('Applying edit…',async()=>{
    state=await call('apply',at,edit);
    dirty=true;
    hits=[];
    renderPages();
    await showPage(next,{preserveScroll:next===index});
    if(edit.type==='image'||edit.type==='transformImage') {
      const target=rendering.images.findLast(item=>item.box.every((v,i)=>Math.abs(v-edit.box[i])<.02));
      if(target) {selection={kind:'image',target};drawHits();inspector();}
    }
  });
}
const faces=['Helvetica','Helvetica-Bold','Helvetica-Oblique','Helvetica-BoldOblique','Times-Roman','Times-Bold','Times-Italic','Times-BoldItalic','Courier','Courier-Bold','Courier-Oblique','Courier-BoldOblique'];
function textFields({value='',base='Helvetica',size=18,color='#26203b'}={}) {
  const face=element('select');
  for(const name of faces) { const option=element('option',name); option.value=name; face.append(option); }
  face.value=base;
  const sizeInput=input('number',Number(size.toFixed(2)));
  sizeInput.min=.01; sizeInput.max=250; sizeInput.step='any'; sizeInput.required=true;
  const colorInput=input('color',color);
  const content=input('text',value); content.id='edit-value'; content.maxLength=400;
  const row=element('div',null,'two'); row.append(label('Size (pt)',sizeInput),label('Color',colorInput));
  return {controls:[label('Text',content),label('Output font',face),row],read:()=>{
    if(!sizeInput.reportValidity()) return null;
    return {value:content.value,font:face.value,size:Number(sizeInput.value),color:colorInput.value};
  }};
}
function inspector() {
  const root=$('properties');
  root.replaceChildren();
  if(selection?.kind==='word') {
    const {target}=selection, form=element('form',null,'fields'), fields=textFields(target);
    const facts=element('dl',null,'kv');
    facts.append(element('dt','Detected font'),element('dd',target.name),element('dt','Style'),element('dd',(target.bold?'Bold':'Regular')+(target.italic?' italic':'')),element('dt','Matching'),element('dd',target.name===target.base?'Standard font':'Substitute font'));
    const apply=element('button','Apply text edit','button primary');
    apply.type='submit';
    form.append(...fields.controls,apply);
    form.onsubmit=e=>{
      e.preventDefault();
      const values=fields.read();
      if(values) change({type:'replace',target,...values});
    };
    root.append(element('h3','Text properties'),facts,form);
  } else if(selection?.kind==='image') {
    const {target}=selection;
    root.append(element('h3','Image properties'),element('p',target.width+' × '+target.height+' pixels'),element('p','Replacement keeps the image bounds. Supported for individual, unrotated rectangular images.'));
    imageControls(root,target);
    const actions=element('div',null,'actions');
    actions.append(button('Replace',()=>fileInput(imageTypes,async file=>{try {await change({type:'replaceImage',target,bytes:await imageData(file)});} catch(e){say(e.message);}})),button('Delete',()=>change({type:'replaceImage',target})));
    root.append(actions);
  } else if(['ink','highlight','rectangle','ellipse'].includes(tool)) {
    const fields=element('div',null,'fields');
    const color=input('color',inkColor), width=input('number',inkWidth);
    width.min=1; width.max=30;
    color.onchange=()=>inkColor=color.value;
    width.onchange=()=>inkWidth=Math.max(1,Math.min(30,+width.value||2));
    fields.append(label('Stroke color',color),label('Stroke width (pt)',width));
    root.append(element('p','Draw directly on the page.'),fields);
  } else {
    root.append(element('h3','Document'),element('p',rendering.words.length?'Select a word or image on the page to inspect it.':'This page has no detected text. Use OCR to read text from a scan.'));
    const actions=element('div',null,'actions');
    actions.append(
      button('Blank page',()=>change({type:'blank'},index+1)),
      button('Rotate',()=>change({type:'rotate'})),
      button('Duplicate',()=>change({type:'duplicate'},index+1)),
      button('Delete page',()=>change({type:'delete'},Math.min(index,state.count-2))),
      button('Move earlier',()=>change({type:'move',to:index-1},index-1)),
      button('Move later',()=>change({type:'move',to:index+1},index+1)),
      button('Insert PDF',()=>fileInput('.pdf,application/pdf',async file=>{
        if(file.size>60*1024*1024){say('Choose a PDF up to 60 MB.');return;}
        await change({type:'merge',bytes:new Uint8Array(await file.arrayBuffer())},index+1);
      })),
      button('Extract page',()=>save(true)),
      button('Compare',compare)
    );
    actions.children[3].disabled=state.count===1;
    actions.children[4].disabled=index===0;
    actions.children[5].disabled=index===state.count-1;
    root.append(actions);
  }
}
function switchTool(next,refresh=true) {
  tool=next;
  if(next!=='signature' && next!=='insertImage') placement=null;
  selection=null;
  $('sheet').classList.toggle('placing',next!=='select');
  for(const b of document.querySelectorAll('[data-tool]')) {
    b.classList.toggle('active',b.dataset.tool===next);
    b.setAttribute('aria-pressed',String(b.dataset.tool===next));
  }
  if(refresh && rendering) {drawHits();inspector();}
}
function canvasPoint(e) {
  const rect=$('gesture').getBoundingClientRect();
  return [Math.max(0,Math.min(rect.width,e.clientX-rect.left)),Math.max(0,Math.min(rect.height,e.clientY-rect.top))];
}
function pagePoint(point) {return [rendering.box[0]+point[0]/zoom,rendering.box[1]+point[1]/zoom];}
function annotate(point) {
  const [x,y]=point;
  if(tool==='text') {
    const body=element('div',null,'fields'),fields=textFields();
    body.append(...fields.controls);
    modal('Add text',body,{submit:()=>{
      const values=fields.read();
      if(!values || !values.value.trim()) return false;
      change({type:'text',x,y:y+values.size,...values,box:[x,y,rendering.box[2],rendering.box[3]]});
    }});
  } else if(tool==='note') {
    const note=element('textarea'); note.rows=4; note.setAttribute('aria-label','Note');
    modal('Add a note',note,{submit:()=>{if(!note.value.trim()) return false; change({type:'note',x,y,value:note.value});}});
  } else if(placement) {
    const w=Math.min(placement.width,rendering.box[2]-x,(rendering.box[3]-y)*placement.ratio);
    if(w<8){say('Choose a position farther from the page edge.');return;}
    change({type:'image',bytes:placement.bytes,box:[x,y,x+w,y+w/placement.ratio]});
  }
}
function drawGesture(points) {
  const canvas=$('gesture'), ctx=canvas.getContext('2d');
  ctx.clearRect(0,0,canvas.width,canvas.height);
  const stroke=tool==='highlight'?Math.max(inkWidth,11):inkWidth;
  ctx.strokeStyle=tool==='highlight'?'#f1bd26':inkColor;
  ctx.globalAlpha=tool==='highlight'?.4:1;
  ctx.lineWidth=stroke*zoom;
  ctx.lineJoin='round'; ctx.lineCap='round';
  ctx.beginPath();
  const first=points[0], last=points.at(-1);
  const [a,b,c,d]=bounds(first,last);
  if(tool==='rectangle') ctx.rect(a,b,c-a,d-b);
  else if(tool==='ellipse') ctx.ellipse((a+c)/2,(b+d)/2,(c-a)/2,(d-b)/2,0,0,2*Math.PI);
  else {ctx.moveTo(...first);for(const point of points.slice(1)) ctx.lineTo(...point);}
  ctx.stroke();
}
const drawing=['ink','highlight','rectangle','ellipse'];
$('gesture').onpointerdown=e=>{
  if(busy || e.button!==0) return;
  const point=canvasPoint(e);
  if(!drawing.includes(tool)) {annotate(pagePoint(point));return;}
  gesture=[point]; e.currentTarget.setPointerCapture(e.pointerId);
};
$('gesture').onpointermove=e=>{if(gesture){gesture.push(canvasPoint(e));drawGesture(gesture);}};
$('gesture').onpointercancel=()=>{gesture=null;$('gesture').getContext('2d').clearRect(0,0,$('gesture').width,$('gesture').height);};
$('gesture').onpointerup=e=>{
  if(!gesture) return;
  gesture.push(canvasPoint(e));
  const points=gesture.map(pagePoint);
  gesture=null;
  const canvas=$('gesture');
  canvas.getContext('2d').clearRect(0,0,canvas.width,canvas.height);
  const box=bounds(points[0],points.at(-1));
  if(['rectangle','ellipse'].includes(tool)) {
    if(box[2]-box[0]>2 && box[3]-box[1]>2) change({type:tool,box,color:inkColor,width:inkWidth});
  } else if(points.length>2) {
    change({type:'ink',lines:[points],color:tool==='highlight'?'#f1bd26':inkColor,width:tool==='highlight'?Math.max(inkWidth,11):inkWidth,opacity:tool==='highlight'?.38:1});
  }
};
async function place(bytes,kind,width) {
  const bitmap=await createImageBitmap(new Blob([bytes]));
  const ratio=bitmap.width/bitmap.height;
  bitmap.close();
  switchTool(kind);
  placement={bytes,ratio,width};
  say('Click the page to place the '+(kind==='signature'?'signature.':'image.'));
}
function sign() {
  const body=element('div',null,'fields'), method=element('select');
  for(const name of ['Draw','Type','Upload']) method.append(element('option',name));
  const canvas=element('canvas');
  canvas.id='signature-pad'; canvas.width=420; canvas.height=125;
  canvas.setAttribute('aria-label','Draw your signature');
  const clear=button('Clear drawing',()=>{ctx.clearRect(0,0,420,125);drawn=false;});
  const typed=input('text'); typed.placeholder='Full name'; typed.maxLength=60;
  const upload=input('file'); upload.accept=imageTypes;
  const typeField=label('Signature text',typed), uploadField=label('Signature image',upload);
  const ctx=canvas.getContext('2d');
  let drawn=false, started=false;
  const position=e=>{const r=canvas.getBoundingClientRect();return [(e.clientX-r.left)*420/r.width,(e.clientY-r.top)*125/r.height];};
  canvas.onpointerdown=e=>{started=true;canvas.setPointerCapture(e.pointerId);ctx.beginPath();ctx.moveTo(...position(e));};
  canvas.onpointermove=e=>{if(started){ctx.lineWidth=2.4;ctx.lineCap='round';ctx.strokeStyle='#171d37';ctx.lineTo(...position(e));ctx.stroke();drawn=true;}};
  canvas.onpointerup=canvas.onpointercancel=()=>started=false;
  const sync=()=>{
    canvas.hidden=clear.hidden=method.value!=='Draw';
    typeField.hidden=method.value!=='Type';
    uploadField.hidden=method.value!=='Upload';
  };
  body.append(element('p','Add a visible electronic signature to the page.'),label('Method',method),canvas,clear,typeField,uploadField);
  method.onchange=sync; sync();
  modal('Add signature',body,{label:'Place signature',submit:()=>{
    if(method.value==='Draw' && !drawn) return false;
    if(method.value==='Type' && !typed.value.trim()) return false;
    if(method.value==='Upload' && !upload.files[0]) return false;
    run('Preparing signature…',async()=>{
      if(method.value==='Upload'){await place(await imageData(upload.files[0]),'signature',150);return;}
      if(method.value==='Type') {
        ctx.clearRect(0,0,420,125);ctx.font='italic 48px cursive';ctx.fillStyle='#171d37';ctx.fillText(typed.value,12,78,396);
      }
      const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
      await place(new Uint8Array(await blob.arrayBuffer()),'signature',190);
    });
  }});
}
function find() {
  const field=input('search');
  field.required=true; field.placeholder='Find text in the document';
  const body=element('div',null,'fields'), results=element('div',null,'result-list');
  body.append(label('Search text',field),results);
  modal('Find in PDF',body,{label:'Search',submit:()=>{
    const value=field.value.trim();
    if(!value) return false;
    run('Searching PDF…',async()=>{
      hits=await call('search',value);
      drawHits();
      results.replaceChildren(element('p',hits.length?hits.reduce((sum,item)=>sum+item.count,0)+' matches':'No matches found.'));
      for(const hit of hits) results.append(button('Page '+(hit.index+1)+' · '+hit.count,()=>{
        $('modal').close();
        run('Loading page…',()=>showPage(hit.index));
      }));
    });
    return false;
  }});
}
async function compare() {
  return run('Rendering original…',async()=>{
    const originalWorker=new Worker(new URL('./worker.js',import.meta.url),{type:'module'});
    const ask=(method,args)=>new Promise((resolve,reject)=>{
      originalWorker.onmessage=({data})=>data.error?reject(Error(data.error)):resolve(data.value);
      originalWorker.onerror=()=>reject(Error('Comparison renderer failed.'));
      originalWorker.postMessage({id:1,method,args});
    });
    try {
      await new Promise((resolve,reject)=>{
        originalWorker.onmessage=({data})=>{if(data.ready) resolve();};
        originalWorker.onerror=()=>reject(Error('Comparison renderer failed.'));
      });
      const originalState=await ask('open',[original]);
      if(index>=originalState.count) throw Error('There is no original page at this page number.');
      const before=await ask('render',[index,.6,false]);
      const current=await call('render',index,.6,false);
      const row=element('div',null,'two');
      for(const [title,bytes] of [['Original page position',before.png],['Current page position',current.png]]) {
        const col=element('div'), image=element('img');
        const url=URL.createObjectURL(new Blob([bytes],{type:'image/png'}));
        image.src=url; image.alt=title; image.style.width='100%';
        image.onload=()=>URL.revokeObjectURL(url);
        col.append(element('p',title),image);row.append(col);
      }
      modal('Compare pages',row);
    } finally {originalWorker.terminate();}
  });
}
async function save(extract=false) {
  return run('Exporting PDF…',async()=>{
    const bytes=await call('export',...(extract?[index]:[]));
    const url=URL.createObjectURL(new Blob([bytes],{type:'application/pdf'}));
    const anchor=element('a'); anchor.href=url;
    anchor.download=filename.replace(/\.pdf$/i,'')+(extract?'-page-'+(index+1):'-edited')+'.pdf';
    anchor.click();
    setTimeout(()=>URL.revokeObjectURL(url),15000);
    if(!extract) dirty=false;
    say('PDF export ready.');
  });
}
let ocrScript;
function loadOcr() {
  if (!ocrScript) ocrScript=new Promise((resolve,reject)=>{
    const script=element('script');
    script.src='./vendor/ocr/tesseract.min.js';
    script.onload=()=>resolve(globalThis.Tesseract);
    script.onerror=()=>{ocrScript=null;reject(Error('The OCR library could not load.'));};
    document.head.append(script);
  });
  return ocrScript;
}
function ocr() {
  const lang=element('select'), body=element('div',null,'fields');
  for(const [id,name] of [['eng','English'],['hin','Hindi'],['ori','Odia']]){
    const option=element('option',name);option.value=id;lang.append(option);
  }
  body.append(element('p','Recognize text on the current page. Review the result and correct uncertain words.'),label('Recognition language',lang));
  modal('Recognize scanned text',body,{label:'Run OCR',submit:()=>{
    run('Preparing OCR…',async()=>{
      const library=await loadOcr();
      const base=new URL('./vendor/ocr/',location.href);
      const page=await call('render',index,2.5,false);
      const blob=new Blob([page.png],{type:'image/png'});
      const bitmap=await createImageBitmap(blob);
      const scale=[(page.box[2]-page.box[0])/bitmap.width,(page.box[3]-page.box[1])/bitmap.height];
      bitmap.close();
      const job=await library.createWorker(lang.value,1,{
        workerPath:new URL('worker.min.js',base).href,
        corePath:new URL('tesseract-core-lstm.js',base).href,
        langPath:new URL('lang',base).href,
        workerBlobURL:false,
        logger:m=>{$('operation').textContent=m.status+' '+Math.round((m.progress||0)*100)+'%';},
      });
      let data;
      try {({data}=await job.recognize(blob,{}, {text:true,blocks:true}));}
      finally {await job.terminate();}
      const result=element('div',null,'fields'), output=element('textarea');
      output.rows=7;output.value=data.text?.trim()||'';
      const words=(data.blocks||[]).flatMap(b=>b.paragraphs).flatMap(p=>p.lines).flatMap(l=>l.words);
      const uncertain=words.filter(w=>w.confidence<75);
      result.append(element('p','Overall confidence '+Math.round(data.confidence||0)+'%.'),
        element('p',uncertain.length?'Review these low-confidence words: '+uncertain.slice(0,15).map(w=>w.text).join(', '):'Word confidence is at least 75% for the recognized words.'),
        label('Recognized text',output),
        button('Copy text',async()=>{try {await navigator.clipboard.writeText(output.value);say('Recognized text copied.');}catch{output.select();say('Press Ctrl or Cmd + C to copy.');}})
      );
      if(lang.value==='eng'&&!rendering.words.length&&words.length) {
        result.append(element('p','The searchable text layer uses the recognized word positions. Corrections in this box are included when copied.'),
          button('Add searchable text to this page',()=>{
            $('modal').close();
            change({type:'ocr',words:words.map(({text,bbox:b})=>({value:text,box:[page.box[0]+b.x0*scale[0],page.box[1]+b.y0*scale[1],page.box[0]+b.x1*scale[0],page.box[1]+b.y1*scale[1]]}))});
          },'primary'));
      }
      $('operation').textContent='';
      modal('OCR result',result);
    });
  }});
}
function info(kind) {
  const copy={
    privacy:['Privacy','Folio processes the PDF and any images you select in your browser. Your documents and signatures stay in the active browser session. Download your edited copy before closing or reloading the tab.'],
    terms:['Terms of use','Only open and edit documents you have permission to modify. Review exported files before relying on them. A drawn, typed, or uploaded signature is a visual mark. Editing a certified PDF may affect its existing signatures.'],
    help:['Support & documentation','Select an existing word to inspect or replace it. Text editing supports horizontal left-to-right words and a Latin-1 replacement character set. The output font menu shows available standard PDF fonts. Use OCR to extract English, Hindi or Odia from scans. English OCR can add searchable text on scan-only pages.','Page commands live in the Inspector. Press Ctrl or Cmd + O to open a file, + S to export, + F to search, and + Z to undo. Use Shift + Ctrl or Cmd + Z to redo.']
  };
  const [title,...paragraphs]=copy[kind];
  modal(title,paragraphs.map(p=>element('p',p)));
}
function go(delta) {
  if(index+delta>=0 && index+delta<state.count) run('Loading page…',()=>showPage(index+delta));
}
function doUndo(redo=false) {
  if(!state?.[redo?'redo':'undo']) return;
  run(redo?'Redoing edit…':'Undoing edit…',async()=>{
    state=await call('undo',redo);
    dirty=true; hits=[];
    renderPages(); await showPage(index,{preserveScroll:true});
  });
}
document.querySelectorAll('.open').forEach(b=>b.onclick=()=>$('file').click());
document.querySelectorAll('.info').forEach(b=>b.onclick=()=>info(b.dataset.info));
document.querySelectorAll('[data-tool]').forEach(b=>b.onclick=()=>{
  const next=b.dataset.tool;
  if (next==='image') fileInput(imageTypes,file=>run('Preparing image…',async()=>place(await imageData(file),'insertImage',180)));
  else {
    switchTool(next);
    if(next==='text'||next==='note') say('Click the page to place '+(next==='text'?'text.':'a note.'));
  }
});
$('file').onchange=()=>{const f=$('file').files[0];$('file').value='';openFile(f);};
$('new').onclick=()=>fresh();
$('sample').onclick=()=>fresh(true);
$('home').onclick=leave;
$('undo').onclick=()=>doUndo();
$('redo').onclick=()=>doUndo(true);
$('export').onclick=()=>save();
$('sign').onclick=sign;
$('find').onclick=find;
$('ocr').onclick=ocr;
$('add-page').onclick=()=>change({type:'blank'},index+1);
$('close-panel').onclick=()=>switchTool('select');
$('prev').onclick=()=>go(-1);
$('next').onclick=()=>go(1);
$('fit').onclick=()=>{fit=true;setZoomSize();};
$('zoom-out').onclick=()=>{fit=false;zoom=Math.max(.08,zoom/1.2);setZoomSize();};
$('zoom-in').onclick=()=>{fit=false;zoom=Math.min(4,zoom*1.2);setZoomSize();};
$('modal-close').onclick=$('modal-cancel').onclick=()=>$('modal').close();
$('theme').onclick=()=>{
  const next=document.documentElement.dataset.theme==='dark'?'light':'dark';
  document.documentElement.dataset.theme=next;
  try{localStorage.setItem('folio-theme',next);}catch{}
};
try {document.documentElement.dataset.theme=localStorage.getItem('folio-theme')||'light';}catch{}
const drop=$('drop');
drop.ondragover=e=>{e.preventDefault();drop.classList.add('drag');};
drop.ondragleave=()=>drop.classList.remove('drag');
drop.ondrop=e=>{e.preventDefault();drop.classList.remove('drag');openFile(e.dataTransfer.files[0]);};
window.addEventListener('resize',()=>{if(fit) setZoomSize();});
window.addEventListener('beforeunload',e=>{if(dirty){e.preventDefault();e.returnValue='';}});
window.addEventListener('keydown',e=>{
  if($('modal').open) return;
  const key=e.key.toLowerCase(), mod=e.ctrlKey||e.metaKey;
  const typing=e.target.matches('input,textarea,select');
  if(mod&&key==='o') {e.preventDefault();$('file').click();}
  if(!active) return;
  if(mod&&key==='s'){e.preventDefault();save();}
  if(mod&&key==='f'){e.preventDefault();find();}
  if(mod&&key==='z'&&!typing){e.preventDefault();doUndo(e.shiftKey);}
  if(key==='escape'){switchTool('select');hits=[];drawHits();}
  if(key==='delete'&&!typing&&selection?.kind==='image') change({type:'replaceImage',target:selection.target});
});

