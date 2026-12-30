// Connection requests, private messages, block and report. The database enforces who can do what.
(function(){
  const $=id=>document.getElementById(id), db=()=>window.MeetMyCruiseDB?.client;
  const REASONS={photo:'Inappropriate photo',harassment:'Harassment or threats',scam:'Scam or asking for money',fake:'Fake profile or impersonation',underage:'May be under 18',other:'Something else'};
  let me=null, links=[], blocked=new Set(), people=new Map(), open=null, timer=null, shown='';
  // Small helper: text is always added as text, never as code.
  function el(tag,props,...kids){const n=Object.assign(document.createElement(tag),props||{});n.append(...kids.filter(k=>k!=null));return n;}
  const button=(text,cls,onclick)=>el('button',{type:'button',className:cls,textContent:text,onclick});
  const other=c=>c.requester_id===me?c.recipient_id:c.requester_id;
  const linkWith=id=>links.find(c=>other(c)===id);
  function say(text,isError){const n=$('connectNote');n.textContent=text||'';n.hidden=!text;n.classList.toggle('bad',Boolean(isError));if(text)n.scrollIntoView({block:'nearest'});}
  const problem=e=>/daily limit/.test(e?.message||'')?'You’ve reached today’s limit. Please try again tomorrow.':/slow down/.test(e?.message||'')?'You’re sending messages very quickly. Please wait a minute.':'That didn’t work. Please refresh and try again.';

  async function refresh(){
    const [a,b]=await Promise.all([db().from('connections').select('id,requester_id,recipient_id,status,created_at').order('created_at',{ascending:false}),db().from('blocks').select('blocked_id')]);
    if(a.error||b.error)throw a.error||b.error;
    links=a.data;blocked=new Set(b.data.map(x=>x.blocked_id));
  }
  async function act(work,done){
    try{const {error}=await work();if(error)throw error;await refresh();await draw();say(done);return true;}
    catch(e){say(problem(e),true);return false;}
  }
  const request=(id,name)=>act(async()=>{
    const old=linkWith(id);
    if(old){const r=await db().from('connections').delete().eq('id',old.id);if(r.error)return r;}
    return db().from('connections').insert({requester_id:me,recipient_id:id});
  },'Your request was sent to '+name+'.');
  const answer=(c,status,text)=>act(()=>db().from('connections').update({status}).eq('id',c.id),text);
  const remove=(c,text)=>act(()=>db().from('connections').delete().eq('id',c.id),text);
  function block(id,name){
    if(!confirm('Block '+name+'? Your connection will end and they won’t be able to message you or send requests. They won’t be told.'))return;
    if(open===id)close();
    act(()=>db().from('blocks').insert({blocker_id:me,blocked_id:id}),name+' is blocked. You can undo this on your Messages page.');
  }
  function report(id,name,about){
    const reason=el('select',{id:'reportReason'},...Object.entries(REASONS).map(([value,textContent])=>el('option',{value,textContent})));
    const details=el('textarea',{id:'reportDetails',rows:4,maxLength:1900,placeholder:'What happened? (optional)'});
    const note=el('p',{className:'field-error'}), d=el('dialog',{className:'connect-dialog'});
    const send=button('Send report','btn',async()=>{
      send.disabled=true;note.textContent='';
      const {error}=await db().from('reports').insert({reported_id:id,reason:reason.value,details:[about,details.value.trim()].filter(Boolean).join('\n')||null});
      if(error){note.textContent=problem(error);send.disabled=false;return;}
      d.close();say('Thank you. We’ve received your report about '+name+'. You can also block them.');
    });
    d.append(el('h3',{textContent:'Report '+name}),el('p',{className:'small',textContent:'Reports are private. '+name+' won’t be told. If you’re in danger, contact local emergency services or your ship’s security team.'}),el('label',{htmlFor:'reportReason',textContent:'What’s wrong?'}),reason,el('label',{htmlFor:'reportDetails',textContent:'Details'}),details,note,el('div',{className:'connect-actions'},send,button('Cancel','btn-link',()=>d.close())));
    d.addEventListener('close',()=>d.remove());document.body.append(d);d.showModal();
  }
  window.MeetMyCruiseReport=report; // also used by the scrapbook
  const more=(id,name,c)=>el('details',{className:'connect-more'},el('summary',{textContent:'More'}),c?.status==='accepted'?button('Remove connection','btn-link',()=>{if(confirm('Remove your connection with '+name+'?')){if(open===id)close();remove(c,'Connection removed.');}}):null,button('Report','btn-link',()=>report(id,name)),button('Block','btn-link',()=>block(id,name)));
  function actions(id,name){
    const c=linkWith(id),mine=c?.requester_id===me,row=el('div',{className:'connect-actions'});
    if(!c||(c.status==='declined'&&!mine))row.append(button('Connect','btn secondary',e=>{e.target.disabled=true;request(id,name).then(ok=>{if(!ok)e.target.disabled=false;});}));
    else if(c.status==='accepted')row.append(el('a',{className:'btn secondary',href:'messages.html?with='+encodeURIComponent(id),textContent:'Message'}));
    else if(mine)row.append(el('span',{className:'tag',textContent:'Request sent'}));
    else row.append(button('Accept','btn secondary',()=>answer(c,'accepted','You’re connected with '+name+'. Say hello!')),button('Decline','btn-link',()=>answer(c,'declined','Request declined. They won’t be told.')));
    row.append(more(id,name,c));return row;
  }

  // Find Cruisers: add buttons to each member card.
  function drawCards(){
    document.querySelectorAll('#profiles [data-id]').forEach(card=>{
      const id=card.dataset.id,name=card.dataset.name;card.querySelector('.connect-slot')?.remove();
      const slot=el('div',{className:'connect-slot'});card.hidden=blocked.has(id);
      if(!me)slot.append(el('a',{className:'btn secondary',href:'signup.html',textContent:'Connect'}));
      else if(id===me)slot.append(el('a',{href:'profile.html',textContent:'This is you. Edit my profile'}));
      else slot.append(actions(id,name));
      card.append(slot);
    });
  }

  // Messages page.
  async function loadPeople(ids){
    const need=[...new Set(ids)].filter(id=>!people.has(id));if(!need.length)return;
    const {data}=await db().from('profiles').select('id,display_name,photo_url,ship').in('id',need);
    (data||[]).forEach(p=>people.set(p.id,p));
  }
  const nameOf=id=>people.get(id)?.display_name||'Member';
  function person(id,...kids){
    const p=people.get(id)||{},img=p.photo_url?el('img',{src:p.photo_url,alt:'',className:'person-photo',onerror(){this.remove();}}):null;
    return el('div',{className:'person'},img,el('div',{className:'person-main'},el('strong',{textContent:nameOf(id)}),p.ship?el('div',{className:'small',textContent:p.ship}):null,...kids));
  }
  const fill=(id,items,empty)=>$(id).replaceChildren(...(items.length?items:[el('p',{className:'small',textContent:empty})]));
  async function drawInbox(){
    await loadPeople([...links.map(other),...blocked]);
    const {data:unread}=await db().from('messages').select('sender_id').eq('recipient_id',me).is('read_at',null).limit(500);
    const waiting={};(unread||[]).forEach(m=>{waiting[m.sender_id]=(waiting[m.sender_id]||0)+1;});
    const inbound=links.filter(c=>c.status==='pending'&&c.recipient_id===me),sent=links.filter(c=>c.status!=='accepted'&&c.requester_id===me),friends=links.filter(c=>c.status==='accepted');
    fill('requests',inbound.map(c=>person(other(c),actions(other(c),nameOf(other(c))))),'No new requests.');
    fill('friends',friends.sort((a,b)=>(waiting[other(b)]||0)-(waiting[other(a)]||0)).map(c=>{const id=other(c);return person(id,el('div',{className:'connect-actions'},button(waiting[id]?'Open ('+waiting[id]+' new)':'Open chat','btn secondary',()=>openChat(id)),more(id,nameOf(id),c)));}),'No connections yet. Find someone on your sailing and send a request.');
    fill('sent',sent.map(c=>person(other(c),el('div',{className:'connect-actions'},el('span',{className:'tag',textContent:'Waiting for a reply'}),c.status==='pending'?button('Cancel request','btn-link',()=>remove(c,'Request cancelled.')):null))),'No requests waiting.');
    $('blockedArea').hidden=!blocked.size;
    fill('blocked',[...blocked].map(id=>person(id,button('Unblock','btn-link',()=>act(()=>db().from('blocks').delete().eq('blocked_id',id),nameOf(id)+' is unblocked.')))),'');
  }
  function close(){open=null;clearInterval(timer);$('chat').hidden=true;$('inbox').hidden=false;}
  async function openChat(id){
    if(linkWith(id)?.status!=='accepted'){say('You can message people once you’re both connected.',true);return;}
    await loadPeople([id]);open=id;shown='';say('');$('chatName').textContent=nameOf(id);$('chatLog').replaceChildren();$('chat').hidden=false;$('inbox').hidden=true;
    await loadChat();$('chatText').focus();clearInterval(timer);timer=setInterval(()=>{if(!document.hidden)loadChat();},5000);
  }
  async function loadChat(){
    const id=open;if(!id)return;
    const {data,error}=await db().from('messages').select('id,sender_id,body,created_at,read_at').or('and(sender_id.eq.'+me+',recipient_id.eq.'+id+'),and(sender_id.eq.'+id+',recipient_id.eq.'+me+')').order('created_at',{ascending:false}).limit(200);
    if(error||open!==id)return;
    const key=data.length+(data[0]?.id||'');if(key===shown)return;shown=key;
    $('chatLog').replaceChildren(...(data.length?data.reverse().map(m=>el('div',{className:'bubble'+(m.sender_id===me?' mine':'')},el('div',{textContent:m.body}),el('div',{className:'when',textContent:new Date(m.created_at).toLocaleString('en-US',{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'})}))):[el('p',{className:'small',textContent:'No messages yet. Say hello!'})]));
    $('chatLog').scrollTop=$('chatLog').scrollHeight;
    if(data.some(m=>m.sender_id===id&&!m.read_at))await db().from('messages').update({read_at:new Date().toISOString()}).eq('sender_id',id).eq('recipient_id',me).is('read_at',null);
  }
  async function sendMessage(e){
    e.preventDefault();const body=$('chatText').value.trim(),b=$('chatSend');if(!body||!open)return;
    b.disabled=true;
    try{const {error}=await db().from('messages').insert({sender_id:me,recipient_id:open,body});if(error)throw error;$('chatText').value='';say('');await loadChat();}
    catch(err){say(/row-level security/.test(err?.message||'')?'Your message wasn’t sent. You’re no longer connected.':problem(err),true);}
    b.disabled=false;$('chatText').focus();
  }
  async function draw(){if($('profiles'))drawCards();if($('inbox'))await drawInbox();}

  document.addEventListener('mmc:members',drawCards);
  document.addEventListener('DOMContentLoaded',async()=>{
    if(!db()||!$('connectNote'))return;
    me=(await db().auth.getSession()).data.session?.user.id||null;
    if($('inbox')){
      if(!me){location.replace('signup.html');return;}
      $('chatForm').addEventListener('submit',sendMessage);
      $('chatText').addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing&&!matchMedia('(pointer: coarse)').matches){e.preventDefault();$('chatForm').requestSubmit();}});
      $('chatBack').onclick=()=>{close();history.replaceState(null,'','messages.html');drawInbox();};
    }
    try{
      if(me)await refresh();
      await draw();
      if($('inbox')){$('inboxLoading').hidden=true;$('inbox').hidden=false;const w=new URLSearchParams(location.search).get('with');if(w)await openChat(w);}
    }catch(e){if($('inboxLoading'))$('inboxLoading').hidden=true;say('We couldn’t load your connections. Please refresh the page.',true);}
  });
})();
