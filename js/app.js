(async function(){
'use strict';

if (!window.supabase || !window.FK || !FK.sb) {
  document.body.innerHTML = '<div style="padding:24px;font-family:sans-serif;color:#f3f6f4;background:#070a08;min-height:100vh">Не загрузился Supabase. Обновите страницу.</div>';
  return;
}

const session = await FK.currentSession();

/* ===== ЭКРАН ВХОДА / РЕГИСТРАЦИИ ===== */
if (!session) {
  const bg = document.createElement('div');
  bg.id = 'authOverlay';
  bg.style.cssText = 'position:fixed;inset:0;background:#070a08;display:flex;align-items:center;justify-content:center;z-index:200;padding:16px';

  bg.innerHTML = `
  <div style="background:#121713;border:1px solid rgba(255,255,255,.08);border-radius:24px;padding:22px;width:100%;max-width:380px;display:flex;flex-direction:column;gap:14px">
    <div style="font-weight:900;font-size:24px;color:#f3f6f4">FULLK<span style="color:#d4ff33">.</span></div>
    <div style="font-size:13px;color:#8b958e">Войдите или создайте аккаунт</div>

    <div id="authTabs" style="display:flex;gap:8px">
      <button id="tabLogin" type="button" style="flex:1;padding:10px;border-radius:12px;border:1px solid rgba(255,255,255,.08);background:#d4ff33;color:#0a0d0a;font-weight:700">Вход</button>
      <button id="tabReg" type="button" style="flex:1;padding:10px;border-radius:12px;border:1px solid rgba(255,255,255,.08);background:#1a201b;color:#f3f6f4;font-weight:600">Регистрация</button>
    </div>

    <input id="authEmail" type="email" placeholder="Email" autocomplete="email"
      style="background:#1a201b;border:1px solid rgba(255,255,255,.08);color:#f3f6f4;padding:12px 14px;border-radius:12px;outline:none;font-size:15px">

    <input id="authPass" type="password" placeholder="Пароль" autocomplete="current-password"
      style="background:#1a201b;border:1px solid rgba(255,255,255,.08);color:#f3f6f4;padding:12px 14px;border-radius:12px;outline:none;font-size:15px">

    <input id="authPass2" type="password" placeholder="Повторите пароль" autocomplete="new-password"
      style="display:none;background:#1a201b;border:1px solid rgba(255,255,255,.08);color:#f3f6f4;padding:12px 14px;border-radius:12px;outline:none;font-size:15px">

    <div id="authErr" style="color:#ff5c6c;font-size:13px;min-height:18px"></div>

    <button id="authSubmit" type="button"
      style="background:#d4ff33;color:#0a0d0a;border:none;border-radius:12px;padding:13px;font-weight:800;font-size:15px">Войти</button>

    <button id="authForgot" type="button"
      style="background:transparent;color:#8b958e;border:none;font-size:12px;text-decoration:underline">Забыли пароль?</button>

    <div id="authResetBox" style="display:none;flex-direction:column;gap:10px;border-top:1px solid rgba(255,255,255,.08);padding-top:12px">
      <div style="font-size:12px;color:#8b958e">Восстановление пароля. Введите email и свой FK-ID, и мы отправим ссылку для смены пароля.</div>
      <input id="resetEmail" type="email" placeholder="Email"
        style="background:#1a201b;border:1px solid rgba(255,255,255,.08);color:#f3f6f4;padding:11px 13px;border-radius:12px;outline:none">
      <input id="resetPeer" placeholder="Ваш FK-XXXXX"
        style="background:#1a201b;border:1px solid rgba(255,255,255,.08);color:#f3f6f4;padding:11px 13px;border-radius:12px;outline:none;text-transform:uppercase">
      <button id="resetSend" type="button"
        style="background:#1a201b;color:#f3f6f4;border:1px solid rgba(255,255,255,.08);border-radius:12px;padding:11px;font-weight:600">Отправить ссылку</button>
      <div id="resetMsg" style="font-size:12px;color:#8b958e"></div>
    </div>
  </div>`;

  document.body.appendChild(bg);

  const isReg = () => document.getElementById('tabReg').style.background === 'rgb(212, 255, 51)';

  function setTab(reg){
    const tl = document.getElementById('tabLogin');
    const tr = document.getElementById('tabReg');
    const p2 = document.getElementById('authPass2');
    const sub = document.getElementById('authSubmit');

    if (reg) {
      tl.style.background = '#1a201b'; tl.style.color = '#f3f6f4';
      tr.style.background = '#d4ff33'; tr.style.color = '#0a0d0a';
      p2.style.display = 'block';
      sub.textContent = 'Зарегистрироваться';
    } else {
      tr.style.background = '#1a201b'; tr.style.color = '#f3f6f4';
      tl.style.background = '#d4ff33'; tl.style.color = '#0a0d0a';
      p2.style.display = 'none';
      sub.textContent = 'Войти';
    }
    document.getElementById('authErr').textContent = '';
  }

  document.getElementById('tabLogin').onclick = () => setTab(false);
  document.getElementById('tabReg').onclick = () => setTab(true);

  document.getElementById('authSubmit').onclick = async () => {
    const email = document.getElementById('authEmail').value.trim();
    const pass = document.getElementById('authPass').value;
    const pass2 = document.getElementById('authPass2').value;
    const err = document.getElementById('authErr');
    err.textContent = '';

    if (!email || !email.includes('@')) { err.textContent = 'Введите корректный email'; return; }
    if (!pass || pass.length < 6) { err.textContent = 'Пароль минимум 6 символов'; return; }

    try {
      if (isReg()) {
        if (pass !== pass2) { err.textContent = 'Пароли не совпадают'; return; }
        await FK.signUp(email, pass);
        try { await FK.signIn(email, pass); } catch {}
      } else {
        await FK.signIn(email, pass);
      }
      location.reload();
    } catch (e) {
      err.textContent = (e && e.message) ? e.message : 'Ошибка входа';
    }
  };

  document.getElementById('authForgot').onclick = () => {
    const box = document.getElementById('authResetBox');
    box.style.display = box.style.display === 'flex' ? 'none' : 'flex';
  };

  document.getElementById('resetSend').onclick = async () => {
    const email = document.getElementById('resetEmail').value.trim();
    const peer = document.getElementById('resetPeer').value.trim().toUpperCase();
    const msg = document.getElementById('resetMsg');
    msg.textContent = '';
    if (!email || !/^FK-[A-Z2-9]{5}$/.test(peer)) { msg.textContent = 'Проверьте email и FK-ID'; return; }
    try {
      const { data: prof } = await FK.sb.from('profiles').select('id').eq('peer_id', peer).maybeSingle();
      if (!prof) { msg.textContent = 'Профиль с таким FK-ID не найден'; return; }
      await FK.sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin + '/?reset=1' });
      msg.textContent = 'Ссылка отправлена на почту (если email совпадает).';
    } catch (e) {
      msg.textContent = e.message || 'Не удалось отправить';
    }
  };

  return;
}

/* ===== ПОЛЬЗОВАТЕЛЬ ВОШЁЛ ===== */
const user = session.user;

let profile;
try {
  profile = await FK.ensureProfile(user.id, user.email);
} catch (e) {
  document.body.innerHTML = '<div style="padding:24px;font-family:sans-serif;color:#f3f6f4;background:#070a08;min-height:100vh">Ошибка профиля: ' + (e.message || '') + '</div>';
  return;
}

window.FK_PROFILE = profile;
window.FK_MY_ID = profile.peer_id;
window.FK_USER = user;

localStorage.setItem('fullk_peer_id_v3', profile.peer_id);

/* ===== ЗАПУСК ОСНОВНОГО ПРИЛОЖЕНИЯ ===== */
if (typeof window.FK_BOOT === 'function') {
  try {
    window.FK_BOOT();
  } catch (e) {
    console.error('FK_BOOT error:', e);
  }
} else {
  console.warn('FK_BOOT не определён');
}
})();
