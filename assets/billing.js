// Premium buttons on the pricing page. Status shown here is for display; the database decides access.
(function(){
  const $=s=>document.querySelector(s), db=()=>window.MeetMyCruiseDB?.client, KEY='mmc_plan';
  let session=null;
  // Set to true when Premium is ready to sell on the live site.
  const CHECKOUT_LIVE=false, OPEN=CHECKOUT_LIVE||!/(^|\.)meetmycruise\.com$/.test(location.hostname);
  const date=v=>new Date(v).toLocaleDateString('en-US',{month:'long',day:'numeric',year:'numeric'});
  function say(text,isError){const el=$('#billingMsg');el.textContent=text;el.hidden=!text;el.classList.toggle('billing-error',Boolean(isError));}
  const store={get(){try{return sessionStorage.getItem(KEY);}catch(e){return null;}},set(v){try{v?sessionStorage.setItem(KEY,v):sessionStorage.removeItem(KEY);}catch(e){}}};

  async function post(path,body,button){
    const label=button.textContent;button.disabled=true;button.textContent='One moment…';say('');
    try{
      const {data}=await db().auth.getSession();
      const r=await fetch(path,{method:'POST',headers:{'Content-Type':'application/json',Authorization:`Bearer ${data.session?.access_token||''}`},body:JSON.stringify(body||{})});
      const out=await r.json().catch(()=>({}));
      if(!r.ok||!out.url)throw new Error(out.error||'Premium is not open yet. Please check back soon.');
      if(body?.plan)buying(true);
      location.assign(out.url);
    }catch(e){say(e instanceof TypeError?'We could not connect. Please try again.':e.message,true);button.disabled=false;button.textContent=label;}
  }
  // Shown at the top of the page, where people land after paying.
  function banner(title,text){
    const el=$('#premiumWelcome'),strong=document.createElement('strong');strong.textContent=title;
    el.replaceChildren(strong,text);el.hidden=false;window.scrollTo({top:0});
  }
  function welcome(){buying(false);banner('Welcome to Premium!','Your payment is confirmed and your membership is on. You can manage or cancel it anytime on this page.');}
  // Remembers that this tab went to checkout, so the welcome shows even if the return address is lost.
  function buying(on){try{if(on===undefined)return sessionStorage.getItem('mmc_buying')==='1';on?sessionStorage.setItem('mmc_buying','1'):sessionStorage.removeItem('mmc_buying');}catch(e){return false;}}
  async function load(){
    const {data}=await db().from('subscriptions').select('status,plan,current_period_end,cancel_at').eq('user_id',session.user.id).maybeSingle();
    return data;
  }
  function show(sub){
    const premium=Boolean(sub&&['active','trialing','past_due'].includes(sub.status));
    $('#planButtons').hidden=premium||!OPEN;$('#comingSoon').hidden=premium||OPEN;$('#premiumMember').hidden=!premium;
    if(premium)$('#premiumStatus').textContent=sub.status==='past_due'?'Your last payment didn’t go through. Please update your card to keep Premium.':sub.cancel_at?`Premium is cancelled and stays on until ${date(sub.cancel_at)}.`:`You’re a Premium member. Your ${sub.plan==='year'?'yearly':'monthly'} plan renews ${date(sub.current_period_end)}.`;
    return premium;
  }
  async function afterCheckout(){
    banner('Thank you!','We’re confirming your payment. This usually takes a few seconds.');
    for(let i=0;i<15;i++){if(show(await load())){welcome();return;}await new Promise(r=>setTimeout(r,2000));}
    banner('Thank you!','Your payment is taking longer than usual to confirm. Please refresh in a few minutes. You don’t need to pay again.');
  }
  document.addEventListener('DOMContentLoaded',async()=>{
    if(!$('#planButtons')||!db())return;
    show(null);
    document.querySelectorAll('[data-plan]').forEach(b=>b.addEventListener('click',()=>{
      if(session)return post('/api/create-checkout',{plan:b.dataset.plan},b);
      store.set(b.dataset.plan);location.assign('signup.html?plan=premium');
    }));
    $('#manageBilling').addEventListener('click',e=>post('/api/billing-portal',{},e.currentTarget));
    session=(await db().auth.getSession()).data.session;
    const result=new URLSearchParams(location.search).get('checkout');
    if(result)history.replaceState(null,'','pricing.html');
    if(!session)return;
    if(result==='success'){store.set(null);return afterCheckout();}
    const premium=show(await load());
    if(premium&&buying())return welcome();
    if(result==='cancelled'){buying(false);say('Checkout was cancelled. You have not been charged.');}
    else if(!premium&&store.get()){say('You’re signed in. Choose your plan to continue.');store.set(null);}
  });
})();
