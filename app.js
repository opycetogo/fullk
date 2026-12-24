(function(){
'use strict';
const LS_PEER_ID='fullk_peer_id_v3', LS_PROFILE='fullk_profile_v2', LS_CHATS='fullk_chats_v2', LS_REQUESTS='fullk_requests_v2', LS_OUTBOX='fullk_outbox_v2';
const DB_NAME='fullk_db_v1', DB_VER=1, STORE_MSGS='messages';
const $=id=>document.getElementById(id);
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const now=()=>Date.now(), uid=()=>Math.random().toString(36).slice(2,10);
const fmtTime=ts=>{const d=new Date(ts);return String(d.getHours()).padStart(2,'0')+':'+String(d.getMinutes()).padStart(2,'0')};
const fmtDate=ts=>{const d=new Date(ts),t=new Date();const dd=new Date(t.getFullYear(),t.getMonth(),t.getDate()),td=new Date(d.getFullYear(),d.getMonth(),d.getDate());const diff=(dd-td)/86400000;return diff===0?'Сегодня':diff===1?'Вчера':d.toLocaleDateString('ru-RU',{day:'numeric',month:'short'})};
function load(k,d){try{const v=localStorage.getItem(k);return v?JSON.parse(v):d}catch{return d}}
function save(k,v){try{localStorage.setItem(k,JSON.stringify(v))}catch{}}
let peer=null,myId=null,db=null,peerReady=false,myProfile={name:'',nickname:'',avatar:null},chats={},requests=[],conns={},outbox=[],currentPeer=null,typingEl=null,typingTimer=null,reconnectTimers={};

function setStatus(st,txt,retry){const b=$('statusBadge');$('statusDot').className='dot'+(st?' '+st:'');$('statusText').textContent=txt;b.classList.toggle('retry',!!retry)}

function openDB(){return new Promise((res,rej)=>{const r=indexedDB.open(DB_NAME,DB_VER);r.onupgradeneeded=()=>{const d=r.result;if(!d.objectStoreNames.contains(STORE_MSGS)){const s=d.createObjectStore(STORE_MSGS,{keyPath:'key'});s.createIndex('peerId','peerId',{unique:false});s.createIndex('ts','ts',{unique:false})}};r.onsuccess=()=>{db=r.result;res(db)};r.onerror=()=>rej(r.error)})}
function dbPutMsg(m){return new Promise(res=>{if(!db)return res();const tx=db.transaction(STORE_MSGS,'readwrite');tx.objectStore(STORE_MSGS).put({...m,key:m.peerId+'|'+m.id});tx.oncomplete=()=>res();tx.onerror=()=>res()})}
function dbGetMsgs(peerId){return new Promise(res=>{if(!db)return res([]);const tx=db.transaction(STORE_MSGS,'readonly');const req=tx.objectStore(STORE_MSGS).index('peerId').getAll(peerId);req.onsuccess=()=>res(req.result.sort((a,b)=>a.ts-b.ts));req.onerror=()=>res([])})}
function loadProfile(){myProfile=load(LS_PROFILE,{name:'',nickname:'',avatar:null});if(!myProfile.name)myProfile.name='Пользователь';if(!myProfile.nickname)myProfile.nickname='user'+Math.floor(1000+Math.random()*9000);myId=localStorage.getItem(LS_PEER_ID);if(!myId||!/^FK-[A-Z2-9]{5}$/.test(myId)){const c='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';let r='';for(let i=0;i<5;i++)r+=c[Math.floor(Math.random()*c.length)];myId='FK-'+r;localStorage.setItem(LS_PEER_ID,myId)}}
function saveMeta(){save(LS_CHATS,chats);save(LS_REQUESTS,requests);save(LS_PROFILE,myProfile)}
function renderProfileScreen(){const av=$('bigAvatar');av.innerHTML='';if(myProfile.avatar){const i=document.createElement('img');i.src=myProfile.avatar;av.appendChild(i)}else av.textContent=(myProfile.name||'?').slice(0,1).toUpperCase();$('pDisplayName').textContent=myProfile.name||'—';$('pUsername').textContent='@'+(myProfile.nickname||'—');$('pId').textContent=myId}
function broadcastProfile(){Object.values(conns).forEach(c=>{if(c&&c.open){try{c.send({type:'profile',name:myProfile.name,nickname:myProfile.nickname,avatar:myProfile.avatar,id:myId})}catch{}}})}
function showScreen(name){$('chatsScreen').classList.toggle('hidden',name!=='chats');$('chatView').classList.toggle('hidden',name!=='chat');$('profileScreen').classList.toggle('hidden',name!=='profile');$('backBtn').classList.toggle('show',name!=='chats');if(name==='profile')renderProfileScreen();if(name==='chats')renderChatsList()}
function avatarEl(name,avatar){const d=document.createElement('div');d.className='avatar';if(avatar){const i=document.createElement('img');i.src=avatar;d.appendChild(i)}else d.textContent=(name||'?').slice(0,1).toUpperCase();return d}

function renderChatsList(){const list=$('chatsList');list.innerHTML='';if(requests.length){const t=document.createElement('div');t.className='list-section-title';t.textContent='Заявки ('+requests.length+')';list.appendChild(t);requests.forEach(r=>{const item=document.createElement('div');item.className='req-item';item.appendChild(avatarEl(r.name||r.nickname,r.avatar));const meta=document.createElement('div');meta.className='chat-meta';meta.innerHTML=`<div class="chat-name">${esc(r.name||r.nickname||r.peerId)}</div><div class="chat-sub">${esc(r.nickname?'@'+r.nickname:r.peerId)}</div>`;const act=document.createElement('div');act.className='req-actions';const a=document.createElement('button');a.className='accept';a.textContent='Принять';a.onclick=()=>acceptRequest(r.peerId);const d=document.createElement('button');d.className='decline';d.textContent='✕';d.onclick=()=>declineRequest(r.peerId);act.appendChild(a);act.appendChild(d);item.appendChild(meta);item.appendChild(act);list.appendChild(item)})}const accepted=Object.values(chats).filter(c=>c.accepted).sort((a,b)=>(b.lastTs||0)-(a.lastTs||0));if(accepted.length){const t=document.createElement('div');t.className='list-section-title';t.textContent='Чаты';list.appendChild(t);accepted.forEach(c=>{const item=document.createElement('div');item.className='chat-item';const av=avatarEl(c.name||c.nickname,c.avatar);if(c.online){const p=document.createElement('div');p.className='presence';av.appendChild(p)}const meta=document.createElement('div');meta.className='chat-meta';meta.innerHTML=`<div class="chat-name">${esc(c.name||c.nickname||c.peerId)}</div><div class="chat-sub">${esc(c.lastMsg||'Нет сообщений')}</div>`;const right=document.createElement('div');right.className='chat-right';const time=document.createElement('div');time.className='chat-time';time.textContent=c.lastTs?fmtTime(c.lastTs):'';right.appendChild(time);if(c.unread){const u=document.createElement('div');u.className='unread';u.textContent=c.unread>99?'99+':c.unread;right.appendChild(u)}item.appendChild(av);item.appendChild(meta);item.appendChild(right);item.onclick=()=>openChat(c.peerId);list.appendChild(item)})}if(!requests.length&&!accepted.length){const e=document.createElement('div');e.className='empty';e.innerHTML='Пока нет чатов.<br>Нажмите <b>+</b>, чтобы начать переписку по ID.';list.appendChild(e)}}

async function openChat(peerId){currentPeer=peerId;const c=chats[peerId];if(!c)return;c.unread=0;saveMeta();showScreen('chat');$('chatName').textContent=c.name||c.nickname||c.peerId;$('chatSub').textContent=c.online?'в сети':'офлайн';const av=$('chatAvatar');av.innerHTML='';if(c.avatar){const i=document.createElement('img');i.src=c.avatar;av.appendChild(i)}else av.textContent=(c.name||c.nickname||'?').slice(0,1).toUpperCase();const msgs=await dbGetMsgs(peerId);renderMessages(msgs);updateComposer();if(peerReady&&!c.online){tryAutoReconnect(peerId)}}
function updateComposer(){const connected=conns[currentPeer]&&conns[currentPeer].open;$('msgInput').disabled=!connected;$('sendBtn').disabled=!connected;if(connected)$('msgInput').focus()}

function renderMessages(arr){const box=$('messages');box.innerHTML='';let lastDate=null;arr.forEach(m=>{const d=fmtDate(m.ts);if(d!==lastDate){const s=document.createElement('div');s.className='date-sep';s.textContent=d;box.appendChild(s);lastDate=d}box.appendChild(msgEl(m))});box.scrollTop=box.scrollHeight}
function msgEl(m){const div=document.createElement('div');div.className='msg '+(m.me?'me':'them')+(m.status==='pending'?' pending':'');const b=document.createElement('span');b.textContent=m.text;const meta=document.createElement('span');meta.className='msg-meta';meta.textContent=fmtTime(m.ts)+(m.me?' '+(m.status==='delivered'?'✓✓':m.status==='sent'?'✓':''):'');div.appendChild(b);div.appendChild(meta);return div}
async function appendMessage(peerId,m){await dbPutMsg({...m,peerId});if(currentPeer===peerId){const box=$('messages');const seps=box.querySelectorAll('.date-sep');const lastSep=seps.length?seps[seps.length-1].textContent:null;const d=fmtDate(m.ts);if(d!==lastSep){const s=document.createElement('div');s.className='date-sep';s.textContent=d;box.appendChild(s)}box.appendChild(msgEl(m));box.scrollTop=box.scrollHeight}}
async function reloadCurrentMessages(){if(!currentPeer)return;const msgs=await dbGetMsgs(currentPeer);renderMessages(msgs)}
function showTyping(){if(typingEl)return;typingEl=document.createElement('div');typingEl.className='typing';typingEl.innerHTML='<span></span><span></span><span></span>';$('messages').appendChild(typingEl);$('messages').scrollTop=$('messages').scrollHeight}
function hideTyping(){if(typingEl&&typingEl.parentNode)typingEl.parentNode.removeChild(typingEl);typingEl=null}

function ensureChat(peerId,data){if(!chats[peerId])chats[peerId]={peerId,name:data.name||'',nickname:data.nickname||'',avatar:data.avatar||null,online:false,lastMsg:'',lastTs:0,unread:0,accepted:false};else{if(data.name)chats[peerId].name=data.name;if(data.nickname)chats[peerId].nickname=data.nickname;if(data.avatar)chats[peerId].avatar=data.avatar}return chats[peerId]}
function acceptRequest(peerId){const r=requests.find(x=>x.peerId===peerId);if(!r)return;requests=requests.filter(x=>x.peerId!==peerId);const c=ensureChat(peerId,{name:r.name,nickname:r.nickname,avatar:r.avatar});c.accepted=true;c.online=!!(conns[peerId]&&conns[peerId].open);saveMeta();renderChatsList();try{conns[peerId]&&conns[peerId].open&&conns[peerId].send({type:'accepted'})}catch{}flushOutbox()}
function declineRequest(peerId){requests=requests.filter(x=>x.peerId!==peerId);saveMeta();renderChatsList();try{conns[peerId]&&conns[peerId].open&&conns[peerId].send({type:'declined'})}catch{}}

function attachConn(c,incoming){
  const peerId=c.peer;conns[peerId]=c;
  if(reconnectTimers[peerId]){clearTimeout(reconnectTimers[peerId]);delete reconnectTimers[peerId]}
  c.on('open',()=>{
    try{c.send({type:'profile',name:myProfile.name,nickname:myProfile.nickname,avatar:myProfile.avatar,id:myId})}catch{}
    let chat=chats[peerId];
    if(incoming&&!chat){chat=ensureChat(peerId,{});if(!requests.find(r=>r.peerId===peerId)){requests.push({peerId,name:chat.name,nickname:chat.nickname,avatar:chat.avatar,ts:now()});saveMeta()}renderChatsList();return}
    if(!chat){chat=ensureChat(peerId,{});chat.accepted=true}
    else if(!chat.accepted){if(!requests.find(r=>r.peerId===peerId)){requests.push({peerId,name:chat.name,nickname:chat.nickname,avatar:chat.avatar,ts:now(),outgoing:true});saveMeta()}renderChatsList();return}
    chat.online=true;saveMeta();
    if(currentPeer===peerId){$('chatSub').textContent='в сети';updateComposer()}
    renderChatsList();flushOutbox();
  });
  c.on('data',async d=>{
    if(!d||typeof d!=='object')return;
    if(d.type==='profile'){const cht=ensureChat(peerId,d);saveMeta();if(currentPeer===peerId)$('chatName').textContent=cht.name||cht.nickname||peerId;renderChatsList()}
    else if(d.type==='msg'){
      const cht=ensureChat(peerId,{});cht.lastMsg=d.text;cht.lastTs=d.ts||now();
      if(currentPeer!==peerId)cht.unread=(cht.unread||0)+1;
      const m={id:d.id||uid(),text:d.text,me:false,ts:d.ts||now(),status:'delivered'};
      await dbPutMsg({...m,peerId});if(currentPeer===peerId)await appendMessage(peerId,m);
      try{c.send({type:'ack',id:m.id})}catch{}
      renderChatsList();saveMeta();
    }
    else if(d.type==='typing'){if(currentPeer===peerId){d.value?showTyping():hideTyping()}}
    else if(d.type==='ack'){if(!db)return;const tx=db.transaction(STORE_MSGS,'readwrite');const store=tx.objectStore(STORE_MSGS);const req=store.get(peerId+'|'+d.id);req.onsuccess=()=>{if(req.result&&req.result.status!=='delivered'){req.result.status='delivered';store.put(req.result);if(currentPeer===peerId)reloadCurrentMessages()}}}
    else if(d.type==='accepted'){const cht=ensureChat(peerId,{});cht.accepted=true;saveMeta();renderChatsList();if(currentPeer===peerId)updateComposer()}
    else if(d.type==='declined'){const cht=ensureChat(peerId,{});cht.accepted=false;saveMeta();renderChatsList()}
  });
  c.on('close',()=>{
    const cht=chats[peerId];if(cht){cht.online=false;saveMeta()}
    if(currentPeer===peerId){$('chatSub').textContent='офлайн';updateComposer()}
    renderChatsList();
    tryAutoReconnect(peerId);
  });
  c.on('error',()=>{});
}

function tryAutoReconnect(peerId){
  if(!peer||peer.destroyed||peer.disconnected)return;
  if(reconnectTimers[peerId])return;
  const c=chats[peerId];if(!c||!c.accepted)return;
  reconnectTimers[peerId]=setTimeout(()=>{
    delete reconnectTimers[peerId];
    if(conns[peerId]&&conns[peerId].open)return;
    try{const cn=peer.connect(peerId,{reliable:true,serialization:'json'});attachConn(cn,false)}catch{}
  },2500);
}

function loadOutbox(){outbox=load(LS_OUTBOX,[])}
function saveOutbox(){save(LS_OUTBOX,outbox)}
function queueMessage(peerId,id,text,ts){outbox.push({peerId,id,text,ts});saveOutbox()}
function flushOutbox(){if(!outbox.length)return;const remaining=[];outbox.forEach(o=>{const c=conns[o.peerId];if(c&&c.open&&chats[o.peerId]&&chats[o.peerId].accepted){try{c.send({type:'msg',id:o.id,text:o.text,ts:o.ts})}catch{remaining.push(o);return}}else remaining.push(o)});outbox=remaining;saveOutbox()}

function connectTo(peerId){
  if(!peerReady){alert('Модуль связи ещё не загрузился. Подождите...');return}
  if(!peer||peer.disconnected){alert('Нет соединения с сервером');return}
  if(peerId===myId){alert('Это ваш ID');return}
  if(conns[peerId]&&conns[peerId].open){openChat(peerId);return}
  let c;try{c=peer.connect(peerId,{reliable:true,serialization:'json'})}catch(e){alert('Ошибка: '+e.message);return}
  attachConn(c,false);
  const cht=ensureChat(peerId,{});cht.accepted=true;saveMeta();
  openChat(peerId);
}

$('chatForm').addEventListener('submit',async e=>{
  e.preventDefault();const t=$('msgInput').value.trim();if(!t||!currentPeer)return;
  const c=conns[currentPeer];
  const m={id:uid(),text:t,me:true,ts:now(),status:(c&&c.open)?'sent':'pending'};
  const cht=chats[currentPeer];cht.lastMsg=t;cht.lastTs=m.ts;saveMeta();
  await dbPutMsg({...m,peerId:currentPeer});await appendMessage(currentPeer,m);
  if(c&&c.open){try{c.send({type:'msg',id:m.id,text:t,ts:m.ts})}catch{queueMessage(currentPeer,m.id,t,m.ts)}}else queueMessage(currentPeer,m.id,t,m.ts);
  $('msgInput').value='';
  try{c&&c.open&&c.send({type:'typing',value:false})}catch{}
  renderChatsList();
});

$('msgInput').addEventListener('input',()=>{const c=conns[currentPeer];if(!c||!c.open)return;try{c.send({type:'typing',value:true})}catch{}clearTimeout(typingTimer);typingTimer=setTimeout(()=>{try{c.send({type:'typing',value:false})}catch{}},1500)});

$('backBtn').addEventListener('click',()=>{currentPeer=null;hideTyping();showScreen('chats')});
$('profileBtn').addEventListener('click',()=>showScreen('profile'));
$('newChatFab').addEventListener('click',()=>{$('peerIdInput').value='';$('newChatModal').classList.remove('hidden');$('peerIdInput').focus()});
$('cancelNewChat').addEventListener('click',()=>$('newChatModal').classList.add('hidden'));
$('startChatBtn').addEventListener('click',()=>{const raw=$('peerIdInput').value.trim().toUpperCase();if(!/^FK-[A-Z2-9]{5}$/.test(raw)){alert('Неверный формат ID. Пример: FK-A7X3Q');return}$('newChatModal').classList.add('hidden');connectTo(raw)});
$('peerIdInput').addEventListener('input',()=>{let v=$('peerIdInput').value.toUpperCase().replace(/[^A-Z0-9-]/g,'');if(!v.startsWith('FK-')){const d=v.replace(/^FK-?/,'').replace(/[^A-Z2-9]/g,'').slice(0,5);if(d.length)v='FK-'+d}else v='FK-'+v.slice(3).replace(/[^A-Z2-9]/g,'').slice(0,5);if($('peerIdInput').value!==v)$('peerIdInput').value=v});

$('pickAvatarBtn').addEventListener('click',()=>$('avatarFile').click());
$('removeAvatarBtn').addEventListener('click',()=>{myProfile.avatar=null;saveMeta();renderProfileScreen();broadcastProfile()});
$('avatarFile').addEventListener('change',e=>{const f=e.target.files[0];if(!f)return;const rd=new FileReader();rd.onload=ev=>{const img=new Image();img.onload=()=>{const size=240,c=document.createElement('canvas'),sc=Math.min(size/img.width,size/img.height,1);c.width=Math.round(img.width*sc);c.height=Math.round(img.height*sc);c.getContext('2d').drawImage(img,0,0,c.width,c.height);try{myProfile.avatar=c.toDataURL('image/jpeg',.78);saveMeta();renderProfileScreen();broadcastProfile()}catch{alert('Не удалось обработать изображение')}};img.src=ev.target.result};rd.readAsDataURL(f);e.target.value=''});
$('editProfileBtn').addEventListener('click',()=>{$('nameInput').value=myProfile.name||'';$('nickInput').value=myProfile.nickname||'';$('editProfileModal').classList.remove('hidden')});
$('cancelEditProfile').addEventListener('click',()=>$('editProfileModal').classList.add('hidden'));
$('saveProfileBtn').addEventListener('click',()=>{myProfile.name=($('nameInput').value.trim()||'Пользователь').slice(0,32);let nk=$('nickInput').value.trim().toLowerCase().replace(/[^a-z0-9_]/g,'').slice(0,24);if(!nk)nk='user'+Math.floor(1000+Math.random()*9000);myProfile.nickname=nk;saveMeta();renderProfileScreen();broadcastProfile();$('editProfileModal').classList.add('hidden')});
$('copyIdBtn').addEventListener('click',async()=>{try{await navigator.clipboard.writeText(myId)}catch{const ta=document.createElement('textarea');ta.value=myId;document.body.appendChild(ta);ta.select();try{document.execCommand('copy')}catch{}document.body.removeChild(ta)}const b=$('copyIdBtn');b.textContent='Скопировано';setTimeout(()=>b.textContent='Копировать',1200)});

function iceConfig(){return{iceServers:[{urls:'stun:stun.l.google.com:19302'},{urls:'stun:stun1.l.google.com:19302'},{urls:'stun:stun.cloudflare.com:3478'},{urls:'turn:openrelay.metered.ca:80',username:'openrelayproject',credential:'openrelayproject'},{urls:'turn:openrelay.metered.ca:443',username:'openrelayproject',credential:'openrelayproject'}],iceCandidatePoolSize:10}}

async function init(){
  loadProfile();chats=load(LS_CHATS,{});requests=load(LS_REQUESTS,[]);loadOutbox();
  try{await openDB()}catch(e){}
  showScreen('chats');renderProfileScreen();renderChatsList();
  if(typeof Peer==='undefined'){setStatus('error','Ошибка сети — нажмите',true);$('statusBadge').onclick=()=>location.reload();return}
  setStatus('wait','Подключение...');
  try{peer=new Peer(myId,{debug:1,config:iceConfig()})}catch(e){setStatus('error','Ошибка',true);$('statusBadge').onclick=()=>location.reload();return}
  peer.on('open',()=>{
    peerReady=true;setStatus('online','В сети');$('statusBadge').onclick=null;
    Object.values(chats).forEach(c=>{if(c.accepted&&!conns[c.peerId]){try{const cn=peer.connect(c.peerId,{reliable:true,serialization:'json'});attachConn(cn,false)}catch{}}});
  });
  peer.on('connection',c=>attachConn(c,true));
  peer.on('disconnected',()=>{setStatus('wait','Переподключение...');try{peer.reconnect()}catch{}});
  peer.on('error',e=>{const t=e&&e.type;if(t==='unavailable-id'){localStorage.removeItem(LS_PEER_ID);setTimeout(()=>location.reload(),800);return}if(t==='peer-unavailable'){setStatus('online','В сети');return}if(t==='network'||t==='server-error'||t==='socket-error'){setStatus('wait','Переподключение...');setTimeout(()=>{try{peer.reconnect()}catch{}},1500);return}setStatus('error','Ошибка',true);$('statusBadge').onclick=()=>location.reload()});
}
init();
})();