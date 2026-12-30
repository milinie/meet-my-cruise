// Cruise Scrapbook: Premium members add photos, all signed-in members can look. The database enforces both.
(function(){
  const BUCKET='scrapbook-photos', PAGE=24, MAX_EDGE=1600, MAX_FILES=10, MAX_SOURCE=25*1024*1024;
  const $=id=>document.getElementById(id), db=()=>window.MeetMyCruiseDB?.client, files=()=>db().storage.from(BUCKET);
  let me=null, owner=null, picked=[], loaded=0, turn=0, working=false;
  function el(tag,props,...kids){const n=Object.assign(document.createElement(tag),props||{});n.append(...kids.filter(k=>k!=null));return n;}
  const button=(text,cls,onclick)=>el('button',{type:'button',className:cls,textContent:text,onclick});
  function say(text,isError){const n=$('connectNote');n.textContent=text||'';n.hidden=!text;n.classList.toggle('bad',Boolean(isError));if(text)n.scrollIntoView({block:'nearest'});}
  function status(text,isError){$('scrapStatus').textContent=text||'';$('scrapStatus').classList.toggle('error',Boolean(isError));}

  // Shrink to a JPEG on this device. Redrawing also drops embedded data such as GPS location.
  async function shrink(file){
    if(file.size>MAX_SOURCE)throw new Error('is over 25 MB');
    if(file.type&&!file.type.startsWith('image/'))throw new Error('isn’t a photo');
    const url=URL.createObjectURL(file);
    try{
      const img=new Image();
      await new Promise((ok,no)=>{img.onload=ok;img.onerror=()=>no(new Error('can’t be opened by this browser. Try a JPG or PNG'));img.src=url;});
      const s=Math.min(1,MAX_EDGE/Math.max(img.naturalWidth,img.naturalHeight)),c=document.createElement('canvas');
      c.width=Math.max(1,Math.round(img.naturalWidth*s));c.height=Math.max(1,Math.round(img.naturalHeight*s));
      const x=c.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,c.width,c.height);x.drawImage(img,0,0,c.width,c.height);
      const blob=await new Promise(r=>c.toBlob(r,'image/jpeg',0.85));
      if(!blob)throw new Error('couldn’t be prepared');
      return blob;
    }finally{URL.revokeObjectURL(url);}
  }
  function refresh(){$('scrapSave').disabled=working||!picked.length||!$('scrapAgree').checked;$('scrapSave').textContent=picked.length>1?'Add '+picked.length+' photos':'Add photo';$('scrapConfirm').hidden=!picked.length;}
  function drop(p){URL.revokeObjectURL(p.url);p.row.remove();picked=picked.filter(x=>x!==p);if(!picked.length)$('scrapAgree').checked=false;refresh();}
  async function pick(e){
    const list=[...e.target.files];e.target.value='';if(!list.length)return;
    const problems=[],room=MAX_FILES-picked.length;
    status('Preparing your photos…');
    for(const f of list.slice(0,room)){
      try{
        const blob=await shrink(f),p={blob,url:URL.createObjectURL(blob)},n=Date.now()+'-'+Math.random().toString(36).slice(2,8);
        p.caption=el('input',{id:'cap'+n,maxLength:500,placeholder:'e.g. Sunset leaving Cozumel'});
        p.row=el('div',{className:'scrap-pick'},el('img',{src:p.url,alt:'Photo you chose'}),el('div',{},el('label',{htmlFor:p.caption.id,textContent:'Caption (optional)'}),p.caption,button('Remove','btn-link',()=>{if(!working)drop(p);})));
        picked.push(p);$('scrapPicked').append(p.row);
      }catch(err){problems.push(f.name+' '+err.message+'.');}
    }
    if(list.length>room)problems.push('You can add up to '+MAX_FILES+' photos at a time.');
    status(problems.join(' '),Boolean(problems.length));refresh();
  }
  async function save(){
    if(working||!picked.length||!$('scrapAgree').checked)return;
    working=true;refresh();const all=[...picked];let done=0,problem='';
    for(const p of all){
      status('Adding photo '+(done+1)+' of '+all.length+'…');
      try{
        const path=me+'/'+crypto.randomUUID()+'.jpg';
        const up=await files().upload(path,p.blob,{contentType:'image/jpeg',cacheControl:'3600'});if(up.error)throw up.error;
        const {error}=await db().from('scrapbook_photos').insert({owner_id:me,storage_path:path,caption:p.caption.value.trim()||null});
        if(error){await files().remove([path]);throw error;}
        done++;drop(p);
      }catch(e){problem=/photo limit/.test(e?.message||'')?'You’ve reached the limit of 200 photos. Delete some to add more.':/row-level security|unauthorized/i.test(e?.message||'')?'Your Premium membership isn’t active, so photos can’t be added right now.':'Some photos couldn’t be added. Please try again.';break;}
    }
    working=false;refresh();
    status(problem||(done===1?'Your photo is in the scrapbook.':done+' photos are in the scrapbook.'),Boolean(problem));
    if(done)await show(owner);
  }

  const nameOf=p=>p.profiles?.display_name||'Member';
  const when=p=>new Date(p.created_at).toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric'});
  function enlarge(p,src){
    const d=el('dialog',{className:'connect-dialog scrap-view'});
    d.append(el('img',{src,alt:p.caption||'Cruise photo by '+nameOf(p)}),p.caption?el('p',{textContent:p.caption}):null,button('Close','btn secondary',()=>d.close()));
    d.addEventListener('click',e=>{if(e.target===d)d.close();});d.addEventListener('close',()=>d.remove());document.body.append(d);d.showModal();
  }
  function editCaption(p,card){
    const input=el('input',{id:'edit'+p.id,value:p.caption||'',maxLength:500}),form=el('form',{},el('label',{htmlFor:'edit'+p.id,textContent:'Caption'}),input,el('div',{className:'connect-actions'},el('button',{type:'submit',className:'btn secondary',textContent:'Save'}),button('Cancel','btn-link',()=>form.replaceWith(details(p,card)))));
    form.onsubmit=async e=>{
      e.preventDefault();const caption=input.value.trim()||null;
      const {data,error}=await db().from('scrapbook_photos').update({caption}).eq('id',p.id).select('id');
      if(error||!data?.length){say('Your caption couldn’t be saved. Please try again.',true);return;}
      p.caption=caption;form.replaceWith(details(p,card));say('Your caption is saved.');
    };
    card.querySelector('figcaption').replaceWith(form);input.focus();
  }
  async function removePhoto(p,card){
    if(!confirm('Delete this photo from your scrapbook? This can’t be undone.'))return;
    const {data,error}=await db().from('scrapbook_photos').delete().eq('id',p.id).select('id');
    if(error||!data?.length){say('That photo couldn’t be deleted. Please try again.',true);return;}
    const gone=await files().remove([p.storage_path]);if(gone.error)await files().remove([p.storage_path]);
    card.remove();loaded--;say('Your photo was deleted.');if(!$('scrapGrid').children.length)empty();
  }
  function details(p,card){
    const mine=p.owner_id===me;
    return el('figcaption',{},p.caption?el('div',{textContent:p.caption}):null,
      el('div',{className:'small'},mine?'You':el('a',{href:'scrapbook.html?member='+encodeURIComponent(p.owner_id),textContent:nameOf(p)}),' · '+when(p)),
      el('div',{className:'connect-actions'},mine?button('Edit caption','btn-link',()=>editCaption(p,card)):button('Report','btn-link',()=>window.MeetMyCruiseReport(p.owner_id,nameOf(p),'Scrapbook photo '+p.id)),mine?button('Delete','btn-link',()=>removePhoto(p,card)):null));
  }
  function photoCard(p,src){
    const card=el('figure',{className:'card scrap'}),open=button('','scrap-open',()=>enlarge(p,src));
    open.append(el('img',{className:'card-photo',src,alt:p.caption||'Cruise photo by '+nameOf(p),loading:'lazy'}));open.setAttribute('aria-label','View larger: '+(p.caption||'photo by '+nameOf(p)));
    card.append(open,details(p,card));return card;
  }
  function empty(){$('scrapEmpty').textContent=owner===me?'You haven’t added any photos yet.':owner?'No photos to show here yet.':'No photos yet. The first cruise memories will appear here.';$('scrapEmpty').hidden=false;}
  async function more(){
    const now=turn;$('scrapMore').disabled=true;
    let q=db().from('scrapbook_photos').select('id,owner_id,storage_path,caption,created_at,profiles(display_name)');
    if(owner)q=q.eq('owner_id',owner);
    const {data,error}=await q.order('created_at',{ascending:false}).order('id').range(loaded,loaded+PAGE);
    if(now!==turn)return;
    $('scrapMore').disabled=false;
    if(error){say('We couldn’t load the scrapbook. Please refresh the page.',true);return;}
    const page=data.slice(0,PAGE);
    // The files are private, so each photo gets a link that works for one hour.
    const links=page.length?await files().createSignedUrls(page.map(p=>p.storage_path),3600):{data:[]};
    if(now!==turn)return;
    if(links.error){say('We couldn’t load the photos. Please refresh the page.',true);return;}
    const src=Object.fromEntries(links.data.map(l=>[l.path,l.signedUrl]));
    $('scrapGrid').append(...page.filter(p=>src[p.storage_path]).map(p=>photoCard(p,src[p.storage_path])));
    loaded+=page.length;$('scrapMore').hidden=data.length<=PAGE;$('scrapEmpty').hidden=true;if(!$('scrapGrid').children.length)empty();
  }
  async function show(id){
    turn++;owner=id;loaded=0;$('scrapGrid').replaceChildren();$('scrapMore').hidden=true;$('scrapEmpty').hidden=true;
    $('showAll').setAttribute('aria-pressed',String(!id));$('showMine').setAttribute('aria-pressed',String(id===me));
    await more();
  }
  document.addEventListener('DOMContentLoaded',async()=>{
    if(!$('scrapGrid')||!db())return;
    me=(await db().auth.getSession()).data.session?.user.id||null;
    if(!me)return;
    $('scrapGuest').hidden=true;$('scrapMember').hidden=false;
    $('scrapCamera').onclick=()=>$('scrapCameraFile').click();$('scrapChoose').onclick=()=>$('scrapFiles').click();
    ['scrapCameraFile','scrapFiles'].forEach(id=>$(id).addEventListener('change',pick));
    $('scrapAgree').onchange=refresh;$('scrapSave').onclick=save;$('scrapMore').onclick=more;
    const tab=id=>{say('');history.replaceState(null,'','scrapbook.html');$('scrapWhose').hidden=true;show(id);};
    $('showAll').onclick=()=>tab(null);$('showMine').onclick=()=>tab(me);
    const {data:p}=await db().from('profiles').select('premium').eq('id',me).maybeSingle();
    $('scrapAdd').hidden=!p?.premium;$('scrapUpgrade').hidden=Boolean(p?.premium);
    const w=new URLSearchParams(location.search).get('member'),who=/^[0-9a-f-]{36}$/i.test(w||'')?w:null;
    if(who&&who!==me){const {data:o}=await db().from('profiles').select('display_name').eq('id',who).maybeSingle();$('scrapWhose').textContent='Photos from '+(o?.display_name||'this member');$('scrapWhose').hidden=false;}
    await show(who);
  });
})();
