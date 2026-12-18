const fs=require('fs'), vm=require('vm'), assert=require('assert/strict');
const html=fs.readFileSync('frontend/index.html','utf8');
const script=fs.readFileSync('frontend/script.js','utf8');
let document;
class Element {
  constructor(id){this.id=id;this.style={};this.listeners={};this.children=[];this.textContent='';this.className='';this.clientHeight=800;this.scrollTop=0;}
  addEventListener(type,fn){(this.listeners[type] ||= []).push(fn);}
  emit(type,props={}){const e={target:this,preventDefault(){},stopPropagation(){},...props};for(const fn of this.listeners[type]||[])fn(e);}
  focus(){document.activeElement=this;this.emit('focus');}
  blur(){if(document.activeElement===this)document.activeElement=null;}
  get firstChild(){return this.children[0]||null;}
  appendChild(el){this.children.push(el);}
  removeChild(el){this.children.splice(this.children.indexOf(el),1);}
}
const ids=Array.from(html.matchAll(/\bid="([^"]+)"/g),m=>m[1]);
const elements=Object.fromEntries(ids.map(id=>[id,new Element(id)]));
document=new Element('document');document.getElementById=id=>{assert.ok(elements[id],id);return elements[id];};document.createElement=tag=>new Element(tag);
let time=1000000, counter=0;
class FakeDate extends Date {constructor(n){super(n===undefined?time:n);} }
let nextTimer=1; const timers=new Map(); const intervals=[];
const cache={};
const requests=[];
const db={};
let offline=false;
let lastId=0;
class XHR{
  open(method,url){assert.equal(method,'POST');assert.equal(url,'http://127.0.0.1:17643/cgi-bin/api');}
  setRequestHeader(k,v){assert.equal(v,'text/plain');}
  send(body){
    const i=body.indexOf('\n');
    assert.equal(body.slice(0,i),'bridge-key');
    const req=JSON.parse(body.slice(i+1));
    assert.ok(!('token' in req));
    requests.push(req);
    this.reply=()=>{
      const doc=db[req.id];
      let result;
      if(offline)result={success:false,error:'Offline'};
      else if(req.action==='list')result={success:true,documents:Object.values(db).map(d=>({id:d.id,title:d.title,modifiedTime:d.modifiedTime}))};
      else if(req.action==='create'){
        const existing=Object.values(db).find(d=>d.clientId===req.clientId);
        const d=existing||{id:'id'+(++lastId),title:req.title,content:req.content,revisionId:'rev'+(++counter),modifiedTime:++time,clientId:req.clientId};
        db[d.id]=d;result={success:true,...d};
      } else if(req.action==='get'){
        result=doc?{success:true,...doc}:{success:false,error:'Missing'};
      } else if(req.action==='update'){
        if(!doc||doc.content!==req.baseContent||doc.revisionId!==req.revisionId)result={success:false,conflict:true,error:'Revision conflict'};
        else {doc.content=req.content;doc.revisionId='rev'+(++counter);doc.modifiedTime=++time;result={success:true,id:doc.id,revisionId:doc.revisionId,modifiedTime:doc.modifiedTime};}
      } else if(req.action==='rename'){
        if(!doc||(doc.title!==req.expectedTitle&&doc.title!==req.title))result={success:false,conflict:true,error:'Name conflict'};
        else {doc.title=req.title;doc.revisionId='rev'+(++counter);doc.modifiedTime=++time;result={success:true,id:doc.id,title:doc.title,modifiedTime:doc.modifiedTime};}
      } else if(req.action==='trash'){
        if(!doc||doc.modifiedTime!==req.expectedModifiedTime)result={success:false,conflict:true,error:'Changed'};
        else {delete db[req.id];result={success:true,id:req.id};}
      } else throw Error(req.action);
      this.responseText=JSON.stringify(result);this.status=200;this.readyState=4;
      this.onreadystatechange();
    };
    pending.push(this);
  }
  abort(){}
}
const pending=[];
const window={
  nativeBridge:{hideKb(){}},
  KINDLE_WRITER_BRIDGE:{url:'http://127.0.0.1:17643/cgi-bin/api',key:'bridge-key'},
  localStorage:{setItem(k,v){cache[k]=v;},getItem(k){return cache[k]||null;}},
  setTimeout(fn,ms){const id=nextTimer++;timers.set(id,{fn,at:time+ms});return id;},
  clearTimeout(id){timers.delete(id);},setInterval(fn){intervals.push(fn);},addEventListener(){}
};
vm.runInContext(script,vm.createContext({document,window,Date:FakeDate,Boolean,Math,String,XMLHttpRequest:XHR}));
const el=id=>elements[id], click=id=>{time+=1000;el(id).emit('click');};
const reply=()=>{assert.ok(pending.length,'expected pending API');pending.shift().reply();};
function advance(ms){time+=ms;for(const [id,t] of [...timers])if(t.at<=time){timers.delete(id);t.fn();}for(const fn of intervals)fn();}
const key=(k,keyCode=0,opts={})=>{document.emit('keydown',{key:k,keyCode,...opts});if(k&&k.length===1)document.emit('keypress',{key:k,charCode:k.charCodeAt(0),...opts});document.emit('keyup',{key:k,keyCode,...opts});};
const text=()=>el('writing-before').textContent+el('writing-selected').textContent+el('writing-after').textContent;
db.remote={id:'remote',title:'Existing Doc',content:'Remote text\n',revisionId:'rev0',modifiedTime:time};
reply();assert.equal(el('document-list').children.length,1);
el('document-list').children[0].children[0].emit('click');
reply();assert.equal(text(),'Remote text');
key('!');assert.equal(text(),'!Remote text'); // default caret at beginning
advance(2500);assert.equal(requests.at(-1).action,'update');
assert.equal(requests.at(-1).baseContent,'Remote text\n');
reply();assert.equal(db.remote.content,'!Remote text\n');
assert.equal(el('save-status').textContent,'Last Synced: Just now');
assert.equal(el('refresh-status').textContent,'Last Refreshed: Just now');
advance(60000);
assert.match(el('save-status').textContent,/1 min ago/);
advance(240001);
assert.match(el('save-status').textContent,/Last Synced: \d+:\d\d (AM|PM)/);
assert.match(el('refresh-status').textContent,/Last Refreshed: \d+:\d\d (AM|PM)/);
click('document-title-display');
assert.equal(el('rename-overlay').style.display,'block');
assert.equal(el('rename-selected').textContent,'Existing Doc');
key('N');key('e');key('w');key('Enter',13);
assert.equal(requests.at(-1).action,'rename');assert.equal(requests.at(-1).title,'New');
assert.equal(text(),'!Remote text');
reply();assert.equal(db.remote.title,'New');assert.equal(el('document-title-display').textContent,'New');
assert.equal(el('rename-overlay').style.display,'none');assert.equal(requests.at(-1).action,'get');reply();
assert.equal(text(),'!Remote text');assert.equal(db.remote.content,'!Remote text\n');
click('document-title-display');key('Z');key('Escape',27);
assert.equal(el('rename-overlay').style.display,'none');assert.equal(db.remote.title,'New');
click('document-title-display');key('R');db.remote.title='Changed elsewhere';key('Enter',13);reply();
assert.match(el('rename-status').textContent,/changed elsewhere/);assert.equal(el('rename-overlay').style.display,'block');assert.equal(el('rename-before').textContent,'R');
key('Escape',27);assert.equal(text(),'!Remote text');
click('document-content');click('refresh-document');reply();assert.equal(el('document-title-display').textContent,'Changed elsewhere');
// An external edit prevents autosave; local text is retained.
db.remote.content='Other device\n';db.remote.revisionId='external';db.remote.modifiedTime=++time;
key('x');advance(2500);reply();
assert.match(el('save-status').textContent,/Conflict/);
assert.equal(text(),'!xRemote text');assert.equal(db.remote.content,'Other device\n');
click('document-content');click('refresh-document');reply();
assert.equal(text(),'Other device');
assert.match(el('refresh-status').textContent,/Local copy kept/);
click('document-content');click('home-button');reply();
assert.equal(el('document-list').children.length,2);
assert.ok(el('document-list').children.some(row=>row.children[0].textContent.includes('Recovery')));
click('new-document');assert.equal(text(),'');
key('H');key('i');key('Enter',13);reply(); // initial create snapshot is empty. Local edits must survive.
assert.equal(text(),'Hi\n');advance(2500);reply();
const created=Object.values(db).find(d=>d.id!=='remote');assert.equal(created.content,'Hi\n\n');
click('document-title-display');
document.emit('keydown',{keyCode:76});document.emit('keypress',{charCode:76});document.emit('keyup',{});
assert.equal(el('rename-before').textContent,'L');key('e');key('g');key('a');key('c');key('y');
offline=true;key('Enter',13);reply();assert.match(el('rename-status').textContent,/Offline/);
assert.equal(el('rename-before').textContent,'Legacy');
offline=false;key('Enter',13);reply();reply();
assert.equal(created.title,'Legacy');assert.equal(text(),'Hi\n');
// Offline saving retains cached local changes and does not falsely report sync.
offline=true;key('!');advance(2500);reply();
assert.match(el('save-status').textContent,/Offline/);
assert.ok(Object.values(cache).some(v=>v.includes('Hi\\n!')));
offline=false;click('document-content');click('save-document');reply();
assert.equal(created.content,'Hi\n!\n');
click('document-content');click('home-button');reply();
const row=el('document-list').children.find(r=>r.children[0].textContent.includes('Legacy'));
row.children[1].emit('click');
const confirm=el('document-list').children.find(r=>r.children[0].textContent.includes('Legacy'));
time+=1000;confirm.children[2].emit('click');reply();
assert.ok(!db[created.id]);assert.ok(db.remote);
console.log('PASS: list, get, direct typing, format-aware request fields, autosave, conflict, durable recovery draft, create while typing, terminal newlines, offline cache, retry, confirmed trash, title edit using both modern and legacy key events, rename conflict and offline retry, timestamp transitions.');
