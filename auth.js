(function(){
'use strict';
FK.ensureProfile=async function(userId,email){
  let {data:prof}=await FK.sb.from('profiles').select('*').eq('id',userId).maybeSingle();
  if(prof) return prof;
  let peerId=(email&&email.toLowerCase()===FK.ADMIN_EMAIL)?FK.ADMIN_PEER_ID:(()=>{const c='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';let r='';for(let i=0;i<5;i++)r+=c[Math.floor(Math.random()*c.length)];return 'FK-'+r})();
  const username=(email||'user').split('@')[0].toLowerCase().replace(/[^a-z0-9_]/g,'').slice(0,20)||('user'+Math.floor(Math.random()*9000));
  const ins=await FK.sb.from('profiles').insert({id:userId,peer_id:peerId,username,display_name:username,avatar:null}).select('*').single();
  if(ins.error){const again=await FK.sb.from('profiles').select('*').eq('id',userId).single();return again.data;}
  return ins.data;
};
FK.signUp=async(email,password)=>{const {data,error}=await FK.sb.auth.signUp({email,password});if(error)throw error;return data};
FK.signIn=async(email,password)=>{const {data,error}=await FK.sb.auth.signInWithPassword({email,password});if(error)throw error;return data};
FK.signOut=async()=>{await FK.sb.auth.signOut();location.reload()};
FK.currentSession=async()=>{const {data}=await FK.sb.auth.getSession();return data.session||null};
})();