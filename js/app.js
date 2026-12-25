(async function(){
'use strict';
if(!window.supabase){alert('Supabase не загрузился');return;}
const session=await FK.currentSession();
if(!session){
  const bg=document.createElement('div');
  bg.style.cssText='position:fixed;inset:0;background:#070a08;display:flex;align-items:center;justify-content:center;z-index:100;padding:16px';
  bg.innerHTML=`<div style="background:#121713;border:1px solid rgba(255,255,255,.07);border-radius:20px;padding:20px;width:100%;max-width:360px;display:flex;flex-direction:column;gap:12px">
    <h2 style="color:#f3f6f4;font-size:18px">FULLK — вход</h2>
    <input id="authEmail" placeholder="Email" style="background:#1a201b;border:1px solid rgba(255,255,255,.07);color:#f3f6f4;padding:12px;border-radius:12px;outline:none">
    <input id="authPass" type="password" placeholder="Пароль" style="background:#1a201b;border:1px solid rgba(255,255,255,.07);color:#f3f6f4;padding:12px;border-radius:12px;outline:none">
    <button id="authLogin" style="background:#d4ff33;color:#0a0d0a;border:none;border-radius:12px;padding:12px;font-weight:700">Войти</button>
    <button id="authReg" style="background:#1a201b;color:#f3f6f4;border:1px solid rgba(255,255,255,.07);border-radius:12px;padding:12px">Зарегистрироваться</button>
    <div id="authErr" style="color:#ff5c6c;font-size:12px"></div>
  </div>`;
  document.body.appendChild(bg);
  const doAuth=async(isReg)=>{
    const email=document.getElementById('authEmail').value.trim();
    const pass=document.getElementById('authPass').value;
    const err=document.getElementById('authErr');err.textContent='';
    try{ if(isReg) await FK.signUp(email,pass); else await FK.signIn(email,pass); location.reload(); }
    catch(e){ err.textContent=e.message||'Ошибка'; }
  };
  document.getElementById('authLogin').onclick=()=>doAuth(false);
  document.getElementById('authReg').onclick=()=>doAuth(true);
  return;
}
const user=session.user;
const profile=await FK.ensureProfile(user.id,user.email);
window.FK_PROFILE=profile;
window.FK_MY_ID=profile.peer_id;
localStorage.setItem('fullk_peer_id_v3',profile.peer_id);
if(window.FK_BOOT) window.FK_BOOT();
})();
