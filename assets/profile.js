// My profile: edit details, and add, change or remove a photo.
(function(){
  const BUCKET='profile-photos', SIZE=640, MAX_SOURCE=25*1024*1024;
  const $=id=>document.getElementById(id), db=()=>window.MeetMyCruiseDB.client;
  let user=null, photoUrl=null, picked=null, working=false;

  function status(id,text,isError){const el=$(id);el.textContent=text||'';el.classList.toggle('error',Boolean(isError));}
  function preview(src){
    const img=$('photoImg');img.hidden=!src;img.previousElementSibling.style.display=src?'none':'';
    if(src)img.src=src;else img.removeAttribute('src');
    $('removePhoto').hidden=!src;$('removePhoto').textContent=picked?'Cancel':'Remove photo';
  }
  function setPicked(photo){
    picked=photo;preview(photo?photo.dataUrl:photoUrl);
    $('photoConfirm').hidden=!photo;$('photoAgree').checked=false;refresh();
    status('photoStatus',photo?'Tick the box, then save your photo.':'');
  }
  function refresh(){$('savePhoto').disabled=working||!picked||!$('photoAgree').checked;}

  // Center-crop to a square JPEG. Redrawing also drops embedded data such as GPS location.
  async function toSquare(source,w,h){
    const side=Math.min(w,h);if(side<100)throw new Error('That photo is too small. Please choose a larger one.');
    const c=document.createElement('canvas');c.width=c.height=SIZE;
    const x=c.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,SIZE,SIZE);
    // Portrait photos: keep the crop toward the top, where faces usually are.
    x.drawImage(source,(w-side)/2,h>w?(h-side)*0.3:0,side,side,0,0,SIZE,SIZE);
    const blob=await new Promise(r=>c.toBlob(r,'image/jpeg',0.86));
    if(!blob)throw new Error('We could not process that photo. Please try another.');
    return {blob,dataUrl:c.toDataURL('image/jpeg',0.86)};
  }
  async function fromFile(file){
    if(file.size>MAX_SOURCE)throw new Error('That photo is over 25 MB. Please choose a smaller one.');
    if(file.type&&!file.type.startsWith('image/'))throw new Error('Please choose a photo file.');
    const url=URL.createObjectURL(file);
    try{
      const img=new Image();
      await new Promise((ok,no)=>{img.onload=ok;img.onerror=()=>no(new Error('This browser cannot open that photo type. Please try a JPG or PNG.'));img.src=url;});
      return await toSquare(img,img.naturalWidth,img.naturalHeight);
    }finally{URL.revokeObjectURL(url);}
  }
  // Phones open their own camera app. Computers get a small webcam window.
  async function openCamera(){
    if(matchMedia('(pointer: coarse)').matches||!navigator.mediaDevices?.getUserMedia||!window.HTMLDialogElement){$('cameraFile').click();return;}
    let stream;
    try{stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:'user',width:{ideal:1280}},audio:false});}
    catch(e){status('photoStatus',e.name==='NotAllowedError'?'Camera access is blocked. Allow it in your browser settings, or choose a photo instead.':'No camera was found. Please choose a photo instead.',true);return;}
    const d=document.createElement('dialog');d.className='camera-dialog';d.setAttribute('aria-label','Take a profile photo');
    d.innerHTML='<video autoplay playsinline muted></video><div class="photo-actions"><button class="btn" type="button" disabled>Take photo</button><button class="btn-link" type="button">Cancel</button></div>';
    document.body.append(d);
    const v=d.querySelector('video'),[snap,cancel]=d.querySelectorAll('button');v.srcObject=stream;v.onloadeddata=()=>{snap.disabled=false;};
    d.addEventListener('close',()=>{stream.getTracks().forEach(t=>t.stop());d.remove();});
    cancel.onclick=()=>d.close();
    snap.onclick=async()=>{try{setPicked(await toSquare(v,v.videoWidth,v.videoHeight));}catch(e){status('photoStatus',e.message,true);}d.close();};
    d.showModal();
  }

  const files=()=>db().storage.from(BUCKET);
  const pathOf=url=>{const m='/object/public/'+BUCKET+'/',i=(url||'').indexOf(m);return i<0?null:decodeURIComponent(url.slice(i+m.length).split('?')[0]);};
  async function update(values,problem){
    const {data,error}=await db().from('profiles').update({...values,updated_at:new Date().toISOString()}).eq('id',user.id).select('id');
    if(error||!data?.length)throw new Error(problem);
  }
  async function savePhoto(){
    const path=user.id+'/'+Date.now()+'.jpg', old=pathOf(photoUrl);
    const {error}=await files().upload(path,picked.blob,{contentType:'image/jpeg',cacheControl:'3600'});
    if(error)throw new Error('Your photo could not be uploaded. Please try again.');
    const url=files().getPublicUrl(path).data.publicUrl;
    try{await update({photo_url:url},'Your photo could not be saved. Please try again.');}catch(e){await files().remove([path]);throw e;}
    photoUrl=url;if(old)await files().remove([old]);
  }
  async function removePhoto(){
    const old=pathOf(photoUrl);await update({photo_url:null},'Your photo could not be removed. Please try again.');
    photoUrl=null;if(old)await files().remove([old]);
  }
  async function photoJob(job,doing,done){
    if(working)return;working=true;refresh();status('photoStatus',doing);
    try{await job();setPicked(null);status('photoStatus',done);}
    catch(e){status('photoStatus',e instanceof TypeError?'We could not connect. Please try again.':e.message,true);}
    finally{working=false;refresh();}
  }

  function count(){$('bioCount').textContent=$('pBio').value.length+' of 1,000 characters';}
  async function saveProfile(e){
    e.preventDefault();
    const name=$('pName').value.trim(),start=$('pStart').value||null,end=$('pEnd').value||null,b=$('saveProfile');
    if(!name){status('profileStatus','Please enter your first name.',true);$('pName').focus();return;}
    if(start&&end&&end<start){status('profileStatus','The return date can’t be before the sail date.',true);$('pEnd').focus();return;}
    b.disabled=true;status('profileStatus','Saving…');
    try{
      await update({display_name:name,traveler_type:$('pType').value||null,ship:$('pShip').value.trim()||null,sail_start:start,sail_end:end,looking_for:[...document.querySelectorAll('[name=look]:checked')].map(i=>i.value),bio:$('pBio').value.trim()||null},'Your changes could not be saved. Please try again.');
      status('profileStatus','Your changes are saved.');
    }catch(err){status('profileStatus',err instanceof TypeError?'We could not connect. Please try again.':err.message,true);}
    b.disabled=false;
  }
  // Email alerts are on unless the member turns them off.
  async function loadAlerts(){
    const {data,error}=await db().from('email_preferences').select('alerts').eq('user_id',user.id).maybeSingle();
    if(error){status('alertStatus','Your email choice could not be loaded. Please refresh the page.',true);return;}
    $('alertChoice').checked=data?data.alerts:true;$('alertChoice').disabled=false;
  }
  async function saveAlerts(){
    const box=$('alertChoice'),on=box.checked;box.disabled=true;status('alertStatus','Saving…');
    let failed=true;try{failed=Boolean((await db().from('email_preferences').upsert({user_id:user.id,alerts:on},{onConflict:'user_id'})).error);}catch(e){}
    if(failed)box.checked=!on;box.disabled=false;
    status('alertStatus',failed?'Your choice could not be saved. Please try again.':on?'Email alerts are on.':'Email alerts are off.',failed);
  }
  async function load(){
    const {data:auth}=await db().auth.getSession();
    if(!auth.session){location.replace('signup.html');return;}
    user=auth.session.user;
    await window.MeetMyCruiseDB.ensureProfile(user);
    const {data:p,error}=await db().from('profiles').select('*').eq('id',user.id).maybeSingle();
    if(error||!p)throw new Error('profile');
    photoUrl=p.photo_url;setPicked(null);
    $('pName').value=p.display_name||'';$('pType').value=p.traveler_type||'';$('pShip').value=p.ship||'';$('pStart').value=p.sail_start||'';$('pEnd').value=p.sail_end||'';$('pBio').value=p.bio||'';count();
    document.querySelectorAll('[name=look]').forEach(i=>{i.checked=(p.looking_for||[]).includes(i.value);});
    const link=document.createElement('a');link.href='pricing.html';link.textContent=p.premium?'Manage subscription':'See Premium';
    $('planLine').replaceChildren(p.premium?'Premium member · ':'Free member · ',link);
    $('loading').hidden=true;$('profileArea').hidden=false;
    await loadAlerts();if(location.hash==='#email-alerts')$('email-alerts').scrollIntoView();
  }
  document.addEventListener('DOMContentLoaded',()=>{
    if(!$('profileForm'))return;
    const failed=()=>{$('loading').textContent='Your profile could not be loaded. Please refresh the page.';};
    if(!db()){failed();return;}
    $('takePhoto').onclick=openCamera;$('choosePhoto').onclick=()=>$('libraryFile').click();
    ['cameraFile','libraryFile'].forEach(id=>$(id).addEventListener('change',async e=>{const f=e.target.files[0];if(!f)return;status('photoStatus','Preparing your photo…');try{setPicked(await fromFile(f));}catch(err){status('photoStatus',err.message,true);}e.target.value='';}));
    $('photoAgree').onchange=refresh;$('alertChoice').onchange=saveAlerts;
    $('photoImg').onerror=()=>{if(!picked)preview(null);};
    $('savePhoto').onclick=()=>photoJob(savePhoto,'Saving your photo…','Your photo is saved.');
    $('removePhoto').onclick=()=>{if(picked)setPicked(null);else if(confirm('Remove your profile photo?'))photoJob(removePhoto,'Removing…','Your photo was removed.');};
    $('profileForm').addEventListener('submit',saveProfile);$('profileForm').addEventListener('input',()=>status('profileStatus',''));$('pBio').addEventListener('input',count);
    $('signOutBtn').onclick=async()=>{await db().auth.signOut();location.assign('index.html');};
    load().catch(failed);
  });
})();
