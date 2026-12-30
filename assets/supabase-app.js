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
  // Errors appear under the box that caused them; anything else appears under that form's button.
  const field=id=>document.getElementById(id);
  function clearError(input){input.removeAttribute('aria-invalid');input.removeAttribute('aria-describedby');document.getElementById(input.id+'Error')?.remove();}
  function fieldError(id,text){
    const input=field(id);clearError(input);
    const p=document.createElement('p');p.className='field-error';p.id=id+'Error';p.setAttribute('role','alert');p.textContent=text;
    (input.closest('.pw-wrap')||input).after(p);
    input.setAttribute('aria-invalid','true');input.setAttribute('aria-describedby',p.id);
  }
  function note(id,html,bad){field(id).innerHTML=html?`<div class="notice${bad?' bad':''}">${html}</div>`:'';}
  function check(form,rules){
    form.querySelectorAll('[aria-invalid]').forEach(clearError);
    const failed=rules.filter(([id,ok])=>!ok(field(id)));
    failed.forEach(([id,,text])=>fieldError(id,text));
    if(failed.length)field(failed[0][0]).focus();
    return !failed.length;
  }
  const validEmail=i=>Boolean(i.value.trim())&&i.validity.valid;
  async function busy(form,text,work){
    const b=form.querySelector('[type=submit]'),label=b.textContent;b.disabled=true;b.textContent=text;
    try{await work();}catch(e){note(form.id==='signupForm'?'signupNote':'loginNote','We could not connect. Please try again.',true);}
    finally{b.disabled=false;b.textContent=label;}
  }
  function showSignupError(error){
    const text=esc(error.message), code=error.code||'';
    if(code==='weak_password')return fieldError('password',error.message);
    if(code==='user_already_exists'||code==='email_exists')return fieldError('email','This email already has an account. Sign in below instead.');
    if(code.startsWith('email_address_')||code==='validation_failed')return fieldError('email','We can’t send to that email address. Please check it or use another one.');
    if(code==='over_email_send_rate_limit')return note('signupNote','We can’t send another email right now. If you already signed up, check your inbox and spam folder for our first email. Otherwise, please try again in an hour.',true);
    note('signupNote',text,true);
  }
  async function handleSignup(e){
    if(!ready) return; // app.js preview handler explains activation
    e.preventDefault(); e.stopImmediatePropagation();
    const form=e.target;note('signupNote','');
    if(!check(form,[
      ['name',i=>i.value.trim(),'Please enter your first name.'],
      ['email',validEmail,'Please enter a valid email address.'],
      ['password',i=>i.value.length>=8,'Use at least 8 characters.'],
      ['password2',i=>i.value&&i.value===field('password').value,'The passwords don’t match.']
    ]))return;
    await busy(form,'Creating your profile…',async()=>{
      const profile={
        display_name:field('name').value.trim(),
        ship:field('ship').value.trim()||null,
        looking_for:[field('lookingFor').value],
        bio:field('bio').value.trim()||null
      };
      const {data,error}=await client.auth.signUp({email:field('email').value.trim(),password:field('password').value,options:{emailRedirectTo:location.origin+'/signup.html',data:profile}});
      if(error)return showSignupError(error);
      if(data.user && data.session){
        const {error:pErr}=await client.from('profiles').upsert({id:data.user.id,...profile});
        note('signupNote',pErr?esc(pErr.message):'Welcome aboard — your profile is live. <a href="browse.html">Browse cruisers</a>',Boolean(pErr));
      } else {
        field('password').value=field('password2').value='';
        note('signupNote','Almost there! Check your email and click the link to verify your account, then sign in below. If you already have an account, just sign in.');
      }
    });
  }
  async function handleLogin(e){
    e.preventDefault();
    const form=e.target;note('loginNote','');
    if(!ready){note('loginNote','Member sign-in activates once the publishable key is added.',true);return;}
    if(!check(form,[['loginEmail',validEmail,'Please enter a valid email address.'],['loginPassword',i=>i.value,'Please enter your password.']]))return;
    await busy(form,'Signing in…',async()=>{
      const {data,error}=await client.auth.signInWithPassword({email:field('loginEmail').value.trim(),password:field('loginPassword').value});
      if(error){
        if(error.code==='invalid_credentials')fieldError('loginPassword','That email and password don’t match. Tap Show to check what you typed.');
        else if(error.code==='email_not_confirmed')fieldError('loginEmail','This email isn’t verified yet. Click the link in the email we sent you, then sign in.');
        else note('loginNote',esc(error.message),true);
        return;
      }
      const meta=data.user.user_metadata||{};
      await client.from('profiles').upsert({id:data.user.id,display_name:meta.display_name||data.user.email.split('@')[0],ship:meta.ship||null,bio:meta.bio||null,looking_for:meta.looking_for||[]});
      field('loginPassword').value='';
      msg('Signed in — welcome back. <a href="browse.html">Browse cruisers</a> or <a href="pricing.html">see Premium</a>.');
      field('formMsg').scrollIntoView({block:'center',behavior:'smooth'});
    });
  }
  function setUpForms(){
    document.querySelectorAll('[data-reveal]').forEach(b=>b.addEventListener('click',()=>{
      const input=field(b.dataset.reveal),show=input.type==='password';
      input.type=show?'text':'password';b.textContent=show?'Hide':'Show';
      b.setAttribute('aria-pressed',String(show));b.setAttribute('aria-label',show?'Hide password':'Show password');
    }));
    document.querySelectorAll('#signupForm input,#loginForm input').forEach(i=>i.addEventListener('input',()=>{
      clearError(i);if(i.id==='password'&&field('password2').value===i.value)clearError(field('password2'));
    }));
  }
  document.addEventListener('DOMContentLoaded',()=>{
    loadProfiles(); loadSailings(); setUpForms();
    document.getElementById('signupForm')?.addEventListener('submit',handleSignup,true);
    document.getElementById('loginForm')?.addEventListener('submit',handleLogin);
  });
})();
