// Choose a new password after opening the link in the reset email.
(function(){
  const $=id=>document.getElementById(id), db=()=>window.MeetMyCruiseDB?.client;
  const say=(text,isError)=>{$('resetStatus').textContent=text;$('resetStatus').classList.toggle('error',Boolean(isError));};
  document.addEventListener('DOMContentLoaded',async()=>{
    if(!$('resetForm'))return;
    // getSession waits for the sign-in details in the emailed link to be read.
    const {data}=db()?await db().auth.getSession():{data:{}};
    $('resetLoading').hidden=true;
    if(!data.session){$('resetExpired').hidden=false;return;}
    $('resetForm').hidden=false;
    $('resetForm').addEventListener('submit',async e=>{
      e.preventDefault();
      const a=$('newPassword').value,b=$('newPassword2').value,btn=$('resetSave');
      if(a.length<8)return say('Use at least 8 characters.',true);
      if(a!==b)return say('The passwords don’t match.',true);
      btn.disabled=true;say('Saving…');
      try{
        const {error}=await db().auth.updateUser({password:a});
        if(error)throw error;
        $('resetForm').hidden=true;$('resetDone').hidden=false;
      }catch(err){
        say(err.code==='same_password'?'That’s your current password. Please choose a different one.':err.code?err.message:'We could not connect. Please try again.',true);btn.disabled=false;
      }
    });
  });
})();
