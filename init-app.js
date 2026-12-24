(function(){
'use strict';
const SUPABASE_URL='https://geygdwovjihvbseetokx.supabase.co';
const SUPABASE_KEY='sb_publishable_OcjtWhAAvEihyh1NHva19Q_njFHWijp';
const sb=supabase.createClient(SUPABASE_URL,SUPABASE_KEY);

const LS_PEER_ID='fullk_peer_id_v3', LS_PROFILE='fullk_profile_v2', LS_CHATS='fullk_chats_v2', LS_REQUESTS='fullk_requests_v2';
const OLD_ID_KEYS=['fullk_peer_id_v2','fullk_peer_id_v4'];
const $=id=>document.getElementById(id);
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const now=()=>Date.now();
const uuid=()=>crypto&&crypto.randomUUID?crypto.randomUUID():'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g,c=>{const r=Math.random()*16|0,v=c==='x'?r:(r&0x3|0x8);return v.toString(16)});
const fmtTime=ts=>{const d=new Date(ts);return String(d.getHours()).padStart(2,'0')+':'+String(d.getMinutes()).padStart(2,'0')};
const fmtDate=ts=>{const d=new Date(ts),t=new Date();const dd=new Date(t.getFullYear(),t.getMonth(),t.getDate()),td=new Date(d.getFullYear(),d.getMonth(),d.getDate());const diff=(dd-td)/86400000;return diff===0?'Сегодня':diff===1?'Вчера':d.toLocaleDateString('ru-RU',{day:'numeric',month:'short'})};
function load(k,d){try{const v=localStorage.getItem(k);return v?JSON.parse(v):d}catch{return d}}
function save(k,v){try{localStorage.setItem(k,JSON.stringify(v))}catch{}}

let peer=null,myId=null,peerReady=false,myProfile={name:'',nickname:'',avatar:null},chats={},requests=[],conns={},currentPeer=null,typingEl=null,typingTimer=null,channelPosts=[],channelMeta={title:'FULLK Канал',avatar:null},isChannelOwner=false;
let presenceMap={},presenceTimer=null,realtimeMsgs=null,realtimePresence=null;

function setStatus(st,txt){const b=$('statusBadge');$('statusDot').className='dot'+(st?' '+st:'');$('statusText').textContent=txt}

function resolvePeerId(){
  let id=localStorage.getItem(LS_PEER_ID);
  if(id&&/^FK-[A-Z2-9]{5}$/.test(id))return id;
  for(const k of OLD_ID_KEYS){const v=localStorage.getItem(k);if(v&&/^FK-[A-Z2-9]{5}$/.test(v)){localStorage.setItem(LS_PEER_ID,v);return v}}
  const prof=load(LS_PROFILE,null);
  if(prof&&prof.peerId&&/^FK-[A-Z2-9]{5}$/.test(prof.peerId)){localStorage.setItem(LS_PEER_ID,prof.peerId);return prof.peerId}
  const c='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';let r='';for(let i=0;i<5;i++)r+=c[Math.floor(Math.random()*c.length)];
  id='FK-'+r;localStorage.setItem(LS_PEER_ID,id);return id;
}
function loadProfile(){
  myProfile=load(LS_PROFILE,{name:'',nickname:'',avatar:null});
  if(!myProfile.name)myProfile.name='Пользователь';
  if(!myProfile.nickname)myProfile.nickname='user'+Math.floor(1000+Math.random()*9000);
  myId=resolvePeerId();
  myProfile.peerId=myId;save(LS_PROFILE,myProfile);
}
function saveMeta(){save(LS_CHATS,chats);save(LS_REQUESTS,requests);save(LS_PROFILE,myProfile)}

function showScreen(name){
  ['chats','contacts','games','chat','profile','channel'].forEach(s=>{
    const el=$(s==='chat'?'chatView':s==='channel'?'channelScreen':s+'Screen');
    if(el)el.classList.toggle('hidden',s!==name);
  });
  $('backBtn').classList.toggle('show',name==='chat'||name==='channel');
  document.querySelectorAll('.bottom-nav button').forEach(b=>b.classList.toggle('active',b.dataset.screen===name));
  if(name==='profile')renderProfileScreen();
  if(name==='chats')renderChatsList();
  if(name==='contacts')renderContacts();
  if(name==='games')initGame();
  if(name==='channel'){renderChannelHead();loadChannel();}
}
document.querySelectorAll('.bottom-nav button').forEach(b=>b.addEventListener('click',()=>showScreen(b.dataset.screen)));

function renderProfileScreen(){
  const av=$('bigAvatar');av.innerHTML='';
  if(myProfile.avatar){const i=document.createElement('img');i.src=myProfile.avatar;av.appendChild(i)}else av.textContent=(myProfile.name||'?').slice(0,1).toUpperCase();
  $('pDisplayName').textContent=myProfile.name||'—';
  $('pUsername').textContent='@'+(myProfile.nickname||'—');
  $('pId').textContent=myId;
}
function avatarEl(name,avatar){const d=document.createElement('div');d.className='avatar';if(avatar){const i=document.createElement('img');i.src=avatar;d.appendChild(i)}else d.textContent=(name||'?').slice(0,1).toUpperCase();return d}

function presenceLabel(peerId){
  const p=presenceMap[peerId];
  if(!p||!p.last_seen)return {text:'офлайн',cls:'offline'};
  const diff=(Date.now()-new Date(p.last_seen).getTime())/1000;
  if(diff<35)return {text:'в сети',cls:'online'};
  if(diff<600)return {text:'был недавно',cls:'recently'};
  return {text:'офлайн',cls:'offline'};
}
async function pingPresence(){
  try{await sb.from('user_presence').upsert({user_id:myId,last_seen:new Date().toISOString()})}catch{}
}
function startPresence(){
  pingPresence();
  if(presenceTimer)clearInterval(presenceTimer);
  presenceTimer=setInterval(pingPresence,15000);
  if(realtimePresence)sb.removeChannel(realtimePresence);
  realtimePresence=sb.channel('presence-'+myId)
    .on('postgres_changes',{event:'*',schema:'public',table:'user_presence'},p=>{
      const row=p.new;if(!row)return;
      presenceMap[row.user_id]=row;
      renderChatsList();
      if(currentPeer&&chats[currentPeer])updateChatSub(currentPeer);
    }).subscribe();
}

function renderChatsList(){
  const list=$('chatsList');list.innerHTML='';
  const chItem=document.createElement('div');chItem.className='chat-item';
  const av=document.createElement('div');av.className='avatar';
  if(channelMeta.avatar){const i=document.createElement('img');i.src=channelMeta.avatar;av.appendChild(i)}else av.textContent='📢';
  const meta=document.createElement('div');meta.className='chat-meta';
  meta.innerHTML=`<div class="chat-name">${esc(channelMeta.title)}</div><div class="chat-sub">${esc(channelPosts[0]?channelPosts[0].text.slice(0,40):'Канал')}</div>`;
  const right=document.createElement('div');right.className='chat-right';
  right.innerHTML=`<div class="chat-time">${channelPosts[0]?fmtTime(new Date(channelPosts[0].created_at).getTime()):''}</div>`;
  chItem.appendChild(av);chItem.appendChild(meta);chItem.appendChild(right);
  chItem.onclick=()=>showScreen('channel');
  list.appendChild(chItem);

  if(requests.length){
    const t=document.createElement('div');t.className='list-section-title';t.textContent='Заявки ('+requests.length+')';list.appendChild(t);
    requests.forEach(r=>{
      const item=document.createElement('div');item.className='req-item';item.appendChild(avatarEl(r.name||r.nickname,r.avatar));
      const meta=document.createElement('div');meta.className='chat-meta';
      meta.innerHTML=`<div class="chat-name">${esc(r.name||r.nickname||r.peerId)}</div><div class="chat-sub">${esc(r.nickname?'@'+r.nickname:r.peerId)}</div>`;
      const act=document.createElement('div');act.className='req-actions';
      const a=document.createElement('button');a.className='accept';a.textContent='Принять';a.onclick=()=>acceptRequest(r.peerId);
      const d=document.createElement('button');d.className='decline';d.textContent='✕';d.onclick=()=>declineRequest(r.peerId);
      act.appendChild(a);act.appendChild(d);item.appendChild(meta);item.appendChild(act);list.appendChild(item);
    });
  }
  const accepted=Object.values(chats).filter(c=>c.accepted).sort((a,b)=>(b.lastTs||0)-(a.lastTs||0));
  if(accepted.length){
    const t=document.createElement('div');t.className='list-section-title';t.textContent='Чаты';list.appendChild(t);
    accepted.forEach(c=>{
      const item=document.createElement('div');item.className='chat-item';
      const av=avatarEl(c.name||c.nickname,c.avatar);
      const pr=presenceLabel(c.peerId);
      const p=document.createElement('div');p.className='presence '+pr.cls;av.appendChild(p);
      const meta=document.createElement('div');meta.className='chat-meta';
      meta.innerHTML=`<div class="chat-name">${esc(c.name||c.nickname||c.peerId)}</div><div class="chat-sub">${esc(c.lastMsg||pr.text)}</div>`;
      const right=document.createElement('div');right.className='chat-right';
      right.innerHTML=`<div class="chat-time">${c.lastTs?fmtTime(c.lastTs):''}</div>`;
      if(c.unread){const u=document.createElement('div');u.className='unread';u.textContent=c.unread>99?'99+':c.unread;right.appendChild(u)}
      item.appendChild(av);item.appendChild(meta);item.appendChild(right);
      item.onclick=()=>openChat(c.peerId);
      list.appendChild(item);
    });
  }
}

function renderContacts(){
  const wrap=$('contactsList');wrap.innerHTML='';
  const q=($('contactsSearch').value||'').toLowerCase();
  Object.values(chats).filter(c=>c.accepted).forEach(c=>{
    const name=(c.name||c.nickname||c.peerId).toLowerCase();
    if(q&&!name.includes(q)&&!c.peerId.toLowerCase().includes(q))return;
    const item=document.createElement('div');item.className='contact-item';
    item.appendChild(avatarEl(c.name||c.nickname,c.avatar));
    const meta=document.createElement('div');meta.className='chat-meta';
    meta.innerHTML=`<div class="name">${esc(c.name||c.nickname||c.peerId)}</div><div class="id">${esc(c.peerId)}</div>`;
    item.appendChild(meta);
    item.onclick=()=>openChat(c.peerId);
    wrap.appendChild(item);
  });
  if(!wrap.children.length){const e=document.createElement('div');e.className='empty';e.innerHTML='Контактов пока нет.<br>Начните чат по ID через <b>+</b> в разделе «Чаты».';wrap.appendChild(e)}
}
$('contactsSearch').addEventListener('input',renderContacts);

function updateChatSub(peerId){
  const pr=presenceLabel(peerId);
  const c=chats[peerId];
  if(currentPeer===peerId)$('chatSub').textContent=c&&c.online?'в сети':pr.text;
}
function updateComposer(){const c=chats[currentPeer];const ok=c&&c.accepted;$('msgInput').disabled=!ok;$('sendBtn').disabled=!ok}
async function openChat(peerId){
  currentPeer=peerId;const c=chats[peerId];if(!c)return;c.unread=0;saveMeta();
  showScreen('chat');
  $('chatName').textContent=c.name||c.nickname||c.peerId;
  $('chatSub').textContent=presenceLabel(peerId).text;
  const av=$('chatAvatar');av.innerHTML='';
  if(c.avatar){const i=document.createElement('img');i.src=c.avatar;av.appendChild(i)}else av.textContent=(c.name||c.nickname||'?').slice(0,1).toUpperCase();
  const msgs=load('fullk_msgs_'+peerId,[]);
  renderMessages(msgs);updateComposer();
  await loadHistoryFromSupabase(peerId);
}
function renderMessages(arr){
  const box=$('messages');box.innerHTML='';let lastDate=null;
  arr.forEach(m=>{
    const d=fmtDate(m.ts);if(d!==lastDate){const s=document.createElement('div');s.className='date-sep';s.textContent=d;box.appendChild(s);lastDate=d}
    box.appendChild(msgEl(m));
  });
  box.scrollTop=box.scrollHeight;
}
function msgEl(m){
  const div=document.createElement('div');div.className='msg '+(m.me?'me':'them')+(m.status==='pending'?' pending':'');
  const b=document.createElement('span');b.textContent=m.text;
  const meta=document.createElement('span');meta.className='msg-meta';
  meta.textContent=fmtTime(m.ts)+(m.me?' '+(m.status==='delivered'?'✓✓':m.status==='sent'?'✓':''):'');
  div.appendChild(b);div.appendChild(meta);return div;
}
function findMsgIndex(arr,cid){return arr.findIndex(x=>String(x.client_id)===String(cid))}
function appendMessage(peerId,m){
  const arr=load('fullk_msgs_'+peerId,[]);
  const idx=findMsgIndex(arr,m.client_id);
  if(idx>=0){arr[idx]={...arr[idx],...m,client_id:arr[idx].client_id};save('fullk_msgs_'+peerId,arr);if(currentPeer===peerId)renderMessages(arr);return}
  arr.push(m);save('fullk_msgs_'+peerId,arr);
  if(currentPeer===peerId){const box=$('messages');box.appendChild(msgEl(m));box.scrollTop=box.scrollHeight}
}
async function loadHistoryFromSupabase(peerId){
  try{
    const {data}=await sb.from('messages').select('*').or(`and(sender_id.eq.${myId},receiver_id.eq.${peerId}),and(sender_id.eq.${peerId},receiver_id.eq.${myId})`).order('created_at',{ascending:true}).limit(200);
    if(!data)return;
    data.forEach(m=>{
      const local=load('fullk_msgs_'+peerId,[]);
      const has=local.find(x=>x.client_id===m.client_id||String(x.server_id)===String(m.id));
      if(has)return;
      appendMessage(peerId,{client_id:m.client_id||('srv-'+m.id),text:m.text,me:m.sender_id===myId,ts:new Date(m.created_at).getTime(),status:'delivered'});
    });
  }catch{}
}
function showTyping(){if(typingEl)return;typingEl=document.createElement('div');typingEl.className='typing';typingEl.innerHTML='<span></span><span></span><span></span>';$('messages').appendChild(typingEl);$('messages').scrollTop=$('messages').scrollHeight}
function hideTyping(){if(typingEl&&typingEl.parentNode)typingEl.parentNode.removeChild(typingEl);typingEl=null}
function ensureChat(peerId,data){
  if(!chats[peerId])chats[peerId]={peerId,name:data.name||'',nickname:data.nickname||'',avatar:data.avatar||null,online:false,lastMsg:'',lastTs:0,unread:0,accepted:false};
  else{if(data.name)chats[peerId].name=data.name;if(data.nickname)chats[peerId].nickname=data.nickname;if(data.avatar)chats[peerId].avatar=data.avatar}
  return chats[peerId];
}
function acceptRequest(peerId){
  const r=requests.find(x=>x.peerId===peerId);if(!r)return;
  requests=requests.filter(x=>x.peerId!==peerId);
  const c=ensureChat(peerId,{name:r.name,nickname:r.nickname,avatar:r.avatar});
  c.accepted=true;c.online=!!(conns[peerId]&&conns[peerId].open);
  saveMeta();renderChatsList();
  try{conns[peerId]&&conns[peerId].open&&conns[peerId].send({type:'accepted'})}catch{}
}
function declineRequest(peerId){
  requests=requests.filter(x=>x.peerId!==peerId);saveMeta();renderChatsList();
  try{conns[peerId]&&conns[peerId].open&&conns[peerId].send({type:'declined'})}catch{}
}

function attachConn(c,incoming){
  const peerId=c.peer;conns[peerId]=c;
  c.on('open',()=>{
    try{c.send({type:'profile',name:myProfile.name,nickname:myProfile.nickname,avatar:myProfile.avatar,id:myId})}catch{}
    let chat=chats[peerId];
    if(incoming&&!chat){
      chat=ensureChat(peerId,{});
      if(!requests.find(r=>r.peerId===peerId)){requests.push({peerId,name:chat.name,nickname:chat.nickname,avatar:chat.avatar,ts:now()});saveMeta()}
      renderChatsList();return;
    }
    if(!chat){chat=ensureChat(peerId,{});chat.accepted=true}
    chat.online=true;saveMeta();
    if(currentPeer===peerId){$('chatSub').textContent='в сети';updateComposer()}
    renderChatsList();
  });
  c.on('data',d=>{
    if(!d||typeof d!=='object')return;
    if(d.type==='profile'){ensureChat(peerId,d);saveMeta();renderChatsList()}
    else if(d.type==='msg'){
      const cht=ensureChat(peerId,{});
      cht.lastMsg=d.text;cht.lastTs=d.ts||now();
      if(currentPeer!==peerId)cht.unread=(cht.unread||0)+1;
      appendMessage(peerId,{client_id:d.client_id,text:d.text,me:false,ts:d.ts||now(),status:'delivered'});
      try{c.send({type:'ack',client_id:d.client_id})}catch{}
      renderChatsList();saveMeta();
    }
    else if(d.type==='typing'){if(currentPeer===peerId){d.value?showTyping():hideTyping()}}
    else if(d.type==='ack'){
      const arr=load('fullk_msgs_'+peerId,[]);
      const idx=findMsgIndex(arr,d.client_id);
      if(idx>=0&&arr[idx].status!=='delivered'){arr[idx].status='delivered';save('fullk_msgs_'+peerId,arr);if(currentPeer===peerId)renderMessages(arr)}
    }
    else if(d.type==='accepted'){const cht=ensureChat(peerId,{});cht.accepted=true;saveMeta();renderChatsList();if(currentPeer===peerId)updateComposer()}
    else if(d.type==='declined'){const cht=ensureChat(peerId,{});cht.accepted=false;saveMeta();renderChatsList()}
  });
  c.on('close',()=>{const cht=chats[peerId];if(cht){cht.online=false;saveMeta()}if(currentPeer===peerId){$('chatSub').textContent=presenceLabel(peerId).text;updateComposer()}renderChatsList()});
  c.on('error',()=>{});
}

function subscribeMessages(){
  if(realtimeMsgs)return;
  realtimeMsgs=sb.channel('msgs-all-'+myId)
    .on('postgres_changes',{event:'INSERT',schema:'public',table:'messages'},p=>{
      const m=p.new;if(!m||m.sender_id===myId)return;
      if(m.receiver_id!==myId)return;
      const cht=ensureChat(m.sender_id,{});
      cht.lastMsg=m.text;cht.lastTs=new Date(m.created_at).getTime();
      if(currentPeer!==m.sender_id)cht.unread=(cht.unread||0)+1;
      appendMessage(m.sender_id,{client_id:m.client_id||('srv-'+m.id),text:m.text,me:false,ts:cht.lastTs,status:'delivered'});
      renderChatsList();saveMeta();
    }).subscribe();
}