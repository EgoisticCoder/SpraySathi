const copy = {
  hi: { title: 'आपका खेत का साथी', intro: 'अपनी भाषा चुनें। बड़े माइक पर टैप करके फसल, दवा और टंकी का साइज़ बोलें। मिलाने से पहले जवाब जाँचें।', label: 'अपनी भाषा चुनें', steps: ['पहले फसल चुनें', 'दवा और स्प्रेयर की टंकी का साइज़ बोलें', 'मिलाने से पहले दवा जाँचें'], start: 'ऐप शुरू करें' },
  bn: { title: 'আপনার মাঠের সাথী', intro: 'আপনার ভাষা বেছে নিন। বড় মাইকে ট্যাপ করে ফসল, ওষুধ ও ট্যাংকের মাপ বলুন। মেশানোর আগে উত্তর মিলিয়ে নিন।', label: 'আপনার ভাষা বেছে নিন', steps: ['আগে ফসল বেছে নিন', 'ওষুধ ও স্প্রেয়ার ট্যাংকের মাপ বলুন', 'মেশানোর আগে ওষুধ মিলিয়ে নিন'], start: 'অ্যাপ শুরু করুন' },
  hinglish: { title: 'Aapka khet ka saathi', intro: 'Apni language chuno. Bade mic par tap karke fasal, dawa aur tank ka size bolo. Milane se pehle jawab check karo.', label: 'Apni language chuno', steps: ['Pehle fasal chuno', 'Dawa aur sprayer tank ka size bolo', 'Milane se pehle dawa check karo'], start: 'App shuru karo' },
  en: { title: 'Your field-side spray companion', intro: 'Choose your language. Tap the large microphone and say your crop, product, and tank size. Check the result before mixing.', label: 'Choose your language', steps: ['Choose the crop first', 'Say the product and sprayer size', 'Check the product before mixing'], start: 'Start using the app' }
};

const welcome = document.getElementById('welcome');
const start = document.getElementById('welcomeStart');
let selected = '';
try {
  if (new URLSearchParams(location.search).has('intro') || !localStorage.getItem('spraysathi.welcome.v1')) welcome.hidden = false;
} catch {
  welcome.hidden = false;
}

document.querySelectorAll('[data-welcome-lang]').forEach((button) => button.addEventListener('click', () => {
  selected = button.dataset.welcomeLang;
  const text = copy[selected];
  document.querySelectorAll('[data-welcome-lang]').forEach((option) => option.classList.toggle('selected', option === button));
  document.getElementById('welcomeTitle').textContent = text.title;
  document.getElementById('welcomeIntro').textContent = text.intro;
  document.getElementById('welcomeLangLabel').textContent = text.label;
  const list = document.getElementById('welcomeSteps');
  list.replaceChildren(...text.steps.map((item) => {
    const li = document.createElement('li');
    li.textContent = item;
    return li;
  }));
  start.textContent = text.start;
  start.disabled = false;
}));

start.addEventListener('click', () => {
  if (!selected) return;
  try {
    localStorage.setItem('spraysathi.welcome.v1', '1');
    localStorage.setItem('spraysathi.lang.v1', selected);
  } catch { /* Selection is repeated if this device blocks storage. */ }
  location.href = './?lang=' + encodeURIComponent(selected);
});
