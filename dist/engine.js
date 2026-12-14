import * as pdf from './vendor/mupdf.js';

const union = (a, b) => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])];
const overlaps = (a,b) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];
const quadBox = q => [Math.min(q[0],q[2],q[4],q[6]), Math.min(q[1],q[3],q[5],q[7]), Math.max(q[0],q[2],q[4],q[6]), Math.max(q[1],q[3],q[5],q[7])];
const number = n => Number(n.toFixed(5));
const vector = values => values.map(number).join(' ');
const rgb = value => [1,3,5].map(offset => parseInt(value.slice(offset,offset+2),16)/255);
const hex = color => '#' + color.slice(0,3).map(x => Math.round(Math.max(0,Math.min(1,x))*255).toString(16).padStart(2,'0')).join('');
const snapshot = doc => {
  const buffer = doc.saveToBuffer('garbage=2,compress');
  try { return buffer.asUint8Array().slice(); } finally { buffer.destroy(); }
};
function resource(doc, page, category, object) {
  const pg = page.getObject();
  const inherited = pg.getInheritable('Resources');
  const resources = doc.newDictionary();
  inherited.forEach((value,key) => resources.put(key,value));
  const group = doc.newDictionary();
  inherited.get(category).forEach((value,key) => group.put(key,value));
  let index = 1;
  while (!group.get('Folio'+index).isNull()) index++;
  const key = 'Folio'+index;
  group.put(key,object);
  resources.put(category,group);
  pg.put('Resources',resources);
  return key;
}
function append(doc,page,operators) {
  const pg = page.getObject();
  const original = pg.get('Contents');
  const contents = doc.newArray();
  // Isolate the existing graphics state before using page coordinates.
  contents.push(doc.addStream('q\n',{}));
  if (original.isArray()) original.forEach(stream => contents.push(stream));
  else if (!original.isNull()) contents.push(original);
  contents.push(doc.addStream('\nQ\nq\n'+vector(pdf.Matrix.invert(page.getTransform()))+' cm\n'+operators+'\nQ\n',{}));
  pg.put('Contents',contents);
}
function writeText(doc,page,edit) {
  const operators = textOperators(doc,page,edit);
  if (operators) append(doc,page,operators);
}
function textOperators(doc,page,edit) {
  let {value,size,font,color,x,y,dir=[1,0],box} = edit;
  if (!value) return;
  if (!/^[\x20-\x7e\xa0-\xff]+$/.test(value)) throw Error('This text tool supports Latin-1 characters on a single line.');
  const face = new pdf.Font(font);
  const width = [...value].reduce((w,c) => w+face.advanceGlyph(face.encodeCharacter(c)),0)*size;
  let stretch=1,tracking=0;
  if (box) {
    const available=Math.max(.01,box[2]-x);
    // Tighten tracking first, then condense by up to 8% before reducing size.
    const gaps=value.length-1;
    if(gaps && width>available) tracking=-Math.min(.018,(width-available)/(size*gaps));
    const adjusted=width+tracking*size*gaps;
    stretch=Math.max(.92,Math.min(1,available/(adjusted||1)));
    size=Math.min(size,edit.type==="replace"?Math.max(edit.target.size,(box[3]-box[1])*.72):box[3]-box[1],available*size/((adjusted||1)*stretch));
    if(edit.type==='text') y=box[1]+size;
  }
  const key = edit.resource || resource(doc,page,'Font',doc.addSimpleFont(face,'Latin'));
  const [dx,dy] = dir;
  const bytes = Array.from(value,c => c.charCodeAt(0).toString(16).padStart(2,'0')).join('');
  return vector(rgb(color))+' rg BT /'+key+' '+number(size)+' Tf '+number(tracking*size)+' Tc '+(edit.invisible?'3 Tr ':'')+vector([dx*stretch,dy*stretch,dy,-dx,x,y])+' Tm <'+bytes+'> Tj ET';
}
function imageMatrix([x,y,x1,y1]) {
  return vector([x1-x,0,0,y-y1,x,y1]);
}
// Update only Folio's own isolated drawing stream, preserving alpha and layer order.
function movePlaced(doc,page,box,next) {
  const pg=page.getObject(), streams=pg.get('Contents');
  if(!streams.isArray()) return false;
  const copy=doc.newArray();
  let changed=false;
  streams.forEach(stream=>{
    if(!changed && stream.isStream() && stream.get('Length').asNumber()<512) {
      const raw=stream.readStream().asString();
      const match=raw.match(/^\nQ\nq\n[-.0-9 ]+ cm\n([-.0-9 ]+) cm \/Folio\d+ Do\nQ\n$/);
      if(match && match[1].split(' ').every((v,i)=>Math.abs(+v-Number(imageMatrix(box).split(' ')[i]))<.002)) {
        stream=doc.addStream(raw.replace('\n'+match[1]+' cm','\n'+imageMatrix(next)+' cm'),{});
        changed=true;
      }
    }
    copy.push(stream);
  });
  if(changed) pg.put('Contents',copy);
  return changed;
}
function image(doc,page,edit) {
  const source = edit.source || new pdf.Image(edit.bytes);
  const key = resource(doc,page,'XObject',doc.addImage(source));
  append(doc,page,imageMatrix(edit.box)+' cm /'+key+' Do');
}
export class Engine {
  doc;
  history = [];
  future = [];

  open(bytes,password) {
    const doc = bytes ? new pdf.PDFDocument(bytes) : new pdf.PDFDocument();
    if (doc.needsPassword()) {
      if (!doc.authenticatePassword(password ?? '')) {
        doc.destroy();
        throw Error('This PDF requires a valid password.');
      }
      if (!doc.hasPermission('edit')) {
        doc.destroy();
        throw Error('This password does not grant editing permission.');
      }
    }
    if (!bytes) doc.insertPage(-1,doc.addPage([0,0,595,842],0,{},''));
    if (!doc.countPages()) throw Error('The document contains no pages.');
    this.doc?.destroy();
    this.doc = doc;
    this.history = [];
    this.future = [];
    return this.state();
  }
  state() {
    return {count:this.doc.countPages(), undo:!!this.history.length, redo:!!this.future.length};
  }
  restore(bytes) {
    const old = this.doc;
    this.doc = new pdf.PDFDocument(bytes);
    old.destroy();
  }
  undo(redo=false) {
    const from = redo ? this.future : this.history;
    const to = redo ? this.history : this.future;
    if (from.length) {
      to.push(snapshot(this.doc));
      this.restore(from.pop());
    }
    return this.state();
  }
  objects(page) {
    const words = [], images = [];
    const structured = page.toStructuredText('preserve-images');
    let word, line, direction;
    const flush = () => { if (word) { word.line = line; words.push(word); word = null; } };
    structured.walk({
      onImageBlock(box,_matrix,img) { images.push({box,width:img.getWidth(),height:img.getHeight(),matrix:_matrix}); },
      beginLine(box,_mode,dir) { line=box; direction=dir; },
      onChar(char, origin, font, size, quad, color) {
        if (/\s/u.test(char)) { flush(); return; }
        const name = font.getName();
        if (word && word.name !== name) flush();
        const box = quadBox(quad);
        if (word) {
          word.value += char;
          word.box = union(word.box,box);
        } else {
          const family = font.isMono() ? 'Courier' : font.isSerif() ? 'Times' : 'Helvetica';
          const bold = font.isBold(), italic = font.isItalic();
          const style = family==='Times' ? (italic?'Italic':'') : (italic?'Oblique':'');
          const suffix = (bold?'Bold':'')+style;
          const base = family+(suffix?'-'+suffix:family==='Times'?'-Roman':'');
          word = {value:char,box,name,size,color:hex(color),origin,dir:direction,bold,italic,base};
        }
      },
      endLine:flush
    });
    structured.destroy();
    return {words,images};
  }
  render(index,scale=1,inspect=true) {
    const page = this.doc.loadPage(index);
    try {
      const box = page.getBounds();
      const limited = Math.min(scale,Math.sqrt(8e6/Math.max(1,(box[2]-box[0])*(box[3]-box[1]))));
      const pix = page.toPixmap(pdf.Matrix.scale(limited,limited),pdf.ColorSpace.DeviceRGB,false,true);
      try { return {box,png:pix.asPNG().slice(),...(inspect ? this.objects(page) : {})}; }
      finally { pix.destroy(); }
    } finally { page.destroy(); }
  }
  apply(index,edit) {
    const doc = this.doc;
    const prior = snapshot(doc);
    const page = doc.loadPage(index);
    try {
      switch (edit.type) {
        case 'replace': {
          const {target} = edit;
          if (Math.abs(target.dir[1]) > .001 || target.dir[0] < .99) throw Error('This text tool supports horizontal left-to-right text.');
          // The redaction rectangle removes intersecting glyphs, without marking the page.
          const [x0,y0,x1,y1] = target.box;
          const objects=this.objects(page);
          const gap=Math.max(1,target.size*.16);
          let right=Math.min(page.getBounds()[2]-gap,x1+target.size*6);
          for(const {box:b} of [...objects.words,...objects.images]) {
            if(b[0]>=x1-.01 && b[1]<y1 && b[3]>y0) right=Math.min(right,b[0]-gap);
          }
          const pad = Math.min(.35,(x1-x0)/10);
          const mid = (y0+y1)/2;
          const redact = page.createAnnotation('Redact');
          redact.setRect([x0+pad,mid-.18, x1-pad,mid+.18]);
          redact.applyRedaction(0,0,0,0);
          writeText(doc,page,{...edit,x:target.origin[0],y:target.origin[1],dir:target.dir,box:[x0,y0,Math.max(x1,right),y1]});
          break;
        }
        case 'ocr': {
          if (this.objects(page).words.length) throw Error('Searchable OCR is available on pages without existing text.');
          const face = new pdf.Font('Helvetica');
          const key = resource(doc,page,'Font',doc.addSimpleFont(face,'Latin'));
          const commands = [];
          for (const word of edit.words) {
            const value = word.value.replace(/[^\x20-\x7e\xa0-\xff]/g,'');
            if (!value) continue;
            const [x,y,x1,y1] = word.box;
            const em = [...value].reduce((n,c)=>n+face.advanceGlyph(face.encodeCharacter(c)),0);
            if (!em) continue;
            const size = Math.min((x1-x)/em,(y1-y)*.84);
            commands.push(textOperators(doc,page,{value,size,font:'Helvetica',color:'#000000',x,y:y1-(y1-y)*.08,invisible:true,resource:key}));
          }
          if (!commands.length) throw Error('OCR returned no supported text.');
          append(doc,page,commands.join('\n'));
          break;
        }
        case 'text': writeText(doc,page,edit); break;
        case 'image': image(doc,page,edit); break;
        case 'transformImage':
        case 'replaceImage': {
          const {box,matrix} = edit.target;
          if (matrix[0]<=0 || matrix[3]<=0 || Math.abs(matrix[1])+Math.abs(matrix[2])>.01) throw Error('Image replacement supports unrotated rectangular images.');
          const moving=edit.type==='transformImage';
          if(moving && movePlaced(doc,page,box,edit.box)) break;
          if (this.objects(page).images.filter(item=>overlaps(item.box,box)).length !== 1) throw Error('Overlapping images must be edited separately in the source document.');
          let source;
          if(moving) {
            page.toStructuredText('preserve-images').walk({
              onImageBlock(b,m,img) { if(overlaps(b,box)) source=img; }
            });
            if(!source) throw Error('Select the image again.');
          }
          const redact = page.createAnnotation('Redact');
          redact.setRect(box);
          redact.applyRedaction(0,1,0,1);
          if(moving) image(doc,page,{source,box:edit.box});
          else if (edit.bytes) image(doc,page,{...edit,box});
          break;
        }
        case 'ink': {
          const annotation = page.createAnnotation('Ink');
          annotation.setInkList(edit.lines);
          annotation.setColor(rgb(edit.color));
          annotation.setBorderWidth(edit.width);
          annotation.setOpacity(edit.opacity ?? 1);
          annotation.update();
          break;
        }
        case 'rectangle':
        case 'ellipse': {
          const annotation = page.createAnnotation(edit.type==='rectangle'?'Square':'Circle');
          annotation.setRect(edit.box);
          annotation.setColor(rgb(edit.color));
          annotation.setBorderWidth(edit.width);
          annotation.update();
          break;
        }
        case 'note': {
          const annotation = page.createAnnotation('Text');
          annotation.setRect([edit.x,edit.y,edit.x+20,edit.y+20]);
          annotation.setContents(edit.value);
          annotation.update();
          break;
        }
        case 'rotate': {
          const obj = page.getObject();
          obj.put('Rotate',(obj.getInheritable('Rotate').asNumber()+90)%360);
          break;
        }
        case 'blank': doc.insertPage(index+1,doc.addPage([0,0,595,842],0,{},'')); break;
        case 'duplicate': { const original = new pdf.PDFDocument(prior); try { doc.graftPage(index+1,original,index); } finally { original.destroy(); } break; }
        case 'move': {
          const reference = doc.findPage(index);
          doc.deletePage(index);
          doc.insertPage(edit.to,reference);
          break;
        }
        case 'delete':
          if (doc.countPages()===1) throw Error('A PDF needs at least one page.');
          doc.deletePage(index);
          break;
        case 'merge': {
          const source = new pdf.PDFDocument(edit.bytes);
          try {
            if (source.needsPassword()) throw Error('Unlock the source PDF before merging.');
            const graft=doc.newGraftMap();
            try { for (let i=0;i<source.countPages();i++) graft.graftPage(index+1+i,source,i); }
            finally { graft.destroy(); }
          } finally { source.destroy(); }
          break;
        }
        default: throw Error('Unsupported operation.');
      }
      // Reopen the serialized PDF to rebuild page and resource caches after edits.
      this.restore(snapshot(doc));
      this.history.push(prior);
      if (this.history.length>24) this.history.shift();
      this.future=[];
      return this.state();
    } catch (error) {
      this.restore(prior);
      throw error;
    } finally { page.destroy(); }
  }
  export(index) {
    if (index === undefined) return snapshot(this.doc);
    const subset = new pdf.PDFDocument();
    try { subset.graftPage(0,this.doc,index); return snapshot(subset); }
    finally { subset.destroy(); }
  }
  search(value) {
    const result=[];
    for (let i=0;i<this.doc.countPages();i++) {
      const page = this.doc.loadPage(i);
      const st = page.toStructuredText();
      const quads=st.search(value);
      if (quads.length) result.push({index:i,count:quads.length,boxes:quads.flat().map(quadBox)});
      st.destroy();
      page.destroy();
    }
    return result;
  }
}

