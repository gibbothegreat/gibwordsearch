/* Gibraltar Word Search v3.4 cloud preview. Account-specific local saves, per-key optimistic concurrency. */
(function(){
'use strict';
const cfg=window.GIB_CLOUD_CONFIG||{},configured=/^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/.test(cfg.url||'')&&typeof cfg.publishableKey==='string'&&(/^sb_publishable_/.test(cfg.publishableKey)||/^eyJ/.test(cfg.publishableKey));
const PREFIX='gibwordsearch.cloud.account.',MARKER='gibwordsearch.cloud.lastAccount';
const allowed=k=>/^gibwordsearch\.v1\.(?:[0-9]|[1-9][0-9]|[1-2][0-9]{2}|3[0-5][0-9]|36[0-4])\.(?:normal|challenge)(?:\.best)?$/.test(k)||k==='gibwordsearch.settings'||k==='gibwordsearch.dailyDone';
const $=id=>document.getElementById(id);
function load(k){try{return JSON.parse(localStorage.getItem(k))}catch{return null}}
function store(k,v){try{localStorage.setItem(k,JSON.stringify(v));return true}catch{return false}}
let account=configured?load(MARKER):null;
if(!account||typeof account.id!=='string'||!/^[0-9a-f-]{36}$/i.test(account.id))account=null;
let state=account?load(PREFIX+account.id)||{}:{},client=null,verified=false,hooks=null,flight=false,conflicts={},deferred=new Set(),authBusy=false,localFailure=false,hydrated=false,connecting=null;
const active=()=>!!account;
function message(s){if($('cloudStatus'))$('cloudStatus').textContent=s}
function persist(){if(!account)return true;let ok=store(PREFIX+account.id,state);if(!ok){localFailure=true;message('Device storage is full or unavailable. Keep this page open until sync succeeds.')}else localFailure=false;return ok}
const copy=v=>JSON.parse(JSON.stringify(v));const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
function read(k){return allowed(k)&&Object.hasOwn(state,k)?copy(state[k].value):null}
function mergeValue(k,local,remote){
  if(local?.edition350||remote?.edition350){
    const {edition350:a,...left}=local||{}, {edition350:b,...right}=remote||{};
    const base=equal(left,right)?left:mergeValue(k,left,right);
    const revised=!a?b:!b?a:mergeValue(k,a,b);
    if(!base||!revised)return undefined;
    const times=[a?.best,b?.best].filter(Number.isFinite);
    return {...base,edition350:{...revised,best:times.length?Math.min(...times):null}};
  }
  if(k.endsWith('.best')&&typeof local==='number'&&typeof remote==='number')return Math.min(local,remote);
  if(k==='gibwordsearch.dailyDone'&&local&&remote)return {...remote,...local};
  if(/^gibwordsearch\.v1\.\d+\.(normal|challenge)$/.test(k)&&local&&remote&&(local.runId||'legacy')===(remote.runId||'legacy')){
    return {found:{...(remote.found||{}),...(local.found||{})},elapsed:Math.max(local.elapsed||0,remote.elapsed||0),hints:Math.max(local.hints||0,remote.hints||0),started:!!(local.started||remote.started),runId:local.runId||remote.runId||'legacy'};
  }
  return undefined;
}
function sameProgress(k,a,b){
  if(a?.edition350||b?.edition350)return !!a?.edition350&&!!b?.edition350&&a.edition350.best===b.edition350.best&&sameProgress(k,a.edition350,b.edition350);
  if(!/^gibwordsearch\.v1\.\d+\.(normal|challenge)$/.test(k)||!a||!b)return false;const af=Object.keys(a.found||{}).sort(),bf=Object.keys(b.found||{}).sort();return (a.runId||'legacy')===(b.runId||'legacy')&&equal(af,bf)&&(a.hints||0)===(b.hints||0)&&!!a.started===!!b.started}
function write(k,v){if(!account||!allowed(k))return;const old=state[k];if(old&&equal(old.value,v))return;state[k]={value:copy(v),rev:old?.rev||0,dirty:true,seq:(old?.seq||0)+1};persist();if(!old||!sameProgress(k,old.value,v))queueSync()}
let queued=null;
function queueSync(){if(!verified||!navigator.onLine)return;if(queued)clearTimeout(queued);queued=setTimeout(()=>{queued=null;sync()},800)}
function render(){if(!hooks)return;$('cloudLogin').hidden=!!account||!configured;$('cloudAccount').hidden=!account;$('cloudIdentity').textContent=account?.email||'Signed-in device';$('cloudNow').disabled=!verified||flight;$('cloudImport').disabled=!verified||!hydrated||flight||!!Object.keys(conflicts).length;$('cloudSignOut').disabled=flight||authBusy;$('cloudExport').disabled=flight||!hydrated||!verified;$('cloudDeleteOpen').disabled=flight||authBusy||!verified;$('cloudDeleteConfirmBtn').disabled=flight||authBusy||!verified||$('cloudDeleteConfirm').value!=='DELETE MY ACCOUNT'||!$('cloudDeletePassword').value;$('cloudConflict').hidden=!Object.keys(conflicts).length;$('cloudConflictText').textContent=Object.keys(conflicts).length+' saved item(s) changed on another device. Choose which version to keep.'}
function refresh(keys,switched=false){if(!hooks)return;if(switched){deferred.clear();hooks.refresh(keys,true);return}keys.forEach(k=>deferred.add(k));if(hooks.busy())return;const pending=[...deferred];deferred.clear();if(pending.length)hooks.refresh(pending,false)}
function setAccount(user){const next=user?{id:user.id,email:user.email||''}:null;if(account?.id===next?.id){account=next;if(next)store(MARKER,next);render();return}hooks.beforeSwitch();closeDelete();account=next;state=next?load(PREFIX+next.id)||{}:{};conflicts={};localFailure=false;hydrated=false;if(next)store(MARKER,next);else localStorage.removeItem(MARKER);refresh([],true);render()}
function applyResponse(snapshot,answer){
const changed=[],rejected=new Set(answer.rejected||[]);
for(const row of answer.rows||[]){
const k=row.key;if(!allowed(k)||!Number.isSafeInteger(row.rev)||row.rev<1)continue;
const cur=state[k],sent=snapshot[k];
if(!cur){state[k]={value:row.value,rev:row.rev,dirty:false,seq:0};changed.push(k);continue}
if(equal(cur.value,row.value)){cur.rev=row.rev;cur.dirty=false;delete conflicts[k];continue}
if(sent&&!rejected.has(k)&&row.rev===sent.rev+1){cur.rev=row.rev;cur.dirty=cur.seq!==sent.seq;if(!cur.dirty){cur.value=row.value;changed.push(k)}delete conflicts[k];continue}
if(cur.dirty&&row.rev!==cur.rev){
const merged=mergeValue(k,cur.value,row.value);
if(merged!==undefined){const difference=!equal(cur.value,merged);state[k]={value:merged,rev:row.rev,dirty:!equal(merged,row.value),seq:cur.seq+1};if(difference)changed.push(k);delete conflicts[k];continue}
conflicts[k]={value:row.value,rev:row.rev};continue
}
if(!cur.dirty&&row.rev!==cur.rev){state[k]={value:row.value,rev:row.rev,dirty:false,seq:cur.seq};changed.push(k)}
}return changed
}
async function sync(){if(authBusy||!verified||!client||!account||flight||!navigator.onLine||hooks.busy())return;if(Object.keys(conflicts).length){render();return}flight=true;render();const id=account.id;try{let snapshot={};for(const [k,v] of Object.entries(state))if(allowed(k)&&v.dirty)snapshot[k]={key:k,value:JSON.parse(JSON.stringify(v.value)),rev:v.rev,seq:v.seq};const {data,error}=await client.rpc('gib_sync',{changes:Object.values(snapshot).map(({key,value,rev})=>({key,value,rev}))});if(error)throw error;while(account?.id===id&&hooks.busy())await new Promise(r=>setTimeout(r,80));if(account?.id!==id)return;if(!data||!Array.isArray(data.rows)||!Array.isArray(data.rejected))throw Error('Unexpected server response');const changed=applyResponse(snapshot,data);hydrated=true;persist();refresh(changed);if(Object.keys(conflicts).length)message('Sync paused: choose how to resolve conflicting saves.');else if(!localFailure){if(Object.values(state).some(v=>v.dirty)){message('Saving local changes…');if(changed.length)queueSync()}else message('Synced · '+new Date().toLocaleTimeString());}}catch(e){if(e.message==='Account no longer exists'&&account?.id===id){await forgetDeleted(id);message('This cloud account was deleted. Guest saves are separate.')}else message('Sync unavailable · local saves retained. '+(e.message||'Try again online.'))}finally{flight=false;render()}}
function resolve(keep){if(flight)return;const changed=[];for(const [k,r] of Object.entries(conflicts)){const cur=state[k];if(keep&&cur){cur.rev=r.rev;cur.dirty=true;cur.seq++}else{state[k]={value:r.value,rev:r.rev,dirty:false,seq:cur?.seq||0};changed.push(k)}}conflicts={};persist();refresh(changed);render();sync()}
function importGuest(){if(!account||flight||!verified||!hydrated)return;let keys=[];for(let i=0;i<localStorage.length;i++){const k=localStorage.key(i);if(k&&allowed(k))keys.push(k)}if(!keys.length){message('No guest saves found on this device.');return}if(!confirm('Copy guest saves into this account? Existing account saves will not be overwritten.'))return;let n=0,changed=[];for(const k of keys){if(Object.hasOwn(state,k))continue;const v=load(k);if(v!==null){write(k,v);changed.push(k);n++}}refresh(changed);message(n+' guest items copied. Existing account saves were kept.');sync()}
async function connect(){if(!configured||!navigator.onLine)return;if(connecting)return connecting;connecting=(async()=>{try{if(!client){const sdk=await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm');client=sdk.createClient(cfg.url,cfg.publishableKey,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true,storageKey:'gibwordsearch.supabase.auth'}});client.auth.onAuthStateChange((event,session)=>{setTimeout(()=>{if(event==='PASSWORD_RECOVERY'){$('cloudRecovery').hidden=false;$('cloudPanel').hidden=false;$('cloudBtn').setAttribute('aria-expanded','true')}if(event==='SIGNED_OUT'){verified=false;setAccount(null);message('Signed out · guest saves are separate.')}else if(session?.user){verified=true;setAccount(session.user);render();sync()}},0)})}const {data,error}=await client.auth.getSession();if(error)throw error;if(data.session?.user){verified=true;setAccount(data.session.user);sync()}else if(account){verified=false;message('Session expired or unavailable. Offline account saves are retained; sign out and sign in again to reconnect.')}else message('Guest mode · sign in to sync.');render()}catch(e){message('Cloud connection unavailable · local saves retained. '+(e.message||''));render()}})();try{await connecting}finally{connecting=null}}
async function auth(kind){if(authBusy||!configured)return;authBusy=true;render();try{await connect();if(!client)throw Error('Connect to the internet first');const email=$('cloudEmail').value.trim(),password=$('cloudPassword').value,redirect=location.origin+location.pathname.replace(/index\.html$/,'');if(!email||!$('cloudEmail').checkValidity())throw Error('Enter a valid email address.');if(kind==='reset'){const {error}=await client.auth.resetPasswordForEmail(email,{redirectTo:redirect});if(error)throw error;message('If this account exists, check your email for a reset link.');return}if(password.length<8)throw Error('Use at least eight characters.');const result=kind==='signup'?await client.auth.signUp({email,password,options:{emailRedirectTo:redirect}}):await client.auth.signInWithPassword({email,password});if(result.error)throw result.error;$('cloudPassword').value='';if(result.data.session?.user){verified=true;setAccount(result.data.session.user);sync()}else message('Check your email to confirm your account, then sign in.')}catch(e){message(e.message||'Sign-in failed.')}finally{authBusy=false;render()}}
async function signOut(){if(flight||authBusy)return;if(Object.values(state).some(v=>v.dirty)&&!confirm('Unsynced account saves will remain on this device. Sign out anyway?'))return;try{if(!client)throw Error('Connect online to sign out securely.');const {error}=await client.auth.signOut({scope:'local'});if(error)throw error;verified=false;setAccount(null);message('Signed out · guest mode.')}catch(e){message(e.message||'Sign-out failed.')}}

// Account data export excludes credentials, auth tokens and other local profiles.
function exportSaves(){if(!account||!verified||!hydrated||flight)return;const records=Object.fromEntries(Object.entries(state).filter(([k])=>allowed(k)).map(([k,r])=>[k,copy(r.value)]));const blob=new Blob([JSON.stringify({format:'gibwordsearch-account-export-v1',exportedAt:new Date().toISOString(),saves:records},null,2)],{type:'application/json'});const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download='gibwordsearch-account-saves.json';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);message('Export created from this device’s account saves. Store it securely.')}
function closeDelete(){if(!$('cloudDeletePanel'))return;$('cloudDeletePanel').hidden=true;$('cloudDeleteOpen').setAttribute('aria-expanded','false');$('cloudDeletePassword').value='';$('cloudDeleteConfirm').value='';render()}
async function forgetDeleted(id){if(account?.id!==id)return;verified=false;account=null;state={};conflicts={};deferred.clear();hydrated=false;try{localStorage.removeItem(PREFIX+id);localStorage.removeItem(MARKER)}catch{}closeDelete();refresh([],true);render();try{await client?.auth.signOut({scope:'local'})}catch{}try{localStorage.removeItem('gibwordsearch.supabase.auth')}catch{}}
async function deleteAccount(){
 if(!account||!verified||authBusy||flight||!navigator.onLine)return;
 const password=$('cloudDeletePassword').value,phrase=$('cloudDeleteConfirm').value,id=account.id,email=account.email;
 if(!password||phrase!=='DELETE MY ACCOUNT')return;
 if(!confirm('Permanently delete your Word Search cloud account and synced puzzle progress? This cannot be undone.'))return;
 authBusy=true;render();
 try{
 const login=await client.auth.signInWithPassword({email,password});if(login.error)throw login.error;
 if(login.data.user?.id!==id)throw Error('Account changed; deletion cancelled.');
 const result=await client.rpc('gib_delete_account',{confirmation:phrase});if(result.error)throw result.error;
 if(result.data!==true)throw Error('Deletion was not confirmed by the server.');
 await forgetDeleted(id);message('Cloud account and active cloud saves deleted. Guest saves retained. Remove local copies on other devices if needed.');
 }catch(e){message('Account deletion not confirmed: '+(e.message||'Try again later.'))}finally{authBusy=false;$('cloudDeletePassword').value='';render()}
}

window.GibCloud={active,read,write,init(h){hooks=h;$('cloudBtn').onclick=()=>{let p=$('cloudPanel');p.hidden=!p.hidden;$('cloudBtn').setAttribute('aria-expanded',!p.hidden);if(!p.hidden&&configured){hooks.prepareSync?.();connect()}};$('cloudSignIn').onclick=()=>auth('signin');$('cloudSignUp').onclick=()=>auth('signup');$('cloudReset').onclick=()=>auth('reset');$('cloudNow').onclick=()=>{hooks.prepareSync?.();sync()};$('cloudImport').onclick=importGuest;$('cloudSignOut').onclick=signOut;$('cloudExport').onclick=exportSaves;$('cloudDeleteOpen').onclick=()=>{$('cloudDeletePanel').hidden=false;$('cloudDeleteOpen').setAttribute('aria-expanded','true');render()};$('cloudDeleteCancel').onclick=closeDelete;$('cloudDeleteConfirm').oninput=render;$('cloudDeletePassword').oninput=render;$('cloudDeleteConfirmBtn').onclick=deleteAccount;$('cloudKeep').onclick=()=>resolve(true);$('cloudUse').onclick=()=>resolve(false);$('cloudChangePassword').onclick=async()=>{try{const password=$('cloudNewPassword').value;if(password.length<8)throw Error('Use at least eight characters.');const {error}=await client.auth.updateUser({password});if(error)throw error;$('cloudNewPassword').value='';$('cloudRecovery').hidden=true;message('Password updated.')}catch(e){message(e.message||'Password update failed.')}};render();if(!configured){message('Cloud sync is not configured yet. Guest play works as before.');return}message(account?'Account saves available offline · connecting…':'Guest mode · sign in to sync.');connect();window.addEventListener('online',connect);document.addEventListener('visibilitychange',()=>{if(!document.hidden){if(verified)sync();else connect()}});setInterval(()=>{if(!document.hidden){refresh([]);if(verified)sync();else if(account&&navigator.onLine)connect()}},20000)}};
})();