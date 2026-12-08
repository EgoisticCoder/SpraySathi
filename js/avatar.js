const AVATAR_STATES=['idle','listening','thinking','speaking','danger'];
const AVATAR_GENDERS=['male','female'];
const assetUrl=(state,gender)=>`${new URL(`./brand/avatar/avatar-${state}-${gender}.webp`,document.baseURI).href}?v=2`;

// Warm the browser cache immediately; the service worker also precaches every variant.
for(const gender of AVATAR_GENDERS)for(const state of AVATAR_STATES){const image=new Image();image.src=assetUrl(state,gender);}

class KisanAvatar extends HTMLElement{
  static observedAttributes=['state','gender','level'];
  constructor(){super();this.lastState='';this.dangerToken=0;}
  connectedCallback(){
    this.classList.add('kisan-avatar');
    this.innerHTML='<span class="avatar-frame"><img class="avatar-image" alt="Kisan Sathi farmer companion"><span class="avatar-ripples" aria-hidden="true"></span><span class="avatar-thinking-arc" aria-hidden="true"></span><span class="avatar-soundwave" aria-hidden="true"><i></i><i></i><i></i><i></i></span></span>';
    this.update();
  }
  attributeChangedCallback(){if(this.isConnected)this.update();}
  update(){
    const state=AVATAR_STATES.includes(this.getAttribute('state'))?this.getAttribute('state'):'idle';
    const gender=AVATAR_GENDERS.includes(this.getAttribute('gender'))?this.getAttribute('gender'):'female';
    const level=Math.max(0,Math.min(1,Number(this.getAttribute('level'))||0));
    const image=this.querySelector('.avatar-image');if(!image)return;
    const src=assetUrl(state,gender);
    this.dataset.state=state;this.dataset.gender=gender;this.style.setProperty('--mic-level',String(level));
    if(image.dataset.src!==src){image.dataset.src=src;image.classList.remove('avatar-ready');image.onload=()=>{this.dataset.loaded='true';document.getElementById('avatarFallback')?.setAttribute('hidden','');requestAnimationFrame(()=>image.classList.add('avatar-ready'));};image.onerror=()=>{this.dataset.loaded='error';image.alt='Kisan Sathi avatar image could not be loaded';document.getElementById('avatarFallback')?.removeAttribute('hidden');};image.src=src;}
    image.alt=`${gender==='female'?'Woman':'Man'} farmer companion, ${state}`;
    if(state==='danger'&&this.lastState!=='danger'){
      this.classList.remove('avatar-shake');void this.offsetWidth;this.classList.add('avatar-shake');
      const token=++this.dangerToken;setTimeout(()=>{if(token===this.dangerToken)this.classList.remove('avatar-shake');},320);
    }
    this.lastState=state;
  }
}
if(!customElements.get('kisan-avatar'))customElements.define('kisan-avatar',KisanAvatar);
