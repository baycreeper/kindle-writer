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
let homeFail=false;
let homeCalls=0;
let activityFail=false;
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
      if(req.action==='kindleHome'){
        homeCalls++;
        result=homeFail?{success:false,error:'Unable to open Kindle library'}:{success:true};
      }
      else if(req.action==='typingActivity')result=activityFail?{success:false,error:'Unavailable'}:{success:true};
      else if(offline)result={success:false,error:'Offline'};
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
    // Local activity pulses finish independently of cloud requests.
    if(req.action==='typingActivity')this.reply();else pending.push(this);
  }
  abort(){}
}
const pending=[];
const orientationCalls=[];
const windowListeners={};
const window={
  innerWidth:600, innerHeight:800,
  kindle:{device:{setOrientation(target){
    orientationCalls.push(target);
    if(target==='landscapeRight'){window.innerWidth=800;window.innerHeight=600;}
    else if(target==='portraitUp'){window.innerWidth=600;window.innerHeight=800;}
    windowListeners.resize();
  }}},
  nativeBridge:{hideKb(){}},
  KINDLE_WRITER_BRIDGE:{url:'http://127.0.0.1:17643/cgi-bin/api',key:'bridge-key'},
  localStorage:{setItem(k,v){cache[k]=v;},getItem(k){return cache[k]||null;}},
  setTimeout(fn,ms){const id=nextTimer++;timers.set(id,{fn,at:time+ms});return id;},
  clearTimeout(id){timers.delete(id);},setInterval(fn){intervals.push(fn);},addEventListener(name,fn){windowListeners[name]=fn;}
};
vm.runInContext(script,vm.createContext({document,window,Date:FakeDate,Boolean,Math,String,XMLHttpRequest:XHR}));
const el=id=>elements[id], click=id=>{time+=1000;el(id).emit('click');};
const reply=()=>{assert.ok(pending.length,'expected pending API');pending.shift().reply();};
function advance(ms){time+=ms;for(const [id,t] of [...timers])if(t.at<=time){timers.delete(id);t.fn();}for(const fn of intervals)fn();}
const key=(k,keyCode=0,opts={})=>{document.emit('keydown',{key:k,keyCode,...opts});if(k&&k.length===1)document.emit('keypress',{key:k,charCode:k.charCodeAt(0),...opts});document.emit('keyup',{key:k,keyCode,...opts});};
const activityCount=()=>requests.filter(r=>r.action==='typingActivity').length;
const text=()=>el('writing-before').textContent+el('writing-selected').textContent+el('writing-after').textContent;
const renameText=()=>el('rename-before').textContent+el('rename-selected').textContent+el('rename-after').textContent;
function legacyKey(code, char, opts={}) {
  document.emit('keydown',{keyCode:code,...opts});
  if(char!==null)document.emit('keypress',{charCode:char.charCodeAt(0),...opts});
  document.emit('keyup',{keyCode:code,...opts});
}
function rogueModifiers(readText) {
  const before=readText();
  const names=['Shift','Shift','Control','Control','CapsLock','ShiftLock','Meta','Meta','Alt','Alt','Super','Super','Hyper','Hyper'];
  const virtual=[16,16,17,17,20,20,91,92,18,18,91,92,224,224];
  for(let i=0;i<names.length;i++) {
    const raw=0xFFE1+i;
    // A legacy keydown followed by a bogus printable keypress.
    legacyKey(virtual[i],String.fromCharCode(raw));
    // The raw key symbol may arrive as a modern "key" string too.
    key(String.fromCharCode(raw),raw);
    // Stray keypress even without a preceding keydown.
    document.emit('keypress',{which:raw});
    document.emit('keyup',{});
    // A proper modifier name should never insert text.
    key(names[i],virtual[i]);
    assert.equal(readText(),before,'modifier '+names[i]+' must not insert text');
  }
}

db.remote={id:'remote',title:'Existing Doc',content:'Remote text\n',revisionId:'rev0',modifiedTime:time};
reply();assert.equal(el('document-list').children.length,1);
offline=true;
click('exit-writer');assert.equal(el('exit-writer').disabled,true);
assert.equal(requests.at(-1).action,'kindleHome');
const reqCount=requests.length;
click('exit-writer');click('new-document');assert.equal(requests.length,reqCount);
reply();assert.equal(homeCalls,1);assert.equal(el('exit-writer').disabled,false);
homeFail=true;click('exit-writer');reply();
assert.equal(homeCalls,2);assert.match(el('home-status').textContent,/Unable to open Kindle library/);
homeFail=false;offline=false;
el('document-list').children[0].children[0].emit('click');
reply();assert.equal(text(),'Remote text');
assert.equal(el('document-content').style.fontSize,'20px');
click('document-content');
click('rotate-document');assert.equal(orientationCalls.at(-1),'landscapeRight');
assert.equal(window.innerWidth,800);
assert.equal(el('rotate-document').textContent,'Portrait');assert.equal(text(),'Remote text');
assert.equal(document.activeElement,el('document-content'));
advance(1600);
click('rotate-document');assert.equal(orientationCalls.at(-1),'portraitUp');
assert.equal(window.innerWidth,600);advance(1600);
assert.equal(el('rotate-document').textContent,'Rotate');
const realKindle=window.kindle;window.kindle=undefined;
click('rotate-document');assert.match(el('display-notice').textContent,/unavailable/);
window.kindle=realKindle;advance(1800);
click('document-content'); // close toolbar
key('AudioVolumeUp',175);assert.equal(el('document-content').style.fontSize,'22px');
key('AudioVolumeDown',174);assert.equal(el('document-content').style.fontSize,'20px');
legacyKey(175,null);assert.equal(el('document-content').style.fontSize,'22px');
legacyKey(0x1008FF11,null);assert.equal(el('document-content').style.fontSize,'20px');
document.emit('keypress',{charCode:0x1008FF13});document.emit('keyup',{});
assert.equal(el('document-content').style.fontSize,'22px');
key('AudioVolumeMute',173);assert.equal(el('document-content').style.fontSize,'22px');
key('-',189,{ctrlKey:true});assert.equal(el('document-content').style.fontSize,'20px');
for(let i=0;i<20;i++)key('AudioVolumeUp',175);
assert.equal(el('document-content').style.fontSize,'36px');
for(let i=0;i<20;i++)key('AudioVolumeDown',174);
assert.equal(el('document-content').style.fontSize,'14px');
key('+',187,{ctrlKey:true,shiftKey:true});assert.equal(el('document-content').style.fontSize,'16px');
key('0',48,{ctrlKey:true});assert.equal(el('document-content').style.fontSize,'20px');
assert.equal(cache['kindle-writer-font-size'],'20');
assert.equal(text(),'Remote text');
const firstActivity=activityCount();
assert.equal(firstActivity,0,'no pulse from navigation or volume controls');
rogueModifiers(text);
assert.equal(activityCount(),firstActivity,'modifier noise is not activity');
// Simulate old WebKit where Shift+C is swallowed unless keydown is canceled.
let cancelled=false, stopped=false;
document.emit('keydown',{keyCode:67,shiftKey:true,preventDefault(){cancelled=true;},stopImmediatePropagation(){stopped=true;}});
assert.ok(cancelled && stopped,'Shift+C must cancel native default before keypress');
assert.equal(text(),'CRemote text');
assert.equal(activityCount(),firstActivity+1,'first key resets inactivity');
document.emit('keypress',{charCode:67,shiftKey:true});
document.emit('keyup',{keyCode:67,shiftKey:true});
assert.equal(text(),'CRemote text','no duplicate C if keypress arrives too');
key('Backspace',8);
legacyKey(67,'C',{shiftKey:true});
key('C',67,{shiftKey:true});
assert.equal(text(),'CCRemote text');
key('Backspace',8);key('Backspace',8);
document.emit('keydown',{keyIdentifier:'U+0043',shiftKey:true});
document.emit('keyup',{});
assert.equal(text(),'CRemote text');key('Backspace',8);
legacyKey(99,'3',{shiftKey:true}); // numpad 3 virtual code, not a C
assert.equal(text(),'3Remote text');key('Backspace',8);
assert.equal(activityCount(),firstActivity+1,'rapid input coalesces');
advance(2500); // flush ordinary save bookkeeping (text unchanged)
const idleActivity=activityCount();
advance(60000);
assert.equal(activityCount(),idleActivity,'idle clock and autosave do not keep device awake');
activityFail=true;
key('c',67);
assert.equal(text(),'cRemote text','typing unaffected if powerd unavailable');
assert.equal(activityCount(),idleActivity+1,'new typing resets native inactivity');
activityFail=false;
key('Backspace',8);
advance(16000);
const laterActivity=activityCount();
document.hidden=true;
key('ArrowRight',39);
assert.equal(activityCount(),laterActivity,'hidden app cannot request activity');
document.hidden=false;
key('ArrowLeft',37);
assert.equal(activityCount(),laterActivity+1,'visible keyboard navigation resets timer');
// Refresh the test document so the following timestamp assertions still start fresh.
click('document-content');click('refresh-document');reply();
// Hold Shift while typing both a capital and a colon through older WebKit.
document.emit('keydown',{keyCode:16,shiftKey:true});
document.emit('keypress',{charCode:0xFFE1,shiftKey:true});
legacyKey(65,'A',{shiftKey:true});
legacyKey(186,':',{shiftKey:true});
document.emit('keyup',{keyCode:16});
assert.equal(text(),'A:Remote text');
// Shift+Left still selects text; Ctrl+C/X/V and Ctrl+A remain functional.
key('ArrowLeft',37,{shiftKey:true});assert.equal(el('writing-selected').textContent,':');
key('c',67,{ctrlKey:true});key('x',88,{ctrlKey:true});assert.equal(text(),'ARemote text');
key('v',86,{ctrlKey:true});assert.equal(text(),'A:Remote text');
key('Backspace',8);key('Backspace',8);
legacyKey(219,'[');key('£');key('Backspace',8);key('Backspace',8);
assert.equal(text(),'Remote text');
// Caps Lock key does not add text; the following capital is accepted.
legacyKey(20,String.fromCharCode(0xFFE5));legacyKey(66,'B');assert.equal(text(),'BRemote text');key('Backspace',8);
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
rogueModifiers(renameText);
assert.equal(el('rename-selected').textContent,'Existing Doc');
legacyKey(67,'C',{shiftKey:true});
assert.equal(renameText(),'C');
key('Escape',27);click('document-title-display');
assert.equal(el('rename-selected').textContent,'Existing Doc');
document.emit('keydown',{keyCode:16,shiftKey:true});
document.emit('keypress',{charCode:0xFFE1,shiftKey:true});
legacyKey(78,'N',{shiftKey:true});
document.emit('keyup',{keyCode:16});
key('e');key('w');key('Enter',13);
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

console.log('PASS: all 14 X11 modifier keysym codes blocked in both editor and rename field; shifted capitals, punctuation, legacy bracket, ordinary pound, Caps Lock, selection and clipboard retained.');

console.log('PASS: native landscape/portrait requests, missing-native graceful message, volume and shortcut font changes, bounds, preference persistence, no stray text.');

console.log('PASS: offline library exit request, double-tap prevention, failure feedback, and unchanged document list.');

console.log('PASS: Shift+C keydown-only, duplicate suppression, title typing, numpad distinction, and activity-only rate limiting; errors do not block typing.');
// Exercise the live word count after the main editor regression suite.
const countLabel=()=>el('word-count-display').textContent;
const visible=()=>el('word-count-display').style.display==='block';
assert.equal(visible(),false,'count is hidden by default');
const remoteRow=el('document-list').children.find(r=>r.children[0].textContent.includes('Changed elsewhere'));
remoteRow.children[0].emit('click');reply();
assert.equal(text(),'Other device');
click('document-content');
const callsBeforeToggle=requests.length;
click('word-count-button');
assert.equal(requests.length,callsBeforeToggle,'toggle is entirely local');
assert.equal(visible(),true);
assert.equal(countLabel(),'2 words');
assert.equal(el('word-count-button').className,'active');
assert.equal(el('sync-status').className,'word-count-visible');
assert.equal(el('editor-header').className,'','title is not narrowed');
assert.equal(document.activeElement,el('document-content'),'focus stays in writer');
assert.equal(cache['kindle-writer-word-count-visible'],'true');
// Count follows the actual document, not title, selection or placeholder.
key('a',65,{ctrlKey:true});
assert.equal(countLabel(),'2 words');
document.emit('paste',{clipboardData:{getData(){return 'one  two\n\tthree';}}});
assert.equal(countLabel(),'3 words');
assert.equal(el('toolbar').style.display,'none');
key('z',90,{ctrlKey:true});assert.equal(countLabel(),'2 words');
key('z',90,{ctrlKey:true,shiftKey:true});assert.equal(countLabel(),'3 words');
key('a',65,{ctrlKey:true});key('Backspace',8);
assert.equal(countLabel(),'0 words');
key('a',65,{ctrlKey:true});key('X',88);assert.equal(countLabel(),'1 word');
key('a',65,{ctrlKey:true});document.emit('paste',{clipboardData:{getData(){return 'Other device';}}});
assert.equal(countLabel(),'2 words');
advance(2500);
click('document-content');click('word-count-button');
assert.equal(visible(),false);
assert.equal(el('sync-status').className,'','original two-column footer restored');
assert.equal(cache['kindle-writer-word-count-visible'],'false');
click('word-count-button');assert.equal(visible(),true);
assert.equal(countLabel(),'2 words');
click('document-title-display');key('x',88);key('Escape',27);
assert.equal(countLabel(),'2 words');
db.remote.content='The count follows refresh\n';db.remote.revisionId='word-count-refresh';db.remote.modifiedTime=++time;
click('refresh-document');reply();
assert.equal(countLabel(),'4 words');
// Showed preference remains when changing documents and opening an empty draft.
click('document-content');click('home-button');reply();
click('new-document');reply();
assert.equal(visible(),true);assert.equal(countLabel(),'0 words');
// Simulated relaunch restores the stored display preference.
vm.runInContext(script,vm.createContext({document,window,Date:FakeDate,Boolean,Math,String,XMLHttpRequest:XHR}));
assert.equal(visible(),true);
console.log('PASS: live count, local toggle, focus, selection, paste, undo/redo, empty/singular/plural, refresh, navigation, and preference reload.');
