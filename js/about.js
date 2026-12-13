fetch('./data/safety-stats.json', { cache: 'no-store' })
  .then((res) => (res.ok ? res.json() : null))
  .then((stats) => {
    if (!stats || typeof stats !== 'object') return;
    const map = {
      verified_records: stats.verified_records,
      total_crop_combinations: stats.total_crop_combinations,
      banned_guards: stats.banned_guards,
      crop_conditional_products: stats.crop_conditional_products,
      tank_mix_rules: stats.tank_mix_rules,
      tests_badge: stats.safety_tests_passing && stats.safety_tests_total
        ? `${stats.safety_tests_passing}/${stats.safety_tests_total} Safety Tests Passing`
        : null
    };
    for (const [key, val] of Object.entries(map)) {
      if (val == null) continue;
      document.querySelectorAll(`[data-stat="${key}"]`).forEach((el) => {
        el.textContent = String(val);
      });
    }
  })
  .catch(() => {});

document.getElementById('sourceSearch').addEventListener('submit', async (event) => {
  event.preventDefault();
  const query = document.getElementById('sourceQuery').value.trim();
  const output = document.getElementById('searchResults');
  if (!query) return;
  output.textContent = 'Searching public references…';
  try {
    const response = await fetch('./api/search?q=' + encodeURIComponent(query));
    const data = await response.json();
    if (!response.ok) throw new Error(data.message || 'Search is not available. Check the printed product label.');
    output.replaceChildren();
    const note = document.createElement('p');
    note.className = 'search-note';
    note.textContent = data.notice;
    output.append(note);
    for (const item of data.results) {
      const card = document.createElement('article');
      card.className = 'search-result';
      const link = document.createElement('a');
      link.href = item.url;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.textContent = item.title || item.url;
      const summary = document.createElement('p');
      summary.textContent = item.content;
      card.append(link, summary);
      output.append(card);
    }
    if (!data.results.length) output.append(document.createTextNode('No public reference links were found.'));
  } catch (error) {
    output.replaceChildren();
    const message = document.createElement('p');
    message.className = 'search-error';
    message.textContent = error.message;
    output.append(message);
  }
});

const newsText = {
  en: { title: 'Agriculture news', intro: 'Recent farming headlines, fetched when this page opens.', refresh: 'Refresh', loading: 'Loading recent agriculture news…', empty: 'No recent agriculture headlines were found.', disclaimer: 'Search snippets are for general awareness. They may be incomplete or out of date and are not crop, pesticide, or spray recommendations.', unavailable: 'Agriculture news is unavailable right now.' },
  hi: { title: 'खेती की खबरें', intro: 'पेज खोलने पर हाल की खेती की खबरें खोजी जाती हैं।', refresh: 'फिर खोजें', loading: 'खेती की नई खबरें खोज रहे हैं…', empty: 'खेती की हाल की खबरें नहीं मिलीं।', disclaimer: 'ये खोज के अंश केवल सामान्य जानकारी के लिए हैं। इनमें गलती या देरी हो सकती है। ये फसल या दवा की सलाह नहीं हैं।', unavailable: 'अभी खेती की खबरें उपलब्ध नहीं हैं।' },
  hinglish: { title: 'Kheti ki news', intro: 'Page kholte hi recent farming headlines search hongi.', refresh: 'Phir dekho', loading: 'Kheti ki latest news dhoondh rahe hain…', empty: 'Recent kheti ki news nahi mili.', disclaimer: 'Search snippets sirf general jaankari ke liye hain. Ye purani ya adhuri ho sakti hain; fasal ya dawa ki salah nahi.', unavailable: 'Abhi kheti ki news available nahi hai.' }
};

const pageText = {
  hi: {
    navWhatsapp: '💬 WhatsApp बॉट',
    navLabels: '🖨️ QR लेबल प्रिंट करें',
    navJudge: '🔬 जज ऑडिट खोलें',
    navApp: 'किसान ऐप खोलें →',
    heroTitle: 'भारत के 14 करोड़ छोटे किसानों के लिए बिना टाइपिंग, सुरक्षित छिड़काव सहायक।',
    heroSub: 'खेत की धूप और गीले हाथों में अंग्रेज़ी टाइप करना मुश्किल है — और गलत अंदाज़ा फसल या जान दोनों खतरे में डाल सकता है। स्प्रे साथी आवाज़ समझता है पर दवा की मात्रा हमेशा सत्यापित नियम से निकालता है।'
  },
  hinglish: {
    navWhatsapp: '💬 WhatsApp Bot',
    navLabels: '🖨️ QR Labels Print',
    navJudge: '🔬 Judge Audit Kholein',
    navApp: 'Farmer App Kholein →',
    heroTitle: 'Bharat ke 14 Crore Kisanon ke liye Zero-Typing Safe Spray Assistant.',
    heroSub: 'Khet ki dhoop aur geele haathon mein typing fail hoti hai — aur galat andaaza fasal ya jaan dono ko khatre mein daal sakta hai. Spray Sathi awaaz samajhta hai par dawa ki maatra hamesha verified code se nikalta hai.'
  },
  en: {
    navWhatsapp: '💬 WhatsApp Bot',
    navLabels: '🖨️ Stage-Prop QR Labels',
    navJudge: '🔬 Open Judge Split-View',
    navApp: 'Open Farmer App →',
    heroTitle: 'Zero-Typing, Neuro-Symbolic Pesticide Safety for India’s 14 Crore Smallholders.',
    heroSub: 'When a farmer holds a pesticide sachet in wet, gloved hands under field sunlight, typing English search queries fails — and hallucinating an LLM dose can destroy a harvest or take a life. Spray Sathi separates vernacular AI comprehension from 100% deterministic CIBRC safety math.'
  }
};

function applyAboutLanguage(lang) {
  const safe = pageText[lang] ? lang : 'en';
  const words = newsText[safe] || newsText.en;
  const p = pageText[safe] || pageText.en;
  document.documentElement.lang = safe === 'hinglish' ? 'en' : safe;
  const setTxt = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
  setTxt('navWhatsappLink', p.navWhatsapp);
  setTxt('navLabelsLink', p.navLabels);
  setTxt('navJudgeLink', p.navJudge);
  setTxt('navAppLink', p.navApp);
  setTxt('aboutHeroTitle', p.heroTitle);
  setTxt('aboutHeroSub', p.heroSub);
  setTxt('newsTitle', words.title);
  setTxt('newsIntro', words.intro);
  setTxt('refreshNews', words.refresh);
  setTxt('newsLoadingText', words.loading);
  setTxt('newsDisclaimer', words.disclaimer);
  document.querySelectorAll('.about-lang-btn').forEach((b) => {
    const active = b.dataset.lang === safe;
    b.classList.toggle('secondary', !active);
    b.setAttribute('aria-pressed', String(active));
  });
  return safe;
}

const newsTitle = document.getElementById('newsTitle');
if (newsTitle) {
  let language = 'en';
  try {
    const saved = localStorage.getItem('spraysathi.lang.v1');
    if (newsText[saved]) language = saved;
  } catch { /* Use English when this browser blocks local storage. */ }
  language = applyAboutLanguage(language);
  const words = newsText[language];
  document.querySelectorAll('.about-lang-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const next = btn.dataset.lang;
      if (!newsText[next]) return;
      try { localStorage.setItem('spraysathi.lang.v1', next); } catch { /* ignore */ }
      language = applyAboutLanguage(next);
      import('./lang-tts.js').then((m) => m.speakLanguageSelection(next)).catch(() => {});
    });
  });

  const refreshButton = document.getElementById('refreshNews');
  const loading = document.getElementById('newsLoading');
  const status = document.getElementById('newsStatus');
  const list = document.getElementById('newsList');

  async function loadNews() {
    refreshButton.disabled = true;
    loading.hidden = false;
    status.textContent = '';
    list.setAttribute('aria-busy', 'true');
    try {
      const response = await fetch('./api/news', { cache: 'no-store' });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || words.unavailable);
      list.replaceChildren();
      for (const item of data.results || []) {
        let url;
        try { url = new URL(item.url); } catch { continue; }
        if (!['https:', 'http:'].includes(url.protocol)) continue;
        const card = document.createElement('article');
        card.className = 'news-card';
        const heading = document.createElement('h3');
        const link = document.createElement('a');
        link.href = url.href;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        link.textContent = item.title || url.hostname;
        heading.append(link);
        card.append(heading);
        if (item.content) {
          const summary = document.createElement('p');
          summary.textContent = item.content;
          card.append(summary);
        }
        const metadata = document.createElement('p');
        metadata.className = 'news-meta';
        let published = '';
        if (item.publishedDate) {
          const date = new Date(item.publishedDate);
          if (Number.isFinite(date.getTime())) published = date.toLocaleDateString(({en:'en-IN',hi:'hi-IN',bn:'bn-IN',hinglish:'en-IN'})[language]);
        }
        metadata.textContent = published ? `${url.hostname} · ${published}` : url.hostname;
        card.append(metadata);
        list.append(card);
      }
      if (!list.children.length) status.textContent = words.empty;
    } catch (error) {
      status.textContent = error.message || words.unavailable;
    } finally {
      loading.hidden = true;
      list.setAttribute('aria-busy', 'false');
      refreshButton.disabled = false;
    }
  }

  refreshButton.addEventListener('click', loadNews);
  loadNews();
}
