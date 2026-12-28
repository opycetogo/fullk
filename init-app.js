(function(){
'use strict';

const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const now = () => Date.now();
const uuid = () => crypto && crypto.randomUUID
  ? crypto.randomUUID()
  : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g,c=>{
      const r = Math.random()*16|0, v = c==='x'?r:(r&0x3|0x8);
      return v.toString(16);
    });
const fmtTime = ts => { const d = new Date(ts); return String(d.getHours()).padStart(2,'0')+':'+String(d.getMinutes()).padStart(2,'0'); };
const fmtDate = ts => {
  const d = new Date(ts), t = new Date();
  const dd = new Date(t.getFullYear(),t.getMonth(),t.getDate());
  const td = new Date(d.getFullYear(),d.getMonth(),d.getDate());
  const diff = (dd-td)/86400000;
  return diff===0 ? 'Сегодня' : diff===1 ? 'Вчера' : d.toLocaleDateString('ru-RU',{day:'numeric',month:'short'});
};

const LS_PROFILE = 'fullk_profile_v3';
const LS_CHATS   = 'fullk_chats_v3';
const LS_REQUESTS= 'fullk_requests_v3';
const LS_THEME   = 'fullk_theme';
const LS_LANG    = 'fullk_lang';

function load(k,d){ try{ const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; }catch{ return d; } }
function save(k,v){ try{ localStorage.setItem(k, JSON.stringify(v)); }catch{} }

let sb = null;
let myId = null, myProfile = {}, userId = null;
let chats = {}, requests = [], conns = {}, currentPeer = null;
let typingEl = null, typingTimer = null;
let channelPosts = [], channelMeta = {title:'FULLK Канал', avatar:null}, isChannelOwner = false;
let presenceMap = {}, presenceTimer = null;
let realtimeMsgs = null, realtimePresence = null, realtimeAck = null, realtimeTyping = null, realtimePublic = null, realtimeChannel = null, realtimeReactions = null;
let publicMessages = [];
let channelComments = {};
let lastChatSearch = '';
let currentLang = 'ru';

function t(ru, en){ return currentLang === 'en' ? en : ru; }

function setStatus(st, txt){
  const b = $('statusBadge'), d = $('statusDot'), s = $('statusText');
  if (d) d.className = 'dot' + (st ? ' ' + st : '');
  if (s) s.textContent = txt;
}

function saveMeta(){
  save(LS_CHATS, chats);
  save(LS_REQUESTS, requests);
  save(LS_PROFILE, myProfile);
}

function loadProfile(){
  myProfile = load(LS_PROFILE, {name:'', nickname:'', avatar:null});
  if (!myProfile.name) myProfile.name = 'Пользователь';
  if (!myProfile.nickname) myProfile.nickname = 'user' + Math.floor(1000 + Math.random()*9000);
  if (window.FK_PROFILE){
    if (window.FK_PROFILE.username) myProfile.nickname = window.FK_PROFILE.username;
    if (window.FK_PROFILE.display_name) myProfile.name = window.FK_PROFILE.display_name;
    if (window.FK_PROFILE.avatar) myProfile.avatar = window.FK_PROFILE.avatar;
    myProfile.invites = window.FK_PROFILE.invites || 0;
    myProfile.is_admin = !!window.FK_PROFILE.is_admin;
  }
  myId = window.FK_MY_ID;
  userId = window.FK_PROFILE && window.FK_PROFILE.id;
  myProfile.peerId = myId;
  save(LS_PROFILE, myProfile);
}

/* ================= ТЕМА ================= */
function applyTheme(theme){
  const t = theme || localStorage.getItem(LS_THEME) || 'dark';
  document.body.dataset.theme = t;
  const top = $('themeBtnTop');
  if (top) top.textContent = t === 'light' ? '☀️' : '🌙';
  const sel = $('themeSelect');
  if (sel) sel.value = t;
}
function toggleTheme(){
  const cur = localStorage.getItem(LS_THEME) || 'dark';
  const next = cur === 'light' ? 'dark' : 'light';
  localStorage.setItem(LS_THEME, next);
  applyTheme(next);
}

/* ================= ЭКРАНЫ ================= */
function showScreen(name){
  ['chats','public','games','chat','profile','channel'].forEach(s=>{
    const el = $(s==='chat' ? 'chatView' : s==='channel' ? 'channelScreen' : s+'Screen');
    if (el) el.classList.toggle('hidden', s !== name);
  });
  const back = $('backBtn');
  if (back) back.classList.toggle('show', name==='chat' || name==='channel');
  document.querySelectorAll('.bottom-nav button').forEach(b=>{
    b.classList.toggle('active', b.dataset.screen === name);
  });
  if (name==='profile') renderProfileScreen();
  if (name==='chats') renderChatsList();
  if (name==='games') initGame();
  if (name==='public') loadPublicChat();
  if (name==='channel'){ renderChannelHead(); loadChannel(); }
}

/* ================= ПРОФИЛЬ ================= */
function renderProfileScreen(){
  const av = $('bigAvatar');
  if (av){
    av.innerHTML = '';
    if (myProfile.avatar){ const i = document.createElement('img'); i.src = myProfile.avatar; av.appendChild(i); }
    else av.textContent = (myProfile.name||'?').slice(0,1).toUpperCase();
  }
  const dn = $('pDisplayName'); if (dn) dn.textContent = myProfile.name || '—';
  const un = $('pUsername'); if (un) un.textContent = '@' + (myProfile.nickname || '—');
  const pid = $('pId'); if (pid) pid.textContent = myId || 'FK-XXXXX';
  const refCount = $('refCount'); if (refCount) refCount.textContent = String(myProfile.invites || 0);
  updateRefBar();
}

function updateRefBar(){
  const invites = myProfile.invites || 0;
  const tiers = window.FK && FK.REF_TIERS ? FK.REF_TIERS : [];
  const fill = $('refFill');
  const next = $('refNext');
  const max = tiers.length ? tiers[tiers.length-1].n : 25;
  if (fill) fill.style.width = Math.min(100, Math.round(invites/max*100)) + '%';
  if (next){
    const upcoming = tiers.find(t=>t.n > invites);
    if (upcoming) next.textContent = `Ещё ${upcoming.n - invites} до: ${upcoming.label}`;
    else next.textContent = 'Все привилегии открыты 🎉';
  }
}

/* ================= ЧАТЫ ================= */
function avatarEl(name, avatar){
  const d = document.createElement('div'); d.className = 'avatar';
  if (avatar){ const i = document.createElement('img'); i.src = avatar; d.appendChild(i); }
  else d.textContent = (name||'?').slice(0,1).toUpperCase();
  return d;
}

function presenceLabel(peerId){
  const p = presenceMap[peerId];
  if (!p || !p.last_seen) return {text:'офлайн', cls:'offline'};
  const diff = (Date.now() - new Date(p.last_seen).getTime()) / 1000;
  if (diff < 35) return {text:'в сети', cls:'online'};
  if (diff < 600) return {text:'был недавно', cls:'recently'};
  return {text:'офлайн', cls:'offline'};
}

function renderChatsList(){
  const list = $('chatsList'); if (!list) return;
  list.innerHTML = '';

  const q = ($('globalSearch') && $('globalSearch').value || '').trim().toLowerCase();

  if (!q){
    const accepted = Object.values(chats).filter(c=>c.accepted).sort((a,b)=>(b.lastTs||0)-(a.lastTs||0));
    if (accepted.length){
      const t = document.createElement('div'); t.className = 'list-section-title'; t.textContent = t2('Чаты','Chats');
      list.appendChild(t);
      accepted.forEach(c=>{
        const item = document.createElement('div'); item.className = 'chat-item';
        const av = avatarEl(c.name||c.nickname, c.avatar);
        const pr = presenceLabel(c.peerId);
        if (pr.cls !== 'offline'){ const p=document.createElement('div'); p.className='presence '+pr.cls; av.appendChild(p); }
        const meta = document.createElement('div'); meta.className = 'chat-meta';
        meta.innerHTML = `<div class="chat-name">${esc(c.name||c.nickname||c.peerId)}</div><div class="chat-sub">${esc(c.lastMsg||pr.text)}</div>`;
        const right = document.createElement('div'); right.className = 'chat-right';
        right.innerHTML = `<div class="chat-time">${c.lastTs?fmtTime(c.lastTs):''}</div>`;
        if (c.unread){ const u=document.createElement('div'); u.className='unread'; u.textContent=c.unread>99?'99+':c.unread; right.appendChild(u); }
        item.appendChild(av); item.appendChild(meta); item.appendChild(right);
        item.onclick = ()=>openChat(c.peerId);
        list.appendChild(item);
      });
    } else {
      const e = document.createElement('div'); e.className='empty';
      e.innerHTML = t2('Пока нет чатов.<br>Нажмите <b>+</b>, чтобы начать переписку по ID или @нику.','No chats yet.<br>Tap <b>+</b> to start a chat by ID or @username.');
      list.appendChild(e);
    }
    return;
  }

  // поиск по контактам и сообщениям
  const contacts = Object.values(chats).filter(c=>c.accepted && ((c.name||'').toLowerCase().includes(q) || (c.nickname||'').toLowerCase().includes(q) || c.peerId.toLowerCase().includes(q)));
  if (contacts.length){
    const t = document.createElement('div'); t.className='list-section-title'; t.textContent = t2('Найдено','Found');
    list.appendChild(t);
    contacts.forEach(c=>{
      const item = document.createElement('div'); item.className='chat-item';
      item.appendChild(avatarEl(c.name||c.nickname, c.avatar));
      const meta = document.createElement('div'); meta.className='chat-meta';
      meta.innerHTML = `<div class="chat-name">${esc(c.name||c.nickname||c.peerId)}</div><div class="chat-sub">${esc(c.peerId)}</div>`;
      item.appendChild(meta);
      item.onclick = ()=>openChat(c.peerId);
      list.appendChild(item);
    });
  }
  if (!contacts.length){
    const e = document.createElement('div'); e.className='empty';
    e.innerHTML = t2('Ничего не найдено','Nothing found');
    list.appendChild(e);
  }
}
function t2(ru, en){ return currentLang === 'en' ? en : ru; }

/* ================= ОТКРЫТИЕ ЧАТА ================= */
async function openChat(peerId){
  currentPeer = peerId;
  const c = chats[peerId]; if (!c) return;
  c.unread = 0; saveMeta();
  showScreen('chat');
  const cn = $('chatName'); if (cn) cn.textContent = c.name||c.nickname||c.peerId;
  const cs = $('chatSub'); if (cs) cs.textContent = presenceLabel(peerId).text;
  const av = $('chatAvatar'); if (av){ av.innerHTML=''; if (c.avatar){ const i=document.createElement('img'); i.src=c.avatar; av.appendChild(i); } else av.textContent=(c.name||c.nickname||'?').slice(0,1).toUpperCase(); }
  renderMessages(load('fullk_msgs_'+peerId, []));
  updateComposer();
  ensureTypingChannel(peerId).catch(()=>{});
  await loadHistoryFromSupabase(peerId);
} 

function renderMessages(arr){
  const box = $('messages'); if (!box) return;
  box.innerHTML = '';
  let lastDate = null;
  arr.forEach(m=>{
    const d = fmtDate(m.ts);
    if (d !== lastDate){ const s=document.createElement('div'); s.className='date-sep'; s.textContent=d; box.appendChild(s); lastDate=d; }
    box.appendChild(msgEl(m));
  });
  box.scrollTop = box.scrollHeight;
}
function msgEl(m){
  const div = document.createElement('div');
  div.className = 'msg ' + (m.me ? 'me' : 'them') + (m.status==='failed'?' msg-failed':'');
  const b = document.createElement('span'); b.textContent = m.text;
  const meta = document.createElement('span'); meta.className = 'msg-meta';
  meta.textContent = fmtTime(m.ts) + (m.me ? ' ' + (m.status==='delivered'?'✓✓':m.status==='sent'?'✓':m.status==='failed'?'!':m.status==='sending'?'…':'') : '');
  div.appendChild(b); div.appendChild(meta);
  if(m.me && m.status==='failed'){const retry=document.createElement('button');retry.type='button';retry.className='msg-retry';retry.textContent='Повторить';retry.onclick=()=>retryMessage(currentPeer,m.client_id);div.appendChild(retry);}
  return div;
}
function findMsgIndex(arr,cid){ return arr.findIndex(x=>String(x.client_id)===String(cid)); }
function appendMessage(peerId, m){
  const arr = load('fullk_msgs_'+peerId, []);
  const idx = findMsgIndex(arr, m.client_id);
  if (idx>=0){ arr[idx]={...arr[idx],...m,client_id:arr[idx].client_id}; save('fullk_msgs_'+peerId,arr); if(currentPeer===peerId) renderMessages(arr); return; }
  arr.push(m); arr.sort((a,b)=>(a.ts||0)-(b.ts||0)); save('fullk_msgs_'+peerId, arr);
  if (currentPeer === peerId) renderMessages(arr);
}

async function loadHistoryFromSupabase(peerId){
  let otherUid; try { otherUid=await peerUid(peerId); } catch(e) { showNotice('Не удалось определить собеседника: '+e.message,true); return; }
  const {data, error} = await sb.from('fk_messages').select('*')
    .or(`and(sender_uid.eq.${userId},receiver_uid.eq.${otherUid}),and(sender_uid.eq.${otherUid},receiver_uid.eq.${userId})`)
    .order('created_at',{ascending:true}).limit(300);
  if (error){ showNotice('Не удалось загрузить историю: '+error.message, true); return; }
  (data||[]).forEach(m=>appendMessage(peerId, {
    client_id:m.client_id, server_id:m.id, text:m.body,
    me:m.sender_uid===userId, ts:new Date(m.created_at).getTime(), status:m.sender_uid===userId?'sent':'delivered'
  }));
  // Подхватываем архив сообщений старой версии, если таблица ещё доступна.
  try{
    const legacy=await sb.from('messages').select('*')
      .or(`and(sender_id.eq.${myId},receiver_id.eq.${peerId}),and(sender_id.eq.${peerId},receiver_id.eq.${myId})`)
      .order('created_at',{ascending:true}).limit(300);
    (legacy.data||[]).forEach(m=>appendMessage(peerId,{
      client_id:m.client_id||('legacy-'+m.id),server_id:m.id,text:m.text,
      me:m.sender_id===myId,ts:new Date(m.created_at).getTime(),status:m.sender_id===myId?'sent':'delivered'
    }));
  }catch{}
}

/* ================= ЧАТЫ: ОТПРАВКА ================= */
function updateComposer(){
  const c = chats[currentPeer]; const ok = !!(c && c.accepted && currentPeer);
  const mi = $('msgInput'), sb2 = $('sendBtn');
  if (mi) mi.disabled = !ok;
  if (sb2) sb2.disabled = !ok;
}

function ensureChat(peerId, data){
  if (!chats[peerId]) chats[peerId] = {peerId, name:data.name||'', nickname:data.nickname||'', avatar:data.avatar||null, online:false, lastMsg:'', lastTs:0, unread:0, accepted:true};
  else {
    if (data.name) chats[peerId].name = data.name;
    if (data.nickname) chats[peerId].nickname = data.nickname;
    if (data.avatar) chats[peerId].avatar = data.avatar;
    chats[peerId].accepted = true;
  }
  return chats[peerId];
}

let realtimeUser = null;
let peerUidCache = {};
let typingChannels = {};
async function ensureTypingChannel(peerId){
  if(typingChannels[peerId]) return typingChannels[peerId];
  const key=[myId,peerId].sort().join('-');
  const ch=sb.channel('fk-typing-'+key,{config:{broadcast:{ack:false,self:false}}})
    .on('broadcast',{event:'typing'},({payload})=>{
      if(payload && payload.to===myId && payload.from===peerId){
        if(payload.active) showTyping(); else hideTyping();
      }
    });
  const ready=new Promise((resolve,reject)=>ch.subscribe(status=>{
    if(status==='SUBSCRIBED') resolve(ch);
    else if(status==='CHANNEL_ERROR'||status==='TIMED_OUT') reject(new Error('Не удалось подключить индикатор печати'));
  }));
  typingChannels[peerId]=ready; return ready;
}

async function peerUid(peerId){
  if (peerUidCache[peerId]) return peerUidCache[peerId];
  const {data,error} = await sb.from('profiles').select('id').eq('peer_id',peerId).maybeSingle();
  if (error) throw error;
  if (!data) throw new Error('Пользователь не найден');
  peerUidCache[peerId] = data.id;
  return data.id;
}
function showNotice(message, isError){
  let el = $('fkNotice');
  if (!el){ el=document.createElement('div'); el.id='fkNotice'; el.className='fk-notice'; document.body.appendChild(el); }
  el.textContent=message; el.dataset.error=isError?'1':'0'; el.classList.add('show');
  clearTimeout(el._timer); el._timer=setTimeout(()=>el.classList.remove('show'),5000);
}
function updatePresenceState(){
  if (!realtimeUser) return;
  const state=realtimeUser.presenceState();
  presenceMap={};
  Object.values(state).flat().forEach(v=>{ if(v && v.peer_id) presenceMap[v.peer_id]={last_seen:v.online_at||new Date().toISOString()}; });
  Object.keys(chats).forEach(id=>{ chats[id].online=!!presenceMap[id]; });
  renderChatsList();
  if(currentPeer && $('chatSub')) $('chatSub').textContent=presenceLabel(currentPeer).text;
}
function subscribeMessages(){
  if (realtimeUser) return;
  realtimeUser = sb.channel('fullk-live-v2',{config:{presence:{key:userId},broadcast:{ack:true}}})
    .on('postgres_changes',{event:'INSERT',schema:'public',table:'fk_messages',filter:'receiver_uid=eq.'+userId},payload=>{
      const m=payload.new; if(!m || m.receiver_uid!==userId) return;
      const peerId=m.sender_peer_id;
      const cht=ensureChat(peerId,{name:m.sender_name||peerId,nickname:m.sender_name||'',avatar:m.sender_avatar||null});
      cht.lastMsg=m.body; cht.lastTs=new Date(m.created_at).getTime();
      if(currentPeer!==peerId) cht.unread=(cht.unread||0)+1;
      appendMessage(peerId,{client_id:m.client_id,server_id:m.id,text:m.body,me:false,ts:cht.lastTs,status:'delivered'});
      saveMeta(); renderChatsList();
    })
    .on('presence',{event:'sync'},updatePresenceState)
    .subscribe(async status=>{
      if(status==='SUBSCRIBED'){
        setStatus('online','В сети');
        await realtimeUser.track({peer_id:myId,online_at:new Date().toISOString()});
        updatePresenceState();
      } else if(status==='CHANNEL_ERROR' || status==='TIMED_OUT') setStatus('error','Нет связи с сервером');
      else if(status==='CLOSED') setStatus('','Подключение...');
    });
}
function subscribeAck(){} // Статусы доставки определяются подтверждением записи в БД.
function subscribeTyping(){} // Индикатор печати передаётся Realtime Broadcast.
function startPresence(){ /* Presence привязан к авторизованному Realtime-каналу. */ }

/* ================= ОТПРАВКА СООБЩЕНИЯ ================= */
function bindChatForm(){
  const form=$('chatForm'); if(!form || form.dataset.bound==='1') return;
  form.dataset.bound='1';
  form.addEventListener('submit',async e=>{
    e.preventDefault();
    const input=$('msgInput'); const body=(input.value||'').trim();
    if(!body || !currentPeer) return;
    if(body.length>4000){showNotice('Сообщение слишком длинное (максимум 4000 символов)',true);return;}
    const peerId=currentPeer, cid=uuid(), ts=now(), cht=chats[peerId];
    const m={client_id:cid,text:body,me:true,ts,status:'sending'};
    appendMessage(peerId,m); cht.lastMsg=body; cht.lastTs=ts; saveMeta();
    input.value=''; $('sendBtn').disabled=true;
    try{
      const receiverUid=await peerUid(peerId);
      const {data,error}=await sb.from('fk_messages').insert({
        client_id:cid,sender_uid:userId,receiver_uid:receiverUid,
        sender_peer_id:myId,receiver_peer_id:peerId,
        sender_name:myProfile.name||myProfile.nickname||myId,sender_avatar:myProfile.avatar||null,body
      }).select('id,created_at').single();
      if(error) throw error;
      const arr=load('fullk_msgs_'+peerId,[]), idx=findMsgIndex(arr,cid);
      if(idx>=0){arr[idx]={...arr[idx],server_id:data.id,status:'sent',ts:new Date(data.created_at).getTime()};save('fullk_msgs_'+peerId,arr);if(currentPeer===peerId)renderMessages(arr);}
    }catch(err){
      // При сетевом таймауте запись могла успеть сохраниться: проверяем client_id перед отметкой ошибки.
      let recovered=null;
      try{const check=await sb.from('fk_messages').select('id,created_at').eq('client_id',cid).maybeSingle();recovered=check.data;}catch{}
      const arr=load('fullk_msgs_'+peerId,[]),idx=findMsgIndex(arr,cid);
      if(recovered && idx>=0){arr[idx].server_id=recovered.id;arr[idx].status='sent';arr[idx].ts=new Date(recovered.created_at).getTime();save('fullk_msgs_'+peerId,arr);if(currentPeer===peerId)renderMessages(arr);}
      else{
        if(idx>=0){arr[idx].status='failed';arr[idx].error=err.message;save('fullk_msgs_'+peerId,arr);if(currentPeer===peerId)renderMessages(arr);}
        showNotice('Сообщение не отправлено: '+(err.message||'ошибка сервера'),true);
      }
    }finally{if(currentPeer===peerId)updateComposer();renderChatsList();}
  });
  const mi=$('msgInput');
  if(mi) mi.addEventListener('input',()=>{
    if(!currentPeer) return;
    const to=currentPeer;
    ensureTypingChannel(to).then(ch=>ch.send({type:'broadcast',event:'typing',payload:{from:myId,to,active:true}})).catch(()=>{});
    clearTimeout(typingTimer);
    typingTimer=setTimeout(()=>{ensureTypingChannel(to).then(ch=>ch.send({type:'broadcast',event:'typing',payload:{from:myId,to,active:false}})).catch(()=>{});},1300);
  });
}

async function retryMessage(peerId, clientId){
  const arr=load('fullk_msgs_'+peerId,[]),idx=findMsgIndex(arr,clientId); if(idx<0) return;
  const item=arr[idx]; item.status='sending'; delete item.error; save('fullk_msgs_'+peerId,arr); renderMessages(arr);
  try{
    const receiverUid=await peerUid(peerId);
    const {error}=await sb.from('fk_messages').upsert({client_id:clientId,sender_uid:userId,receiver_uid:receiverUid,sender_peer_id:myId,receiver_peer_id:peerId,sender_name:myProfile.name||myProfile.nickname||myId,sender_avatar:myProfile.avatar||null,body:item.text},{onConflict:'client_id',ignoreDuplicates:true});
    if(error) throw error;
    const check=await sb.from('fk_messages').select('id,created_at').eq('client_id',clientId).single();
    if(check.error) throw check.error;
    arr[idx].server_id=check.data.id;arr[idx].status='sent';arr[idx].ts=new Date(check.data.created_at).getTime();save('fullk_msgs_'+peerId,arr);renderMessages(arr);
  }catch(e){arr[idx].status='failed';arr[idx].error=e.message;save('fullk_msgs_'+peerId,arr);renderMessages(arr);showNotice('Повторная отправка не удалась: '+e.message,true);}
}

function showTyping(){ if (typingEl) return; typingEl = document.createElement('div'); typingEl.className='typing'; typingEl.innerHTML='<span></span><span></span><span></span>'; $('messages').appendChild(typingEl); $('messages').scrollTop=$('messages').scrollHeight; }
function hideTyping(){ if (typingEl && typingEl.parentNode) typingEl.parentNode.removeChild(typingEl); typingEl = null; }

/* ================= КАНАЛ ================= */
async function loadChannelMeta(){
  const {data} = await sb.from('channel_meta').select('*').eq('id',1).maybeSingle();
  if (data){ channelMeta = {title:data.title||'FULLK Канал', avatar:data.avatar||null}; isChannelOwner = (data.owner_id === myId); }
  renderChannelHead();
}
function renderChannelHead(){
  const t = $('channelTitle'); if (t) t.textContent = channelMeta.title || 'FULLK Канал';
  const s = $('channelSub'); if (s) s.textContent = isChannelOwner ? 'канал · вы админ' : 'канал';
  const av = $('channelAvatar'); if (av){ av.innerHTML=''; if (channelMeta.avatar){ const i=document.createElement('img'); i.src=channelMeta.avatar; av.appendChild(i); } else av.textContent='📢'; }
  const eb = $('channelEditBtn'); if (eb) eb.style.display = isChannelOwner ? 'flex' : 'none';
  const cf = $('channelForm'); if (cf) cf.style.display = isChannelOwner ? 'flex' : 'none';
}
async function loadChannel(){
  await loadChannelMeta();
  const {data:posts} = await sb.from('channel_posts').select('*').order('created_at',{ascending:true}).limit(100);
  channelPosts = posts || [];
  const likes = {}, views = {};
  if (channelPosts.length){
    const ids = channelPosts.map(p=>p.id);
    const {data:lks} = await sb.from('channel_likes').select('post_id,user_id').in('post_id',ids);
    const {data:vws} = await sb.from('channel_views').select('post_id,user_id').in('post_id',ids);
    (lks||[]).forEach(l=>{ likes[l.post_id] = likes[l.post_id] || {count:0, liked:false}; likes[l.post_id].count++; if(l.user_id===myId) likes[l.post_id].liked=true; });
    (vws||[]).forEach(v=>{ views[v.post_id] = (views[v.post_id]||0)+1; });
  }
  renderChannelPosts(likes, views);
  if (channelPosts.length){ await sb.from('channel_views').upsert(channelPosts.map(p=>({post_id:p.id, user_id:myId, user_uid:userId})), {onConflict:'post_id,user_id', ignoreDuplicates:true}); }
}
function renderChannelPosts(likes, views){
  const box = $('channelMessages'); if (!box) return;
  box.innerHTML = '';
  channelPosts.forEach(p=>{
    const div = document.createElement('div'); div.className = 'chan-post';
    const imgHtml = p.image ? `<img class="chan-post-img" src="${p.image}" alt=""/>` : '';
    div.innerHTML = `<div class="chan-post-text">${esc(p.text)}</div>${imgHtml}
      <div class="chan-post-meta">
        <button class="chan-like ${likes[p.id]&&likes[p.id].liked?'liked':''}">❤️ ${likes[p.id]?likes[p.id].count:0}</button>
        <span class="chan-eye">👁 ${views[p.id]||0}</span>
        <button class="chan-share">📤</button>
        ${isChannelOwner ? `<div class="chan-actions"><button class="chan-edit" data-id="${p.id}">✏️</button><button class="chan-del" data-id="${p.id}">🗑</button></div>` : ''}
        <span class="chan-post-time">${fmtTime(new Date(p.created_at).getTime())}</span>
      </div>`;
    div.querySelector('.chan-like').onclick = ()=>toggleLike(p.id);
    div.querySelector('.chan-share').onclick = ()=>shareText(p.text);
    if (isChannelOwner){
      const ed = div.querySelector('.chan-edit'); if (ed) ed.onclick = ()=> editChannelPost(p);
      const dl = div.querySelector('.chan-del'); if (dl) dl.onclick = ()=> deleteChannelPost(p.id);
    }
    box.appendChild(div);
  });
  box.scrollTop = box.scrollHeight;
}
async function toggleLike(postId){
  const {data} = await sb.from('channel_likes').select('id').eq('post_id',postId).eq('user_id',myId).maybeSingle();
  if (data) await sb.from('channel_likes').delete().eq('id', data.id);
  else await sb.from('channel_likes').insert({post_id:postId, user_id:myId, user_uid:userId});
  loadChannel();
}
async function editChannelPost(p){
  const n = prompt('Новый текст поста:', p.text);
  if (n == null || !n.trim()) return;
  await sb.from('channel_posts').update({text:n.trim(), edited_at:new Date().toISOString()}).eq('id', p.id);
  loadChannel();
}
async function deleteChannelPost(id){
  if (!confirm('Удалить пост?')) return;
  await sb.from('channel_posts').delete().eq('id', id);
  loadChannel();
}
function shareText(text){
  const url = location.origin + '/#channel';
  if (navigator.share) navigator.share({title:'FULLK Канал', text, url}).catch(()=>{});
  else navigator.clipboard.writeText(text + '\n' + url).then(()=>alert('Скопировано')).catch(()=>{});
}

/* ================= ОБЩИЙ ЧАТ ================= */
async function loadPublicChat(){
  try{
    const {data} = await sb.from('public_messages').select('*').is('deleted_at', null).order('created_at',{ascending:true}).limit(200);
    publicMessages = data || [];
    renderPublicMessages();
    subscribePublic();
  }catch{}
}
function renderPublicMessages(){
  const box = $('publicMessages'); if (!box) return;
  box.innerHTML = '';
  let lastDate = null;
  publicMessages.forEach(m=>{
    const ts = new Date(m.created_at).getTime();
    const d = fmtDate(ts);
    if (d !== lastDate){ const s=document.createElement('div'); s.className='date-sep'; s.textContent=d; box.appendChild(s); lastDate=d; }
    const div = document.createElement('div');
    div.className = 'msg ' + (m.sender_id === myId ? 'me' : 'them');
    const name = m.sender_name || 'Пользователь';
    const b = document.createElement('span'); b.innerHTML = `<b style="font-size:12px;opacity:.7">${esc(name)}</b><br>${esc(m.text)}`;
    const meta = document.createElement('span'); meta.className='msg-meta'; meta.textContent = fmtTime(ts);
    div.appendChild(b); div.appendChild(meta);
    box.appendChild(div);
  });
  box.scrollTop = box.scrollHeight;
}
function subscribePublic(){
  if (realtimePublic) return;
  realtimePublic = sb.channel('public-all')
    .on('postgres_changes', {event:'INSERT', schema:'public', table:'public_messages'}, p=>{
      const m = p.new; if (!m) return;
      if (m.sender_id === myId) return;
      if (publicMessages.find(x=>x.id === m.id)) return;
      publicMessages.push(m);
      renderPublicMessages();
    }).subscribe();
}
async function sendPublic(text){
  const cid = uuid();
  await sb.from('public_messages').insert({
    client_id:cid, sender_id:myId, sender_uid:userId, sender_name:myProfile.name, sender_avatar:myProfile.avatar, text
  });
}

/* ================= НАСТРОЙКИ ================= */
function bindSettings(){
  const sb2 = $('settingsBtn'); if (sb2) sb2.onclick = ()=>{
    const modal = $('settingsModal'); if (modal) modal.classList.remove('hidden');
    const sel = $('themeSelect'); if (sel) sel.value = localStorage.getItem(LS_THEME) || 'dark';
    const lang = $('langSelect'); if (lang) lang.value = localStorage.getItem(LS_LANG) || 'ru';
    const snd = $('soundToggle'); if (snd) snd.checked = localStorage.getItem('fullk_sound') !== '0';
    const psh = $('pushToggle'); if (psh) psh.checked = localStorage.getItem('fullk_push') !== '0';
  };
  const close = $('closeSettingsBtn'); if (close) close.onclick = ()=>$('settingsModal').classList.add('hidden');
  const ts = $('themeSelect'); if (ts) ts.onchange = ()=>{ localStorage.setItem(LS_THEME, ts.value); applyTheme(ts.value); };
  const ls = $('langSelect'); if (ls) ls.onchange = ()=>{ localStorage.setItem(LS_LANG, ls.value); currentLang = ls.value; location.reload(); };
  const snd = $('soundToggle'); if (snd) snd.onchange = ()=> localStorage.setItem('fullk_sound', snd.checked?'1':'0');
  const psh = $('pushToggle'); if (psh) psh.onchange = ()=> localStorage.setItem('fullk_push', psh.checked?'1':'0');
  const clr = $('clearHistoryBtn'); if (clr) clr.onclick = ()=>{
    Object.keys(localStorage).forEach(k=>{ if (k.startsWith('fullk_msgs_') || k === LS_CHATS) localStorage.removeItem(k); });
    alert('История на устройстве очищена'); location.reload();
  };
  const lo = $('logoutBtn'); if (lo) lo.onclick = async ()=>{ try{ await sb.auth.signOut(); }catch{} localStorage.removeItem('fullk_peer_id_v3'); location.reload(); };
}

/* ================= РЕФЕРАЛКА ================= */
function bindReferral(){
  const invite=$('inviteFriendBtn'); if(invite) invite.onclick=async()=>{
    const link=location.origin+'/?ref='+encodeURIComponent(myId);
    const payload={title:'FULLK — мессенджер',text:'Присоединяйся ко мне в FULLK. Мой код приглашения: '+myId,url:link};
    try{if(navigator.share) await navigator.share(payload);else if(navigator.clipboard){await navigator.clipboard.writeText(link);showNotice('Ссылка-приглашение скопирована');}else{prompt('Скопируй ссылку-приглашение',link);}}catch(e){if(e.name!=='AbortError')showNotice('Не удалось поделиться ссылкой',true);}
  };
  const help = $('refHelp'); if (help) help.onclick = ()=>{
    const tiers = (window.FK && FK.REF_TIERS) ? FK.REF_TIERS : [];
    alert('Приглашай друзей и получай привилегии:\n' + tiers.map(t=>`${t.n} — ${t.label}`).join('\n'));
  };
  const apply = $('refApply'); if (apply) apply.onclick = async ()=>{
    const code = ($('refInput').value||'').trim().replace(/^@/,'');
    if (!code) return;
    if (myProfile.invited_by){ alert('Код уже введён'); return; }
    if (code === myProfile.nickname || code === myId){ alert('Нельзя ввести свой код'); return; }
    const {data:inv} = await sb.from('profiles').select('id, invites').or(`username.eq.${code},peer_id.eq.${code},ref_code.eq.${code}`).maybeSingle();
    if (!inv){ alert('Пользователь не найден'); return; }
    await sb.from('profiles').update({invited_by: code}).eq('id', userId);
    await sb.from('profiles').update({invites: (inv.invites||0)+1}).eq('id', inv.id);
    myProfile.invited_by = code;
    alert('Код применён!'); location.reload();
  };
}

/* ================= ВСПОМОГАТЕЛЬНОЕ ================= */
function initGame(){ /* панель игр обрабатывается в games.js */ }

function bindUI(){
  const back = $('backBtn'); if (back) back.onclick = ()=>{ currentPeer=null; hideTyping(); showScreen('chats'); };
  document.querySelectorAll('.bottom-nav button').forEach(b=>b.addEventListener('click', ()=>showScreen(b.dataset.screen)));

  const nf = $('newChatFab'); if (nf) nf.onclick = ()=>{ $('peerIdInput').value=''; $('newChatModal').classList.remove('hidden'); $('peerIdInput').focus(); };
  const cn = $('cancelNewChat'); if (cn) cn.onclick = ()=>$('newChatModal').classList.add('hidden');
  const sc = $('startChatBtn'); if (sc) sc.onclick = async ()=>{
    const raw = ($('peerIdInput').value||'').trim();
    if (!raw) return;
    let peerId = null;
    if (/^FK-[A-Z2-9]{5}$/i.test(raw)) peerId = raw.toUpperCase();
    else {
      const nick = raw.replace(/^@/,'');
      const {data} = await sb.from('profiles').select('peer_id').or(`username.eq.${nick},ref_code.eq.${nick}`).maybeSingle();
      if (data) peerId = data.peer_id;
    }
    if (!peerId){ alert('Не найдено'); return; }
    $('newChatModal').classList.add('hidden');
    connectTo(peerId);
  };

  const gs = $('globalSearch'); if (gs) gs.oninput = ()=>{ lastChatSearch = gs.value; renderChatsList(); };

  const cc = $('channelCard'); if (cc) cc.onclick = ()=>showScreen('channel');
  const ce = $('channelEditBtn'); if (ce) ce.onclick = ()=>{ $('channelTitleInput').value = channelMeta.title||''; $('channelEditModal').classList.remove('hidden'); };
  const cce = $('cancelChannelEdit'); if (cce) cce.onclick = ()=>$('channelEditModal').classList.add('hidden');
  const pca = $('pickChannelAvatarBtn'); if (pca) pca.onclick = ()=>$('channelAvatarFile').click();
  const caf = $('channelAvatarFile'); if (caf) caf.onchange = e=>{
    const f = e.target.files[0]; if (!f) return;
    const rd = new FileReader();
    rd.onload = ev=>{
      const img = new Image();
      img.onload = async ()=>{
        const size = 240, c = document.createElement('canvas'), sc = Math.min(size/img.width,size/img.height,1);
        c.width = Math.round(img.width*sc); c.height = Math.round(img.height*sc);
        c.getContext('2d').drawImage(img,0,0,c.width,c.height);
        const data = c.toDataURL('image/jpeg', .78);
        channelMeta.avatar = data;
        await sb.from('channel_meta').upsert({id:1, title:channelMeta.title, avatar:data, owner_id:myId, owner_uid:userId});
        renderChannelHead();
      };
      img.src = ev.target.result;
    };
    rd.readAsDataURL(f); e.target.value='';
  };
  const scb = $('saveChannelBtn'); if (scb) scb.onclick = async ()=>{
    const title = ($('channelTitleInput').value||'').trim() || 'FULLK Канал';
    channelMeta.title = title;
    await sb.from('channel_meta').upsert({id:1, title, avatar:channelMeta.avatar||null, owner_id:myId, owner_uid:userId});
    $('channelEditModal').classList.add('hidden'); renderChannelHead(); renderChatsList();
  };

  const cf = $('channelForm'); if (cf) cf.addEventListener('submit', async e=>{
    e.preventDefault();
    const t = ($('channelInput').value||'').trim(); if (!t || !isChannelOwner) return;
    await sb.from('channel_posts').insert({text:t, author_id:myId, author_uid:userId});
    $('channelInput').value = ''; loadChannel();
  });

  const pf = $('publicForm'); if (pf) pf.addEventListener('submit', async e=>{
    e.preventDefault();
    const t = ($('publicInput').value||'').trim(); if (!t) return;
    $('publicInput').value = '';
    await sendPublic(t);
  });

  const pa = $('pickAvatarBtn'); if (pa) pa.onclick = ()=>$('avatarFile').click();
  const ra = $('removeAvatarBtn'); if (ra) ra.onclick = ()=>{ myProfile.avatar=null; saveMeta(); renderProfileScreen(); if (userId) sb.from('profiles').update({avatar:null}).eq('id',userId).then(()=>{}); };
  const af = $('avatarFile'); if (af) af.onchange = e=>{
    const f = e.target.files[0]; if (!f) return;
    const rd = new FileReader();
    rd.onload = ev=>{
      const img = new Image();
      img.onload = ()=>{
        const size = 240, c = document.createElement('canvas'), sc = Math.min(size/img.width,size/img.height,1);
        c.width = Math.round(img.width*sc); c.height = Math.round(img.height*sc);
        c.getContext('2d').drawImage(img,0,0,c.width,c.height);
        try{
          myProfile.avatar = c.toDataURL('image/jpeg', .78);
          saveMeta(); renderProfileScreen();
          if (userId) sb.from('profiles').update({avatar:myProfile.avatar}).eq('id',userId).then(()=>{});
        }catch{}
      };
      img.src = ev.target.result;
    };
    rd.readAsDataURL(f); e.target.value='';
  };

  const ep = $('editProfileBtn'); if (ep) ep.onclick = ()=>{ $('nameInput').value = myProfile.name||''; $('nickInput').value = myProfile.nickname||''; $('editProfileModal').classList.remove('hidden'); };
  const cep = $('cancelEditProfile'); if (cep) cep.onclick = ()=>$('editProfileModal').classList.add('hidden');
  const sp = $('saveProfileBtn'); if (sp) sp.onclick = ()=>{
    myProfile.name = (($('nameInput').value||'').trim() || 'Пользователь').slice(0,32);
    let nk = (($('nickInput').value||'').trim().toLowerCase().replace(/[^a-z0-9_]/g,'') || ('user'+Math.floor(1000+Math.random()*9000))).slice(0,24);
    if (nk === 'admin' && myId !== 'FK-ADMIN'){ alert('Ник @admin зарезервирован'); return; }
    myProfile.nickname = nk;
    saveMeta(); renderProfileScreen(); $('editProfileModal').classList.add('hidden');
    if (userId){
      sb.from('profiles').update({username:nk, display_name:myProfile.name, avatar:myProfile.avatar}).eq('id',userId).then(({error})=>{
        if (error) alert('Ник занят или ошибка: ' + error.message);
      });
    }
  };

  const cp = $('copyIdBtn'); if (cp) cp.onclick = async ()=>{ try{ await navigator.clipboard.writeText(myId); }catch{} cp.textContent='Скопировано'; setTimeout(()=>cp.textContent='Копировать', 1200); };

  const tt = $('themeBtnTop'); if (tt) tt.onclick = toggleTheme;

  const cst = $('chatSearchToggle'); if (cst) cst.onclick = ()=>{ const w=$('chatSearchWrap'); if (w) w.classList.toggle('hidden'); };
  const csi = $('chatSearchInput'); if (csi) csi.oninput = ()=>{
    const q = csi.value.toLowerCase();
    document.querySelectorAll('#messages .msg').forEach(el=>{
      el.style.display = q && !el.textContent.toLowerCase().includes(q) ? 'none' : '';
    });
  };

  bindSettings();
  bindReferral();
  bindChatForm();
}

/* ================= ПОДКЛЮЧЕНИЕ ================= */
async function connectTo(peerId){
  peerId=String(peerId||'').trim().toUpperCase();
  if(!peerId || peerId===myId){showNotice('Нельзя открыть собственный чат',true);return;}
  try{
    const {data,error}=await sb.from('profiles').select('id,peer_id,username,display_name,avatar').eq('peer_id',peerId).maybeSingle();
    if(error) throw error;
    if(!data){showNotice('Пользователь с таким FK-ID не найден',true);return;}
    peerUidCache[peerId]=data.id;
    const cht=ensureChat(peerId,{name:data.display_name||data.username||peerId,nickname:data.username||'',avatar:data.avatar||null});
    cht.accepted=true;saveMeta();renderChatsList();
    await openChat(peerId);
    $('newChatModal')?.classList.add('hidden');
  }catch(err){showNotice('Не удалось открыть чат: '+(err.message||'ошибка'),true);}
}

/* ================= ЗАПУСК ================= */
async function init(){
  sb = window.FK && FK.sb;
  if (!sb){ setStatus('error', 'Supabase не загрузился'); return; }

  loadProfile();
  chats = load(LS_CHATS, {});
  requests = load(LS_REQUESTS, []);
  currentLang = localStorage.getItem(LS_LANG) || 'ru';

  applyTheme();
  bindUI();
  showScreen('chats');
  renderProfileScreen();
  renderChatsList();

  subscribeMessages();
  syncInbox().catch(e=>showNotice('Синхронизация не выполнена: '+e.message,true));

  loadChannelMeta().then(renderChatsList);

  if ('serviceWorker' in navigator){
    window.addEventListener('load', ()=>{ navigator.serviceWorker.register('/sw.js').catch(()=>{}); });
  }
}

window.FK_BOOT = init;
})();
