const fs=require('fs'),vm=require('vm'),assert=require('assert/strict');
let locked=false, title='Original', content='unchanged', trashed=false, folder='example-folder-id';
const file={isTrashed:()=>trashed,getMimeType:()=> 'doc',getParents:()=>({hasNext:()=>true,next:()=>({getId:()=>folder})}),getId:()=> 'id',getName:()=>title,setName:v=>{assert.ok(locked);title=v;},getLastUpdated:()=>new Date(1000),getUrl:()=> 'url'};
// Use a terminating parents iterator for the out-of-scope test.
file.getParents=()=>{let n=0;return {hasNext:()=>n===0,next:()=>{n++;return {getId:()=>folder};}}};
const ctx=vm.createContext({DriveApp:{getFileById:()=>file},MimeType:{GOOGLE_DOCS:'doc'},LockService:{getScriptLock:()=>({tryLock(){locked=true;return true},releaseLock(){locked=false;}})},PropertiesService:{getScriptProperties:()=>({getProperty:k=> k==='KINDLE_FOLDER_ID'?'example-folder-id':'fixture-only-token'})},ContentService:{MimeType:{JSON:'json'},createTextOutput:s=>({setMimeType:()=>JSON.parse(s)})}});
vm.runInContext(fs.readFileSync('backend/Code.gs','utf8'),ctx);
function req(v){ctx.req={action:'rename',token:'fixture-only-token',id:'id',title:'Edited',expectedTitle:'Original',...v};return vm.runInContext('doPost({postData:{contents:JSON.stringify(req)}})',ctx);}
assert.equal(req({token:'wrong'}).success,false);assert.equal(title,'Original');
assert.equal(req({title:' '}).success,false);assert.equal(req({title:'a\nb'}).success,false);
assert.equal(req({}).success,true);assert.equal(title,'Edited');assert.equal(content,'unchanged');assert.equal(locked,false);
assert.equal(req({}).success,true);assert.equal(req({title:'Other'}).conflict,true);assert.equal(title,'Edited');
folder='elsewhere';assert.equal(req({title:'Other',expectedTitle:'Edited'}).success,false);assert.equal(title,'Edited');
folder='example-folder-id';trashed=true;assert.equal(req({title:'Other',expectedTitle:'Edited'}).success,false);assert.equal(locked,false);
console.log('PASS: backend rename validation, token, scoped folder, trash rejection, idempotence, conflicting names, lock, and non-mutation of body.');
