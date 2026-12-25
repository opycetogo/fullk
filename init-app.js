(function(){
'use strict';
const sb=window.FK?.sb||supabase.createClient(window.FK.SUPABASE_URL,window.FK.SUPABASE_KEY);

const LS_PEER_ID='fullk_peer_id_v3', LS_PROFILE='fullk_profile_v2', LS_CHATS='fullk_chats_v2', LS_REQUESTS='fullk_requests_v2';
const $=id=>document.getElementById(id);
// Theme preference is applied before the first full render to avoid a flash.
const THEME_KEY='fullk_theme_v1';
try{document.body.classList.toggle('light',localStorage.getItem(THEME_KEY)==='light')}catch{}
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const now=()=>Date.now();
const uuid=()=>crypto&&crypto.randomUUID?crypto.randomUUID():'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g,c=>{const r=Math.random()*16|0,v=c==='x'?r:(r&0x3|0x8);return v.toString(16)});
const fmtTime=ts=>{const d=new Date(ts);return String(d.getHours()).padStart(2,'0')+':'+String(d.getMinutes()).padStart(2,'0')};
const fmtDate=ts=>{const d=new Date(ts),t=new Date();const dd=new Date(t.getFullYear(),t.getMonth(),t.getDate()),td=new Date(d.getFullYear(),d.getMonth(),d.getDate());const diff=(dd-td)/86400000;return diff===0?'Сегодня':diff===1?'Вчера':d.toLocaleDateString('ru-RU',{day:'numeric',month:'short'})};
function load(k,d){try{const v=localStorage.getItem(k);return v?JSON.parse(v):d}catch{return d}}
function save(k,v){try{localStorage.setItem(k,JSON.stringify(v))}catch{}}

let peer=null,myId=null,peerReady=false,myProfile={name:'',nickname:'',avatar:null},chats={},requests=[],conns={},currentPeer=null,typingEl=null,typingTimer=null,channelPosts=[],channelMeta={title:'FULLK Канал',avatar:null},isChannelOwner=false;
let presenceMap={},presenceTimer=null,realtimeMsgs=null,realtimePresence=null,chatSearchQuery='';

function setStatus(st,txt){const b=$('statusBadge');$('statusDot').className='dot'+(st?' '+st:'');$('statusText').textContent=txt}
function saveMeta(){save(LS_CHATS,chats);save(LS_REQUESTS,requests);save(LS_PROFILE,myProfile)}

function loadProfile(){
  myProfile=load(LS_PROFILE,{name:'',nickname:'',avatar:null});
  if(!myProfile.name)myProfile.name='Пользователь';
  if(!myProfile.nickname)myProfile.nickname='user'+Math.floor(1000+Math.random()*9000);
  if(window.FK_PROFILE){
    if(window.FK_PROFILE.username) myProfile.nickname=window.FK_PROFILE.username;
    if(window.FK_PROFILE.display_name) myProfile.name=window.FK_PROFILE.display_name;
    if(window.FK_PROFILE.avatar) myProfile.avatar=window.FK_PROFILE.avatar;
  }
  myId=window.FK_MY_ID;
  myProfile.peerId=myId;
  save(LS_PROFILE,myProfile);
}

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
  if(name==='games')showGamePicker();
  if(name==='channel'){renderChannelHead();loadChannel();}
}
document.querySelectorAll('.bottom-nav button').forEach(b=>b.addEventListener('click',()=>showScreen(b.dataset.screen)));
const themeButton=$('themeBtn');
if(themeButton){
  const syncThemeLabel=()=>{themeButton.textContent=document.body.classList.contains('light')?'Включить тёмную тему':'Включить светлую тему'};
  syncThemeLabel();
  themeButton.addEventListener('click',()=>{
    const light=!document.body.classList.contains('light');
    document.body.classList.toggle('light',light);
    try{localStorage.setItem(THEME_KEY,light?'light':'dark')}catch{}
    const meta=document.querySelector('meta[name="theme-color"]');if(meta)meta.content=light?'#f5f7f2':'#070a08';
    syncThemeLabel();
  });
}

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
async function pingPresence(){try{await sb.from('user_presence').upsert({user_id:myId,last_seen:new Date().toISOString()})}catch{}}
async function startPresence(){
  try{const {data}=await sb.from('user_presence').select('*');(data||[]).forEach(row=>{presenceMap[row.user_id]=row});}catch{}
  pingPresence();
  renderChatsList();
  if(currentPeer)updateChatSub(currentPeer);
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
      item.onclick=()=>openChat(c.peerId);list.appendChild(item);
    });
  }
  if(!requests.length&&!accepted.length){
    const e=document.createElement('div');e.className='empty';
    e.innerHTML='Пока нет чатов.<br>Нажмите <b>+</b>, чтобы начать переписку по ID.';
    list.appendChild(e);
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
    item.appendChild(meta);item.onclick=()=>openChat(c.peerId);wrap.appendChild(item);
  });
  if(!wrap.children.length){const e=document.createElement('div');e.className='empty';e.innerHTML='Контактов пока нет.<br>Начните чат по ID через <b>+</b> в разделе «Чаты».';wrap.appendChild(e)}
}
$('contactsSearch').addEventListener('input',renderContacts);

function updateChatSub(peerId){const pr=presenceLabel(peerId);if(currentPeer===peerId)$('chatSub').textContent=pr.text}
function updateComposer(){const c=chats[currentPeer];const ok=c&&c.accepted;$('msgInput').disabled=!ok;$('sendBtn').disabled=!ok}
async function openChat(peerId){
  currentPeer=peerId;const c=chats[peerId];if(!c)return;c.unread=0;saveMeta();
  showScreen('chat');
  $('chatName').textContent=c.name||c.nickname||c.peerId;
  $('chatSub').textContent=presenceLabel(peerId).text;
  const av=$('chatAvatar');av.innerHTML='';
  if(c.avatar){const i=document.createElement('img');i.src=c.avatar;av.appendChild(i)}else av.textContent=(c.name||c.nickname||'?').slice(0,1).toUpperCase();
  const msgs=load('fullk_msgs_'+peerId,[]);
  chatSearchQuery='';$('chatSearchInput').value='';$('chatSearchWrap').classList.add('hidden');
  renderMessages(msgs);updateComposer();
  await loadHistoryFromSupabase(peerId);
}
function renderMessages(arr){
  const box=$('messages');box.innerHTML='';let lastDate=null;
  arr.filter(m=>!chatSearchQuery||String(m.text||'').toLocaleLowerCase().includes(chatSearchQuery)).forEach(m=>{const d=fmtDate(m.ts);if(d!==lastDate){const s=document.createElement('div');s.className='date-sep';s.textContent=d;box.appendChild(s);lastDate=d}box.appendChild(msgEl(m))});
  box.scrollTop=box.scrollHeight;
}
function msgEl(m){
  const div=document.createElement('div');
  div.className='msg '+(m.me?'me':'them')+(m.status==='pending'?' pending':'');
  const body=document.createElement('div');body.className='msg-body';body.textContent=m.text;
  const meta=document.createElement('div');meta.className='msg-meta';
  const time=document.createElement('span');time.className='msg-time';time.textContent=fmtTime(m.ts);
  meta.appendChild(time);
  if(m.me){
    const tick=document.createElement('span');tick.className='msg-tick';
    if(m.status==='delivered'){tick.textContent='✓✓';tick.classList.add('read')}
    else if(m.status==='sent')tick.textContent='✓';
    else tick.textContent='·';
    meta.appendChild(tick);
  }
  div.appendChild(body);div.appendChild(meta);return div;
}
function findMsgIndex(arr,cid){return arr.findIndex(x=>String(x.client_id)===String(cid))}
function appendMessage(peerId,m){
  const arr=load('fullk_msgs_'+peerId,[]);
  const idx=findMsgIndex(arr,m.client_id);
  if(idx>=0){arr[idx]={...arr[idx],...m,client_id:arr[idx].client_id};save('fullk_msgs_'+peerId,arr);if(currentPeer===peerId)renderMessages(arr);return}
  arr.push(m);save('fullk_msgs_'+peerId,arr);
  if(currentPeer===peerId){
    const box=$('messages');
    const el=msgEl(m);el.style.animation='bubbleIn .18s ease-out';
    box.appendChild(el);box.scrollTop=box.scrollHeight;
  }
}
async function loadHistoryFromSupabase(peerId){
  try{
    const {data}=await sb.from('messages').select('*').or(`and(sender_id.eq.${myId},receiver_id.eq.${peerId}),and(sender_id.eq.${peerId},receiver_id.eq.${myId})`).order('created_at',{ascending:true}).limit(200);
    if(!data)return;
    data.forEach(m=>{
      const local=load('fullk_msgs_'+peerId,[]);
      const has=local.find(x=>x.client_id===m.client_id||String(x.server_id)===String(m.id));
      if(has)return;
      if(m.sender_id!==myId) ensureChat(peerId,{name:m.sender_name||'',nickname:m.sender_name||'',avatar:m.sender_avatar||null});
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
      const existing=load('fullk_msgs_'+peerId,[]).some(x=>String(x.client_id)===String(d.client_id));
      cht.lastMsg=d.text;cht.lastTs=d.ts||now();
      if(!existing&&currentPeer!==peerId)cht.unread=(cht.unread||0)+1;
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
      const cht=ensureChat(m.sender_id,{name:m.sender_name||'',nickname:m.sender_name||'',avatar:m.sender_avatar||null});
      const cid=m.client_id||('srv-'+m.id);
      const existing=load('fullk_msgs_'+m.sender_id,[]).some(x=>String(x.client_id)===String(cid)||String(x.server_id)===String(m.id));
      cht.lastMsg=m.text;cht.lastTs=new Date(m.created_at).getTime();
      if(!existing&&currentPeer!==m.sender_id)cht.unread=(cht.unread||0)+1;
      appendMessage(m.sender_id,{client_id:cid,server_id:m.id,text:m.text,me:false,ts:cht.lastTs,status:'delivered'});
      if(m.client_id){try{sb.from('messages_ack').upsert({client_id:m.client_id,delivered_at:new Date().toISOString()},{onConflict:'client_id',ignoreDuplicates:true})}catch{}}
      renderChatsList();saveMeta();
    }).subscribe();
}

function subscribeAck(){
  sb.channel('ack-'+myId)
    .on('postgres_changes',{event:'INSERT',schema:'public',table:'messages_ack'},p=>{
      const a=p.new;if(!a||!a.client_id)return;
      Object.keys(chats).forEach(peerId=>{
        const arr=load('fullk_msgs_'+peerId,[]);
        const idx=findMsgIndex(arr,a.client_id);
        if(idx>=0&&arr[idx].status!=='delivered'){
          arr[idx].status='delivered';save('fullk_msgs_'+peerId,arr);
          if(currentPeer===peerId)renderMessages(arr);
        }
      });
    }).subscribe();
}

function subscribeTyping(){
  sb.channel('typing-'+myId)
    .on('postgres_changes',{event:'*',schema:'public',table:'typing_status'},p=>{
      const r=p.new;if(!r||r.to_id!==myId||r.user_id!==currentPeer)return;
      const until=new Date(r.typing_until).getTime();
      if(until>Date.now())showTyping();else hideTyping();
    }).subscribe();
}

$('chatForm').addEventListener('submit',async e=>{
  e.preventDefault();
  const t=$('msgInput').value.trim();if(!t||!currentPeer)return;
  const c=conns[currentPeer];
  const cid=uuid();
  const m={client_id:cid,text:t,me:true,ts:now(),status:(c&&c.open)?'sent':'pending'};
  const cht=chats[currentPeer];cht.lastMsg=t;cht.lastTs=m.ts;saveMeta();
  appendMessage(currentPeer,m);
  $('msgInput').value='';
  if(c&&c.open){try{c.send({type:'msg',client_id:cid,text:t,ts:m.ts})}catch{}}
  let ruid=null;
  try{const r=await sb.from('profiles').select('id').eq('peer_id',currentPeer).maybeSingle();ruid=r.data?.id||null;}catch{}
  sb.from('messages').upsert({
    client_id:cid,
    sender_id:myId,
    receiver_id:currentPeer,
    receiver_uid:ruid,
    text:t,
    sender_name:myProfile.name,
    sender_avatar:myProfile.avatar,
    sender_uid:window.FK_PROFILE.id
  },{onConflict:'client_id',ignoreDuplicates:true}).select('id').then(res=>{
    if(res.data&&res.data[0]){
      const arr=load('fullk_msgs_'+currentPeer,[]);const idx=findMsgIndex(arr,cid);
      if(idx>=0){arr[idx].server_id=res.data[0].id;save('fullk_msgs_'+currentPeer,arr)}
    }
  }).catch(()=>{});
  renderChatsList();
});

$('msgInput').addEventListener('input',()=>{
  const c=conns[currentPeer];
  if(c&&c.open){try{c.send({type:'typing',value:true})}catch{}}
  if(currentPeer){try{sb.from('typing_status').upsert({user_id:myId,to_id:currentPeer,typing_until:new Date(Date.now()+4000).toISOString()},{onConflict:'user_id,to_id'})}catch{}}
  clearTimeout(typingTimer);
  typingTimer=setTimeout(()=>{if(c&&c.open){try{c.send({type:'typing',value:false})}catch{}}},1500);
});

async function loadChannelMeta(){
  const {data}=await sb.from('channel_meta').select('*').eq('id',1).maybeSingle();
  if(data){channelMeta={title:data.title||'FULLK Канал',avatar:data.avatar||null};isChannelOwner=(data.owner_id===myId)}
  renderChannelHead();
}
function renderChannelHead(){
  $('channelTitle').textContent=channelMeta.title||'FULLK Канал';
  $('channelSub').textContent=isChannelOwner?'канал · вы админ':'канал';
  const av=$('channelAvatar');av.innerHTML='';
  if(channelMeta.avatar){const i=document.createElement('img');i.src=channelMeta.avatar;av.appendChild(i)}else av.textContent='📢';
  $('channelEditBtn').style.display=isChannelOwner?'flex':'none';
  $('channelForm').style.display=isChannelOwner?'flex':'none';
}
async function loadChannel(){
  await loadChannelMeta();
  const {data:posts}=await sb.from('channel_posts').select('*').order('created_at',{ascending:true}).limit(100);
  channelPosts=posts||[];
  const likes={},views={};
  if(channelPosts.length){
    const ids=channelPosts.map(p=>p.id);
    const {data:lks}=await sb.from('channel_likes').select('post_id,user_id').in('post_id',ids);
    const {data:vws}=await sb.from('channel_views').select('post_id,user_id').in('post_id',ids);
    (lks||[]).forEach(l=>{likes[l.post_id]=likes[l.post_id]||{count:0,liked:false};likes[l.post_id].count++;if(l.user_id===myId)likes[l.post_id].liked=true});
    (vws||[]).forEach(v=>{views[v.post_id]=(views[v.post_id]||0)+1});
  }
  renderChannelPosts(likes,views);
  if(channelPosts.length){await sb.from('channel_views').upsert(channelPosts.map(p=>({post_id:p.id,user_id:myId,user_uid:window.FK_PROFILE.id})),{onConflict:'post_id,user_id',ignoreDuplicates:true})}
}
function renderChannelPosts(likes,views){
  const box=$('channelMessages');box.innerHTML='';
  channelPosts.forEach(p=>{
    const div=document.createElement('div');div.className='chan-post';
    div.innerHTML=`<div class="chan-post-text">${esc(p.text)}</div>
      <div class="chan-post-meta">
        <button class="chan-like ${likes[p.id]&&likes[p.id].liked?'liked':''}">👍 ${likes[p.id]?likes[p.id].count:0}</button>
        <span class="chan-eye">👁 ${views[p.id]||0}</span>
        <button class="chan-share">📤</button>
        <span class="chan-post-time">${fmtTime(new Date(p.created_at).getTime())}</span>
      </div>`;
    div.querySelector('.chan-like').onclick=()=>toggleLike(p.id);
    div.querySelector('.chan-share').onclick=()=>shareText(p.text);
    box.appendChild(div);
  });
  box.scrollTop=box.scrollHeight;
}
async function toggleLike(postId){
  const {data}=await sb.from('channel_likes').select('id').eq('post_id',postId).eq('user_id',myId).maybeSingle();
  if(data)await sb.from('channel_likes').delete().eq('id',data.id);
  else await sb.from('channel_likes').insert({post_id:postId,user_id:myId,user_uid:window.FK_PROFILE.id});
  loadChannel();
}
function shareText(text){shareGeneric('FULLK',text,location.origin)}
async function shareGeneric(title,text,url){
  try{if(navigator.share){await navigator.share({title,text,url});return}}catch{}
  try{await navigator.clipboard.writeText(url?text+'\n'+url:text);alert('Скопировано')}catch{alert(text)}
}
$('channelForm').addEventListener('submit',async e=>{
  e.preventDefault();const t=$('channelInput').value.trim();if(!t||!isChannelOwner)return;
  await sb.from('channel_posts').insert({text:t,author_id:myId,author_uid:window.FK_PROFILE.id});
  $('channelInput').value='';loadChannel();
});
$('channelEditBtn').addEventListener('click',()=>{$('channelTitleInput').value=channelMeta.title||'';$('channelEditModal').classList.remove('hidden')});
$('cancelChannelEdit').addEventListener('click',()=>$('channelEditModal').classList.add('hidden'));
$('pickChannelAvatarBtn').addEventListener('click',()=>$('channelAvatarFile').click());
$('channelAvatarFile').addEventListener('change',e=>{
  const f=e.target.files[0];if(!f)return;const rd=new FileReader();
  rd.onload=ev=>{const img=new Image();img.onload=async()=>{
    const size=240,c=document.createElement('canvas'),sc=Math.min(size/img.width,size/img.height,1);
    c.width=Math.round(img.width*sc);c.height=Math.round(img.height*sc);
    c.getContext('2d').drawImage(img,0,0,c.width,c.height);
    const data=c.toDataURL('image/jpeg',.78);channelMeta.avatar=data;
    await sb.from('channel_meta').upsert({id:1,title:channelMeta.title,avatar:data,owner_id:myId,owner_uid:window.FK_PROFILE.id});
    renderChannelHead();
  };img.src=ev.target.result};rd.readAsDataURL(f);e.target.value='';
});
$('saveChannelBtn').addEventListener('click',async()=>{
  const title=$('channelTitleInput').value.trim()||'FULLK Канал';channelMeta.title=title;
  await sb.from('channel_meta').upsert({id:1,title,avatar:channelMeta.avatar||null,owner_id:myId,owner_uid:window.FK_PROFILE.id});
  $('channelEditModal').classList.add('hidden');renderChannelHead();renderChatsList();
});

$('chatSearchToggle').addEventListener('click',()=>{
  const wrap=$('chatSearchWrap');wrap.classList.toggle('hidden');
  if(!wrap.classList.contains('hidden'))$('chatSearchInput').focus();
  else{$('chatSearchInput').value='';chatSearchQuery='';renderMessages(load('fullk_msgs_'+currentPeer,[]));}
});
$('chatSearchInput').addEventListener('input',()=>{chatSearchQuery=$('chatSearchInput').value.trim().toLocaleLowerCase();renderMessages(load('fullk_msgs_'+currentPeer,[]));});
$('chatExportBtn').addEventListener('click',()=>{
  if(!currentPeer)return;
  const c=chats[currentPeer]||{},arr=load('fullk_msgs_'+currentPeer,[]);
  const lines=arr.map(m=>`[${new Date(m.ts).toLocaleString('ru-RU')}] ${m.me?'Я':(c.name||currentPeer)}: ${String(m.text||'').replace(/\r?\n/g,' ')}`);
  const blob=new Blob([lines.join('\n')],{type:'text/plain;charset=utf-8'}),url=URL.createObjectURL(blob),a=document.createElement('a');
  a.href=url;a.download=`FULLK-${currentPeer}-chat.txt`;document.body.appendChild(a);a.click();a.remove();URL.revokeObjectURL(url);
});
$('backBtn').addEventListener('click',()=>{currentPeer=null;chatSearchQuery='';hideTyping();showScreen('chats')});
$('newChatFab').addEventListener('click',()=>{$('peerIdInput').value='';$('newChatModal').classList.remove('hidden');$('peerIdInput').focus()});
$('cancelNewChat').addEventListener('click',()=>$('newChatModal').classList.add('hidden'));
$('startChatBtn').addEventListener('click',()=>{
  const raw=$('peerIdInput').value.trim().toUpperCase();
  if(!/^FK-[A-Z2-9]{5}$/.test(raw)){alert('Неверный формат ID');return}
  $('newChatModal').classList.add('hidden');connectTo(raw);
});
$('peerIdInput').addEventListener('input',()=>{
  let v=$('peerIdInput').value.toUpperCase().replace(/[^A-Z0-9-]/g,'');
  if(!v.startsWith('FK-')){const d=v.replace(/^FK-?/,'').replace(/[^A-Z2-9]/g,'').slice(0,5);if(d.length)v='FK-'+d}
  else v='FK-'+v.slice(3).replace(/[^A-Z2-9]/g,'').slice(0,5);
  if($('peerIdInput').value!==v)$('peerIdInput').value=v;
});

$('pickAvatarBtn').addEventListener('click',()=>$('avatarFile').click());
$('removeAvatarBtn').addEventListener('click',()=>{myProfile.avatar=null;saveMeta();renderProfileScreen();if(window.FK_PROFILE&&sb){sb.from('profiles').update({avatar:null}).eq('id',FK_PROFILE.id).then(()=>{})}});
$('avatarFile').addEventListener('change',e=>{
  const f=e.target.files[0];if(!f)return;const rd=new FileReader();
  rd.onload=ev=>{const img=new Image();img.onload=()=>{
    const size=240,c=document.createElement('canvas'),sc=Math.min(size/img.width,size/img.height,1);
    c.width=Math.round(img.width*sc);c.height=Math.round(img.height*sc);
    c.getContext('2d').drawImage(img,0,0,c.width,c.height);
    try{myProfile.avatar=c.toDataURL('image/jpeg',.78);saveMeta();renderProfileScreen();
      if(window.FK_PROFILE&&sb){sb.from('profiles').update({avatar:myProfile.avatar}).eq('id',FK_PROFILE.id).then(()=>{})}
    }catch{alert('Ошибка изображения')}
  };img.src=ev.target.result};rd.readAsDataURL(f);e.target.value='';
});
$('editProfileBtn').addEventListener('click',()=>{$('nameInput').value=myProfile.name||'';$('nickInput').value=myProfile.nickname||'';$('editProfileModal').classList.remove('hidden')});
$('cancelEditProfile').addEventListener('click',()=>$('editProfileModal').classList.add('hidden'));
$('saveProfileBtn').addEventListener('click',()=>{
  myProfile.name=($('nameInput').value.trim()||'Пользователь').slice(0,32);
  let nk=$('nickInput').value.trim().toLowerCase().replace(/[^a-z0-9_]/g,'').slice(0,24);
  if(!nk)nk='user'+Math.floor(1000+Math.random()*9000);
  if(nk==='admin'&&myId!=='FK-ADMIN'){alert('Ник @admin зарезервирован');return}
  myProfile.nickname=nk;saveMeta();renderProfileScreen();$('editProfileModal').classList.add('hidden');
  if(window.FK_PROFILE&&sb){
    sb.from('profiles').update({username:nk,display_name:myProfile.name,avatar:myProfile.avatar}).eq('id',FK_PROFILE.id).then(({error})=>{
      if(error)alert('Ник занят или ошибка: '+error.message);
    });
  }
});
$('copyIdBtn').addEventListener('click',async()=>{try{await navigator.clipboard.writeText(myId)}catch{}const b=$('copyIdBtn');b.textContent='Скопировано';setTimeout(()=>b.textContent='Копировать',1200)});
$('logoutBtn').addEventListener('click',async()=>{try{await sb.auth.signOut()}catch{}localStorage.removeItem('fullk_peer_id_v3');location.reload()});

/* ========== GAMES ========== */
function showGamePicker(){
  $('gamePicker').classList.remove('hidden');
  $('panel2048').classList.add('hidden');
  $('panelMemory').classList.add('hidden');
  $('panelTtt').classList.add('hidden');
}
function openGame(name){
  $('gamePicker').classList.add('hidden');
  $('panel2048').classList.toggle('hidden',name!=='2048');
  $('panelMemory').classList.toggle('hidden',name!=='memory');
  $('panelTtt').classList.toggle('hidden',name!=='ttt');
  if(name==='2048')init2048();
  if(name==='memory')initMemory();
  if(name==='ttt')initTtt();
}
document.querySelectorAll('.game-card').forEach(b=>b.addEventListener('click',()=>openGame(b.dataset.game)));
document.querySelectorAll('[data-back]').forEach(b=>b.addEventListener('click',showGamePicker));

const G_SIZE=4;
let G=Array.from({length:G_SIZE},()=>Array(G_SIZE).fill(0));
let G_BEST=Number(localStorage.getItem('fullk_2048_best')||0);
let G_SCORE=0,G_OVER=false;
const G_ICONS={2:'🎄',4:'🎁',8:'⛄',16:'❄️',32:'🎅',64:'🦌',128:'🎆',256:'🏆',512:'✨',1024:'🌟',2048:'👑'};

function init2048(){$('bestScore').textContent=G_BEST;if(!G.flat().some(v=>v))newGame();renderBoard()}
function newGame(){G=Array.from({length:G_SIZE},()=>Array(G_SIZE).fill(0));G_SCORE=0;G_OVER=false;$('gameOver').classList.add('hidden');addTile();addTile();renderBoard();updateScoreUI()}
function addTile(){const empty=[];for(let r=0;r<G_SIZE;r++)for(let c=0;c<G_SIZE;c++)if(!G[r][c])empty.push([r,c]);if(!empty.length)return;const [r,c]=empty[Math.floor(Math.random()*empty.length)];G[r][c]=Math.random()<0.9?2:4}
function renderBoard(){
  const b=$('board');
  if(b.children.length!==G_SIZE*G_SIZE){b.innerHTML='';for(let i=0;i<G_SIZE*G_SIZE;i++){const d=document.createElement('div');d.className='tile';b.appendChild(d)}}
  let i=0;
  for(let r=0;r<G_SIZE;r++)for(let c=0;c<G_SIZE;c++){
    const v=G[r][c];const d=b.children[i++];
    d.className='tile'+(v?' v'+Math.min(v,2048):'')+(v&&d.dataset.v!==String(v)?' pop':'');
    if(d.dataset.v!==String(v))d.textContent=v?G_ICONS[v]||v:'';
    d.dataset.v=String(v);
  }
}
function updateScoreUI(){$('finalScore').textContent=G_SCORE;if(G_SCORE>G_BEST){G_BEST=G_SCORE;localStorage.setItem('fullk_2048_best',G_BEST);$('bestScore').textContent=G_BEST}}
function slide(row){let a=row.filter(v=>v);for(let i=0;i<a.length-1;i++){if(a[i]===a[i+1]){a[i]*=2;G_SCORE+=a[i];a[i+1]=0}}a=a.filter(v=>v);while(a.length<G_SIZE)a.push(0);return a}
function move(dir){
  if(G_OVER||$('panel2048').classList.contains('hidden'))return;let moved=false;
  if(dir==='left'){for(let r=0;r<G_SIZE;r++){const old=[...G[r]];G[r]=slide(G[r]);if(String(old)!==String(G[r]))moved=true}}
  if(dir==='right'){for(let r=0;r<G_SIZE;r++){const old=[...G[r]];G[r]=slide([...G[r]].reverse()).reverse();if(String(old)!==String(G[r]))moved=true}}
  if(dir==='up'){for(let c=0;c<G_SIZE;c++){const old=G.map(r=>r[c]);const n=slide(old);n.forEach((v,r)=>G[r][c]=v);if(String(old)!==String(n))moved=true}}
  if(dir==='down'){for(let c=0;c<G_SIZE;c++){const old=G.map(r=>r[c]);const n=slide([...old].reverse()).reverse();n.forEach((v,r)=>G[r][c]=v);if(String(old)!==String(n))moved=true}}
  if(moved){addTile();renderBoard();updateScoreUI();if(!canMove()){G_OVER=true;$('gameOver').classList.remove('hidden')}}
}
function canMove(){for(let r=0;r<G_SIZE;r++)for(let c=0;c<G_SIZE;c++){if(!G[r][c])return true;if(c<G_SIZE-1&&G[r][c]===G[r][c+1])return true;if(r<G_SIZE-1&&G[r][c]===G[r+1][c])return true}return false}
let tx=0,ty=0;
$('board').addEventListener('touchstart',e=>{tx=e.touches[0].clientX;ty=e.touches[0].clientY},{passive:true});
$('board').addEventListener('touchend',e=>{
  if($('panel2048').classList.contains('hidden'))return;
  const dx=e.changedTouches[0].clientX-tx,dy=e.changedTouches[0].clientY-ty;
  if(Math.abs(dx)<30&&Math.abs(dy)<30)return;
  if(Math.abs(dx)>Math.abs(dy))move(dx>0?'right':'left');else move(dy>0?'down':'up');
},{passive:true});
document.addEventListener('keydown',e=>{
  if($('gamesScreen').classList.contains('hidden')||$('panel2048').classList.contains('hidden'))return;
  if(e.key==='ArrowLeft')move('left');if(e.key==='ArrowRight')move('right');
  if(e.key==='ArrowUp')move('up');if(e.key==='ArrowDown')move('down');
});
$('newGameBtn').addEventListener('click',newGame);
$('restartBtn').addEventListener('click',newGame);
function shareGame(){shareGeneric('FULLK 2048','Я набрал '+G_SCORE+' очков в Снежном 2048! 🎄',location.origin)}
$('shareScoreBtn').addEventListener('click',shareGame);
$('shareScoreBtn2').addEventListener('click',shareGame);

/* Memory */
const MEM_ICONS=['🎄','🎁','⛄','❄️','🎅','🦌','⭐','🔔'];
let memCards=[],memFlipped=[],memLock=false,memMoves=0,memMatched=0;
let MEM_BEST=localStorage.getItem('fullk_mem_best');
function initMemory(){
  const best=$('memBest');best.textContent=MEM_BEST||'—';
  memNew();
}
function memNew(){
  memMoves=0;memMatched=0;memFlipped=[];memLock=false;
  $('memMoves').textContent='0';$('memOver').classList.add('hidden');
  const deck=[...MEM_ICONS,...MEM_ICONS].sort(()=>Math.random()-0.5);
  memCards=deck.map((ic,i)=>({id:i,icon:ic,open:false,done:false}));
  renderMem();
}
function renderMem(){
  const board=$('memBoard');board.innerHTML='';
  memCards.forEach((c,i)=>{
    const el=document.createElement('button');
    el.type='button';
    el.className='mem-card'+(c.open||c.done?' open':'')+(c.done?' done':'');
    el.innerHTML='<span class="mem-front">?</span><span class="mem-back">'+c.icon+'</span>';
    el.onclick=()=>memFlip(i);
    board.appendChild(el);
  });
}
function memFlip(i){
  if(memLock)return;
  const c=memCards[i];
  if(c.open||c.done)return;
  c.open=true;memFlipped.push(i);renderMem();
  if(memFlipped.length<2)return;
  memMoves++;$('memMoves').textContent=String(memMoves);
  const [a,b]=memFlipped;
  if(memCards[a].icon===memCards[b].icon){
    memCards[a].done=memCards[b].done=true;memMatched+=2;memFlipped=[];
    if(memMatched===memCards.length){
      if(!MEM_BEST||memMoves<Number(MEM_BEST)){MEM_BEST=String(memMoves);localStorage.setItem('fullk_mem_best',MEM_BEST);$('memBest').textContent=MEM_BEST}
      $('memFinal').textContent=String(memMoves);$('memOver').classList.remove('hidden');
    }
  }else{
    memLock=true;
    setTimeout(()=>{memCards[a].open=memCards[b].open=false;memFlipped=[];memLock=false;renderMem()},520);
  }
}
$('memNew').addEventListener('click',memNew);
$('memRestart').addEventListener('click',memNew);

/* Tic-Tac-Toe vs bot */
let tttBoard=Array(9).fill(null),tttOver=false,tttTurn='X';
function initTtt(){tttNew()}
function tttNew(){tttBoard=Array(9).fill(null);tttOver=false;tttTurn='X';$('tttStatus').textContent='Твой ход · X';renderTtt()}
function renderTtt(){
  const board=$('tttBoard');board.innerHTML='';
  tttBoard.forEach((v,i)=>{
    const b=document.createElement('button');b.type='button';b.className='ttt-cell'+(v?' filled':'');
    b.textContent=v||'';
    b.onclick=()=>tttMove(i);
    board.appendChild(b);
  });
}
function tttWinner(bd){
  const lines=[[0,1,2],[3,4,5],[6,7,8],[0,3,6],[1,4,7],[2,5,8],[0,4,8],[2,4,6]];
  for(const [a,b,c] of lines){if(bd[a]&&bd[a]===bd[b]&&bd[a]===bd[c])return bd[a]}
  return bd.every(Boolean)?'draw':null;
}
function tttMove(i){
  if(tttOver||tttBoard[i]||tttTurn!=='X')return;
  tttBoard[i]='X';
  let w=tttWinner(tttBoard);
  if(w){tttFinish(w);renderTtt();return}
  tttTurn='O';$('tttStatus').textContent='Ход бота · O';renderTtt();
  setTimeout(()=>{
    const empty=tttBoard.map((v,idx)=>v?null:idx).filter(x=>x!==null);
    if(!empty.length)return;
    // simple: win if can, block if needed, else random
    let pick=null;
    for(const idx of empty){const t=[...tttBoard];t[idx]='O';if(tttWinner(t)==='O'){pick=idx;break}}
    if(pick===null){for(const idx of empty){const t=[...tttBoard];t[idx]='X';if(tttWinner(t)==='X'){pick=idx;break}}}
    if(pick===null)pick=empty[Math.floor(Math.random()*empty.length)];
    tttBoard[pick]='O';
    w=tttWinner(tttBoard);
    if(w)tttFinish(w);else{tttTurn='X';$('tttStatus').textContent='Твой ход · X'}
    renderTtt();
  },280);
}
function tttFinish(w){
  tttOver=true;
  if(w==='X')$('tttStatus').textContent='Победа! 🎉';
  else if(w==='O')$('tttStatus').textContent='Бот выиграл';
  else $('tttStatus').textContent='Ничья';
}
$('tttNew').addEventListener('click',tttNew);

function connectTo(peerId){
  if(!peerReady){alert('Подождите...');return}
  if(!peer||peer.disconnected){alert('Нет соединения');return}
  if(peerId===myId){alert('Это ваш ID');return}
  if(conns[peerId]&&conns[peerId].open){openChat(peerId);return}
  let c;try{c=peer.connect(peerId,{reliable:true,serialization:'json'})}catch(e){alert(e.message);return}
  attachConn(c,false);
  const cht=ensureChat(peerId,{});cht.accepted=true;saveMeta();
  openChat(peerId);
}

async function init(){
  loadProfile();
  chats=load(LS_CHATS,{});requests=load(LS_REQUESTS,[]);
  showScreen('chats');renderProfileScreen();renderChatsList();
  loadChannelMeta().then(renderChatsList);
  startPresence();subscribeMessages();subscribeAck();subscribeTyping();
  if(typeof Peer==='undefined'){setStatus('error','Нет сети');return}
  try{peer=new Peer(myId,{debug:1})}catch(e){setStatus('error','Ошибка');return}
  peer.on('open',()=>{peerReady=true;setStatus('online','В сети')});
  peer.on('connection',c=>attachConn(c,true));
  peer.on('error',()=>{});
  if('serviceWorker' in navigator){window.addEventListener('load',()=>{navigator.serviceWorker.register('/sw.js').catch(()=>{})})}
}

window.FK_BOOT=init;
})();
