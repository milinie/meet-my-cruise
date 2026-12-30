(function(){
  const cfg = window.MEETMYCRUISE_SUPABASE || {};
  const ready = Boolean(cfg.url && cfg.publishableKey && window.supabase);
  const client = ready ? window.supabase.createClient(cfg.url, cfg.publishableKey) : null;
  window.MeetMyCruiseDB = { client, ready };
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));

  const TYPES={solo:'Solo traveler',couple:'Couple',group:'Group',family:'Family'};
  const day=d=>new Date(d+'T12:00:00').toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric'});
  let members=[];
  function profileCard(p){
    const dates=p.sail_start?'Sails '+day(p.sail_start)+(p.sail_end?' – '+day(p.sail_end):''):'';
    return '<article class="card profile-card" data-id="'+esc(p.id)+'" data-name="'+esc(p.display_name)+'">'+(p.photo_url?'<img class="profile-photo" src="'+esc(p.photo_url)+'" alt="Profile photo of '+esc(p.display_name)+'" loading="lazy" onerror="this.remove()">':'')+'<h3>'+esc(p.display_name)+'</h3><p class="small">'+esc(TYPES[p.traveler_type]||'Cruiser')+'</p>'+(p.ship||dates?'<p>'+(p.ship?'<strong>'+esc(p.ship)+'</strong>':'')+(p.ship&&dates?'<br>':'')+esc(dates)+'</p>':'')+(p.bio?'<p>'+esc(p.bio)+'</p>':'')+'<p>'+(p.looking_for||[]).map(x=>'<span class="tag">Looking for: '+esc(x)+'</span>').join('')+'</p></article>';
  }
  function showMembers(){
    const words=field('q').value.toLowerCase().split(/\s+/).filter(Boolean),look=field('looking').value,type=field('type').value;
    const list=members.filter(p=>(look==='All'||(p.looking_for||[]).includes(look))&&(type==='All'||TYPES[p.traveler_type]===type)&&words.every(w=>[p.display_name,p.ship,p.bio,TYPES[p.traveler_type],...(p.looking_for||[])].join(' ').toLowerCase().includes(w)));
    field('profiles').innerHTML=list.map(profileCard).join('');
    document.dispatchEvent(new CustomEvent('mmc:members'));
    field('memberCount').textContent=!members.length?'No members yet. Be the first to create a profile!':!list.length?'No cruisers match yet. Try a wider search.':list.length+(list.length===1?' cruiser':' cruisers');
  }
  async function loadProfiles(){
    if(!field('profiles')||!ready)return;
    field('memberCount').textContent='Loading cruisers…';
    const {data,error}=await client.from('profiles').select('id,display_name,photo_url,bio,traveler_type,looking_for,ship,sail_start,sail_end').order('created_at',{ascending:false}).limit(500);
    if(error){field('memberCount').textContent='We couldn’t load cruisers. Please refresh the page.';return;}
    members=data;showMembers();
    ['q','looking','type'].forEach(id=>field(id).addEventListener('input',showMembers));
  }
  async function loadSailings(){
    const el=document.getElementById('sailings'); if(!el || !ready) return;
    const {data,error}=await client.from('sailings').select('*').order('sail_start',{ascending:true}).limit(60);
    if(error || !data?.length) return;
    el.innerHTML=data.map(s=>`<article class="card sailing-card">${s.image_url?`<img class="card-photo" src="${esc(s.image_url)}" alt="">`:''}<h3>${esc(s.title)}</h3><p>${esc(s.ship||'')} ${s.destination?'· '+esc(s.destination):''}<br>${esc(s.sail_start||'')} ${s.ports?'· Ports: '+esc(s.ports):''}</p><p>${esc(s.description||'')}</p></article>`).join('');
  }
  // Creates the profile on first sign-in only. Later sign-ins leave saved edits alone.
  async function ensureProfile(user){
    const m=user.user_metadata||{};
    return client.from('profiles').upsert({id:user.id,display_name:(m.display_name||user.email.split('@')[0]).slice(0,80),ship:m.ship||null,bio:m.bio||null,looking_for:m.looking_for||[],sail_start:m.sail_start||null,sail_end:m.sail_end||null},{onConflict:'id',ignoreDuplicates:true});
  }
  window.MeetMyCruiseDB.ensureProfile=ensureProfile;
  function goAfterSignIn(){let plan=null;try{plan=sessionStorage.getItem('mmc_plan');}catch(e){}location.assign(plan?'pricing.html':'profile.html');}
  async function skipFormsIfSignedIn(){
    if(!ready||!document.getElementById('signupForm'))return;
    const {data}=await client.auth.getSession();
    if(data.session){await ensureProfile(data.session.user);goAfterSignIn();}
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
      ['password2',i=>i.value&&i.value===field('password').value,'The passwords don’t match.'],
      ['sailEnd',i=>!i.value||!field('sailStart').value||i.value>=field('sailStart').value,'The return date can’t be before the sail date.'],
      ['bio',i=>i.value.trim().length<=1000,'Please keep this under 1,000 characters.']
    ]))return;
    await busy(form,'Creating your profile…',async()=>{
      const profile={
        display_name:field('name').value.trim(),
        ship:field('ship').value.trim()||null,
        looking_for:[field('lookingFor').value],
        bio:field('bio').value.trim()||null,
        sail_start:field('sailStart').value||null,
        sail_end:field('sailEnd').value||null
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
      await ensureProfile(data.user);
      goAfterSignIn();
    });
  }
  async function forgotPassword(e){
    const b=e.currentTarget,form=field('loginForm');note('loginNote','');
    if(!ready||!check(form,[['loginEmail',validEmail,'Enter your email here first, then click Forgot password.']]))return;
    b.disabled=true;
    try{
      const {error}=await client.auth.resetPasswordForEmail(field('loginEmail').value.trim(),{redirectTo:location.origin+'/reset.html'});
      if(!error)note('loginNote','If that email has an account, we’ve sent a link to choose a new password. Check your spam folder too.');
      else note('loginNote',error.code==='over_email_send_rate_limit'?'We just sent an email or have reached our limit. Please check your inbox, or try again later.':esc(error.message),true);
    }catch(err){note('loginNote','We could not connect. Please try again.',true);}
    b.disabled=false;
  }
  async function sendContact(e){
    e.preventDefault();e.stopImmediatePropagation();
    const form=e.target;note('contactNote','');
    if(!ready){note('contactNote','We couldn’t connect. Please refresh and try again.',true);return;}
    const b=form.querySelector('[type=submit]');b.disabled=true;
    try{
      const {error}=await client.from('contact_messages').insert({name:field('cname').value.trim(),email:field('cemail').value.trim(),message:field('cmsg').value.trim()});
      if(error)note('contactNote',/too many/.test(error.message)?'We’ve had a lot of messages today. Please try again later.':'Your message couldn’t be sent. Please check it and try again.',true);
      else{form.reset();note('contactNote','Thank you! We’ve got your message and will reply by email.');}
    }catch(err){note('contactNote','We couldn’t connect. Please try again.',true);}
    b.disabled=false;
  }
  function setUpForms(){
    field('contactForm')?.addEventListener('submit',sendContact,true);
    field('forgotPassword')?.addEventListener('click',forgotPassword);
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
    loadProfiles(); loadSailings(); setUpForms(); skipFormsIfSignedIn();
    document.getElementById('signupForm')?.addEventListener('submit',handleSignup,true);
    document.getElementById('loginForm')?.addEventListener('submit',handleLogin);
  });
})();
