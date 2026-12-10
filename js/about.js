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
  bn: { title: 'কৃষি খবর', intro: 'পাতা খুললে সাম্প্রতিক কৃষি খবর খোঁজা হয়।', refresh: 'আবার খুঁজুন', loading: 'সাম্প্রতিক কৃষি খবর খোঁজা হচ্ছে…', empty: 'সাম্প্রতিক কৃষি খবর পাওয়া যায়নি।', disclaimer: 'এই সার্চের অংশগুলি সাধারণ তথ্যের জন্য। এগুলি অসম্পূর্ণ বা পুরোনো হতে পারে; ফসল বা কীটনাশকের পরামর্শ নয়।', unavailable: 'এখন কৃষি খবর পাওয়া যাচ্ছে না।' },
  hinglish: { title: 'Kheti ki news', intro: 'Page kholte hi recent farming headlines search hongi.', refresh: 'Phir dekho', loading: 'Kheti ki latest news dhoondh rahe hain…', empty: 'Recent kheti ki news nahi mili.', disclaimer: 'Search snippets sirf general jaankari ke liye hain. Ye purani ya adhuri ho sakti hain; fasal ya dawa ki salah nahi.', unavailable: 'Abhi kheti ki news available nahi hai.' }
};

const newsTitle = document.getElementById('newsTitle');
if (newsTitle) {
  let language = 'en';
  try {
    const saved = localStorage.getItem('spraysathi.lang.v1');
    if (newsText[saved]) language = saved;
  } catch { /* Use English when this browser blocks local storage. */ }
  const words = newsText[language];
  document.documentElement.lang = language === 'hinglish' ? 'en' : language;
  newsTitle.textContent = words.title;
  document.getElementById('newsIntro').textContent = words.intro;
  document.getElementById('refreshNews').textContent = words.refresh;
  document.getElementById('newsLoadingText').textContent = words.loading;
  document.getElementById('newsDisclaimer').textContent = words.disclaimer;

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
