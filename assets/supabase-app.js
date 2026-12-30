(function(){
  const cfg = window.MEETMYCRUISE_SUPABASE || {};
  const ready = Boolean(cfg.url && cfg.publishableKey && window.supabase);
  const client = ready ? window.supabase.createClient(cfg.url, cfg.publishableKey) : null;
  window.MeetMyCruiseDB = { client, ready };
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));

  async function loadProfiles(){
    const el=document.getElementById('profiles'); if(!el || !ready) return;
    const {data,error}=await client.from('profiles').select('*').order('created_at',{ascending:false}).limit(60);
    if(error || !data?.length) return;
    const cards=data.map(p=>`<article class="card profile-card">${p.photo_url?`<img class="profile-photo" src="${esc(p.photo_url)}" alt="Profile photo of ${esc(p.display_name)}">`:''}<h3>${esc(p.display_name)}${p.premium?' ★':''}</h3><p class="small">${esc(p.traveler_type||'Cruiser')}</p>${p.ship?`<p><strong>${esc(p.ship)}</strong>${p.sail_start?`<br>${esc(p.sail_start)}`:''}</p>`:''}<p>${esc(p.bio||'')}</p>${(p.looking_for||[]).map(x=>`<span class="tag">Looking for: ${esc(x)}</span>`).join('')}</article>`).join('');
    el.insertAdjacentHTML('afterbegin',cards);
  }
  async function loadSailings(){
    const el=document.getElementById('sailings'); if(!el || !ready) return;
    const {data,error}=await client.from('sailings').select('*').order('sail_start',{ascending:true}).limit(60);
    if(error || !data?.length) return;
    el.innerHTML=data.map(s=>`<article class="card sailing-card">${s.image_url?`<img class="card-photo" src="${esc(s.image_url)}" alt="">`:''}<h3>${esc(s.title)}</h3><p>${esc(s.ship||'')} ${s.destination?'· '+esc(s.destination):''}<br>${esc(s.sail_start||'')} ${s.ports?'· Ports: '+esc(s.ports):''}</p><p>${esc(s.description||'')}</p></article>`).join('');
  }
  function msg(html){const m=document.getElementById('formMsg'); if(m)m.innerHTML=`<div class="notice">${html}</div>`;}
  async function handleSignup(e){
    if(!ready) return; // app.js preview handler explains activation
    e.preventDefault(); e.stopImmediatePropagation();
    const email=document.getElementById('email').value.trim();
    const password=document.getElementById('password').value;
    const profile={
      display_name:document.getElementById('name').value.trim(),
      ship:document.getElementById('ship').value.trim()||null,
      looking_for:[document.getElementById('lookingFor').value],
      bio:document.getElementById('bio').value.trim()||null
    };
    const {data,error}=await client.auth.signUp({email,password,options:{emailRedirectTo:location.origin+'/signup.html',data:profile}});
    if(error){msg(esc(error.message));return;}
    if(data.user && data.session){
      const {error:pErr}=await client.from('profiles').upsert({id:data.user.id,...profile});
      msg(pErr?esc(pErr.message):'Welcome aboard — your profile is live. <a href="browse.html">Browse cruisers</a>');
    } else {
      msg('Check your email to verify your account, then sign in to finish your profile.');
    }
  }
  async function handleLogin(e){
    e.preventDefault();
    if(!ready){msg('Member sign-in activates once the publishable key is added.');return;}
    const {data,error}=await client.auth.signInWithPassword({email:document.getElementById('loginEmail').value.trim(),password:document.getElementById('loginPassword').value});
    if(error){msg(esc(error.message));return;}
    const meta=data.user.user_metadata||{};
    await client.from('profiles').upsert({id:data.user.id,display_name:meta.display_name||data.user.email.split('@')[0],ship:meta.ship||null,bio:meta.bio||null,looking_for:meta.looking_for||[]});
    msg('Signed in — welcome back. <a href="browse.html">Browse cruisers</a>');
  }
  document.addEventListener('DOMContentLoaded',()=>{
    loadProfiles(); loadSailings();
    document.getElementById('signupForm')?.addEventListener('submit',handleSignup,true);
    document.getElementById('loginForm')?.addEventListener('submit',handleLogin);
  });
})();
