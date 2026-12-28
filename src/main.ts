import { wireCheckout } from './payment'

  var d=new Date();
  document.getElementById('urgency-date')!.textContent=d.getDate()+'/'+(d.getMonth()+1)+'/'+d.getFullYear();

  /* cronômetro: até o fim do dia */
  function pad(n: number){return n<10?'0'+n:''+n}
  function tick(){
    var now=new Date(),end=new Date();
    end.setHours(23,59,59,999);
    var diff=Math.max(0,end.getTime()-now.getTime());
    var h=pad(Math.floor(diff/3600000)),m=pad(Math.floor(diff%3600000/60000)),s=pad(Math.floor(diff%60000/1000));
    document.querySelectorAll('.t-h').forEach(function(e){e.textContent=h});
    document.querySelectorAll('.t-m').forEach(function(e){e.textContent=m});
    document.querySelectorAll('.t-s').forEach(function(e){e.textContent=s});
  }
  tick();setInterval(tick,1000);
/* UTMs + checkout */
  var KEY='_lowify_utm_params';
  var keys=['utm_source','utm_medium','utm_campaign','utm_term','utm_content','utm_id','fbclid','gclid','ref','src','sck','xcod','ttclid','li_fat_id'];
  const params: Record<string, string> = {};
  try{Object.assign(params, JSON.parse(localStorage.getItem(KEY)||'{}'))}catch(e){}
  function search(){
    try{if(location.search)return location.search}catch(e){}
    try{if(window.top!==window&&window.top?.location.search)return window.top.location.search}catch(e){}
    try{if(document.referrer)return new URL(document.referrer).search}catch(e){}
    return '';
  }
  try{
    new URLSearchParams(search()).forEach(function(v,k){
      if(v&&(k.indexOf('utm_')===0||keys.indexOf(k.toLowerCase())>-1))params[k]=v;
    });
    localStorage.setItem(KEY,JSON.stringify(params));
  }catch(e){}

const sheet=document.querySelector<HTMLDialogElement>('#sheet')!
const view=document.querySelector<HTMLDialogElement>('#view')!
document.querySelectorAll<HTMLButtonElement>('.q button').forEach(b=>{
 b.setAttribute('aria-expanded','false')
 b.onclick=()=>{let on=b.parentElement!.classList.toggle('open');b.setAttribute('aria-expanded',String(on));(b.nextElementSibling as HTMLElement).style.maxHeight=on?'800px':'0'}
})
document.querySelectorAll<HTMLButtonElement>('.zoom').forEach(b=>{
 b.setAttribute('aria-label','Ampliar: '+(b.firstElementChild as HTMLImageElement).alt)
 b.onclick=()=>{let img=view.querySelector<HTMLImageElement>('img')!;img.src=(b.firstElementChild as HTMLImageElement).src;img.alt=(b.firstElementChild as HTMLImageElement).alt;view.showModal();view.scrollTop=0}
})
for(let d of [sheet,view]){
 d.querySelector<HTMLButtonElement>('.close')!.onclick=()=>d.close()
 d.onclick=e=>{let r=d.getBoundingClientRect();if(e.target===d&&(e.clientY<r.top||e.clientY>r.bottom||e.clientX<r.left||e.clientX>r.right))d.close()}
}
const floatingOffer = document.querySelector<HTMLAnchorElement>('.floating-offer')!
const packagesSection = document.getElementById('pacotes')!
function updateFloatingOffer(){
 const pastFirstScreen = window.scrollY >= window.innerHeight
 const beforePackages = packagesSection.getBoundingClientRect().top >= window.innerHeight
 floatingOffer.hidden = !(pastFirstScreen && beforePackages)
}
window.addEventListener('scroll', updateFloatingOffer, {passive:true})
window.addEventListener('resize', updateFloatingOffer)
window.addEventListener('pageshow', updateFloatingOffer)
window.addEventListener('load', updateFloatingOffer)
updateFloatingOffer()
document.querySelectorAll<HTMLAnchorElement>('a.main, .floating-offer').forEach(a=>a.onclick=e=>{
 e.preventDefault()
 const section=packagesSection
 section.setAttribute('tabindex','-1')
 section.focus({preventScroll:true})
 section.scrollIntoView({block:'start',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'})
})

wireCheckout(sheet, params)
