const profiles=[
{name:"Sarah M.",age:58,loc:"Tampa, FL",ship:"Freedom of the Seas",dates:"February 2027 · Eastern Caribbean",type:"Solo traveler",looking:"Cabin share",tags:["Trivia","Beach days","Early dining"],bio:"Loves sea days, snorkeling, trivia nights, and meeting new friends over early dining.",photo:"https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=600&q=75&auto=format&fit=crop"}
];
function render(list){if(window.MeetMyCruiseDB?.ready)return;const el=document.getElementById('profiles');if(!el)return;el.innerHTML=list.length?list.map(p=>`<article class="card profile-card"><div class="example">Example profile</div><img class="profile-photo" src="${p.photo}" alt="Example profile photo of ${p.name}"><h3>${p.name}, ${p.age}</h3><p class="small">${p.loc} · ${p.type}</p><p><strong>${p.ship}</strong><br>${p.dates}</p><p>${p.bio}</p><p><span class="tag">Looking for: ${p.looking}</span></p><p>${p.tags.map(t=>`<span class="tag">${t}</span>`).join('')}</p><a class="btn secondary" href="signup.html">Connect</a></article>`).join(''):'<p>No profiles match those filters yet — try widening your search.</p>'}
function filterProfiles(){const q=(document.getElementById('q')?.value||'').toLowerCase();const look=document.getElementById('looking')?.value||'All';const type=document.getElementById('type')?.value||'All';render(profiles.filter(p=>(look==='All'||p.looking===look)&&(type==='All'||p.type===type)&&JSON.stringify(p).toLowerCase().includes(q)))}
document.addEventListener('DOMContentLoaded',()=>{render(profiles);['q','looking','type'].forEach(id=>document.getElementById(id)?.addEventListener('input',filterProfiles));
const form=document.getElementById('signupForm');form?.addEventListener('submit',e=>{e.preventDefault();document.getElementById('formMsg').innerHTML='<div class="notice"><strong>Thanks for joining MeetMyCruise!</strong> Member accounts are being activated — this preview form does not create an account or store your information yet. We will email you when your profile can go live.</div>';form.reset()});
const contact=document.getElementById('contactForm');contact?.addEventListener('submit',e=>{e.preventDefault();document.getElementById('contactMsg').innerHTML='<div class="notice">Thanks — please email us directly while the contact form is being set up.</div>'})});
// Signed-in members see My profile instead of Join free. The profile page itself checks the sign-in.
document.addEventListener('DOMContentLoaded',()=>{let s=null;try{s=localStorage.getItem('sb-ebucafafwpoluocpfnze-auth-token');}catch(e){}if(s)document.querySelectorAll('.nav a.btn[href="signup.html"]').forEach(a=>{a.href='profile.html';a.textContent='My profile';const m=document.createElement('a');m.href='messages.html';m.textContent='Messages';a.before(m);});});
// Visitor counts (Vercel Web Analytics, no cookies). Addresses are cut at ? and # so member links and sign-in codes are never sent.
// Opening any page once with ?team=1 stops counting that browser; ?team=0 starts again.
(()=>{
  const flag='mmc_team',team=new URLSearchParams(location.search).get('team');
  try{if(team==='1')localStorage.setItem(flag,'1');if(team==='0')localStorage.removeItem(flag);}catch(e){}
  window.va=window.va||function(){(window.vaq=window.vaq||[]).push(arguments);};
  window.va('beforeSend',e=>{try{if(localStorage.getItem(flag))return null;}catch(x){}return {...e,url:e.url.split(/[?#]/)[0]};});
  document.head.append(Object.assign(document.createElement('script'),{defer:true,src:'/_vercel/insights/script.js'}));
})();
