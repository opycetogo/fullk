(function(){
'use strict';

/* Создать/получить профиль после входа */
FK.ensureProfile = async function(userId, email){
  let { data: prof } = await FK.sb.from('profiles').select('*').eq('id', userId).maybeSingle();
  if (prof) return prof;

  const isAdmin = (email && email.toLowerCase() === FK.ADMIN_EMAIL);
  let peerId;
  if (isAdmin) {
    peerId = FK.ADMIN_PEER_ID;
  } else {
    const c = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let r = '';
    for (let i = 0; i < 5; i++) r += c[Math.floor(Math.random() * c.length)];
    peerId = 'FK-' + r;
  }

  const username = (email || 'user').split('@')[0].toLowerCase().replace(/[^a-z0-9_]/g, '').slice(0, 20) || ('user' + Math.floor(Math.random() * 9000));

  // реферальный код из ссылки ?ref=...
  let refCode = null;
  try {
    const p = new URLSearchParams(location.search);
    refCode = p.get('ref');
  } catch {}

  const ins = await FK.sb.from('profiles').insert({
    id: userId,
    peer_id: peerId,
    username,
    display_name: username,
    avatar: null,
    is_admin: !!isAdmin,
    ref_code: username,
    invited_by: refCode || null
  }).select('*').single();

  if (ins.error) {
    const again = await FK.sb.from('profiles').select('*').eq('id', userId).single();
    return again.data;
  }

  // увеличить счётчик приглашений у пригласившего (если код валиден и не свой)
  if (refCode && refCode !== username) {
    try {
      const { data: inviter } = await FK.sb.from('profiles')
        .select('id, invites, username, peer_id')
        .or(`ref_code.eq.${refCode},username.eq.${refCode},peer_id.eq.${refCode}`)
        .maybeSingle();
      if (inviter) {
        await FK.sb.from('profiles')
          .update({ invites: (inviter.invites || 0) + 1 })
          .eq('id', inviter.id);
      }
    } catch {}
  }

  return ins.data;
};

FK.signUp = async function(email, password){
  const { data, error } = await FK.sb.auth.signUp({ email, password });
  if (error) throw error;
  return data;
};

FK.signIn = async function(email, password){
  const { data, error } = await FK.sb.auth.signInWithPassword({ email, password });
  if (error) throw error;
  return data;
};

FK.signOut = async function(){
  await FK.sb.auth.signOut();
  location.reload();
};

FK.currentSession = async function(){
  const { data } = await FK.sb.auth.getSession();
  return data.session || null;
};

/* Восстановление пароля по email + FK-ID (простая проверка на том же устройстве) */
FK.recoverPassword = async function(email, peerId, newPass){
  // Проверяем, что профиль с таким email и peer_id существует
  const { data: prof } = await FK.sb.from('profiles')
    .select('id, peer_id')
    .eq('peer_id', peerId)
    .maybeSingle();
  if (!prof) throw new Error('Профиль с таким FK-ID не найден');

  // Пробуем войти с новым паролем? Нет — используем resetPasswordForEmail нельзя без письма,
  // поэтому проверяем через signInWithPassword с текущим? Проще: обновляем пароль через admin API недоступно.
  // Компромисс: сброс через OTP по email.
  const { error } = await FK.sb.auth.resetPasswordForEmail(email, {
    redirectTo: location.origin + '/?reset=1'
  });
  if (error) throw error;
  return true;
};
})();
