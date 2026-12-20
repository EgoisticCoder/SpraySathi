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
  bn: { title: 'কৃষি সংবাদ', intro: 'পেজ খুললে সাম্প্রতিক কৃষি খবর খোঁজা হয়।', refresh: 'আবার খুঁজুন', loading: 'কৃষি খবর লোড হচ্ছে…', empty: 'সাম্প্রতিক খবর পাওয়া যায়নি।', disclaimer: 'এগুলি কেবল সাধারণ তথ্যের জন্য; ফসল বা স্প্রে পরামর্শ নয়।', unavailable: 'এই মুহূর্তে কৃষি সংবাদ পাওয়া যাচ্ছে না।' },
  en: { title: 'Agriculture news', intro: 'Recent farming headlines, fetched when this page opens.', refresh: 'Refresh', loading: 'Loading recent agriculture news…', empty: 'No recent agriculture headlines were found.', disclaimer: 'Search snippets are for general awareness. They may be incomplete or out of date and are not crop, pesticide, or spray recommendations.', unavailable: 'Agriculture news is unavailable right now.' },
  hi: { title: 'खेती की खबरें', intro: 'पेज खोलने पर हाल की खेती की खबरें खोजी जाती हैं।', refresh: 'फिर खोजें', loading: 'खेती की नई खबरें खोज रहे हैं…', empty: 'खेती की हाल की खबरें नहीं मिलीं।', disclaimer: 'ये खोज के अंश केवल सामान्य जानकारी के लिए हैं। इनमें गलती या देरी हो सकती है। ये फसल या दवा की सलाह नहीं हैं।', unavailable: 'अभी खेती की खबरें उपलब्ध नहीं हैं।' },
  hinglish: { title: 'Kheti ki news', intro: 'Page kholte hi recent farming headlines search hongi.', refresh: 'Phir dekho', loading: 'Kheti ki latest news dhoondh rahe hain…', empty: 'Recent kheti ki news nahi mili.', disclaimer: 'Search snippets sirf general jaankari ke liye hain. Ye purani ya adhuri ho sakti hain; fasal ya dawa ki salah nahi.', unavailable: 'Abhi kheti ki news available nahi hai.' }
};

const pageText = {
  hi: {
    navLabels: '🖨️ QR लेबल प्रिंट करें',
    navJudge: '🔬 जज ऑडिट खोलें',
    navApp: 'किसान ऐप खोलें →',
    heroTitle: 'भारत के 14 करोड़ छोटे किसानों के लिए बिना टाइपिंग, सुरक्षित छिड़काव सहायक।',
    heroSub: 'खेत की धूप और गीले हाथों में अंग्रेज़ी टाइप करना मुश्किल है — और गलत अंदाज़ा फसल या जान दोनों खतरे में डाल सकता है। स्प्रे साथी आवाज़ समझता है पर दवा की मात्रा हमेशा सत्यापित नियम से निकालता है।',
    uxTitle: 'खेत में काम आसान बनाने के लिए बना इंटरफ़ेस',
    uxIntro: 'स्क्रीन उन फैसलों के क्रम में रखी गई है जिनकी किसान को खेत में ज़रूरत होती है: फसल और बोतल पहचानना, छिड़काव का सही समय देखना, टंकी के हिसाब से मात्रा समझना और सुरक्षित वापसी या कटाई की तारीख याद रखना।',
    uxCropTitle: 'पहचान के आसान नाम से शुरू करें', uxCropBody: 'फसल चुनें और दवा को उसके प्रचलित ब्रांड नाम से खोजें। आवाज़ और कैमरे के विकल्प टाइपिंग और रासायनिक नाम जानने की ज़रूरत घटाते हैं।',
    uxWeatherTitle: 'पहले छिड़काव का संकेत देखें', uxWeatherBody: 'हरा, पीला या लाल मौसम संकेत तुरंत कार्रवाई दिखाता है। लाल का मतलब रुकें; पीला का मतलब रुकें या चेतावनी जाँचें; हरा का मतलब मौसम जाँच में समय ठीक मिला।',
    uxDoseTitle: 'मात्रा को समझना आसान रखें', uxDoseBody: 'डोज़ कार्ड पर ब्रांड, सक्रिय तत्व, टंकी का आकार और मापी हुई मात्रा साथ दिखती है। अलग वैकल्पिक खेत-माप कैलकुलेटर चुने हुए क्षेत्र के लिए कुल घोल का अनुमान देता है।',
    uxDiaryTitle: 'अगली तारीख याद रखें', uxDiaryBody: 'स्प्रे डायरी में दवा और फसल के साथ खेत में लौटने और सुरक्षित कटाई की तारीख रहती है। नोटिफिकेशन उपलब्ध हों तो अलर्ट स्थानीय तारीख और समय दिखाता है।',
    uxLimit: 'ये सुविधाएँ पढ़ने और याद रखने का बोझ घटाने के लिए हैं। ये उत्पाद के लेबल, सुरक्षा उपकरण या स्थानीय कृषि सलाह की जगह नहीं लेतीं।',
    feedbackTitle: 'कृषि क्षेत्र के लोगों से मिली प्रतिक्रिया',
    feedbackIntro: 'भारत के एक प्रमुख कृषि महाविद्यालय में कृषि पृष्ठभूमि वाले लगभग पाँच लोगों से शुरुआती प्रतिक्रिया ली गई। यह छोटी अनौपचारिक बातचीत है, किसानों का प्रतिनिधि सर्वे नहीं।',
    feedbackSprayTitle: 'छिड़काव खेत की स्थिति पर निर्भर है', feedbackSprayBody: 'प्रतिक्रिया में खेत की फसलों में कम और टमाटर व शिमला मिर्च जैसी फसलों में अधिक छिड़काव की बात आई। असली ज़रूरत फसल की अवस्था और कीट या रोग के दबाव पर निर्भर करती है; कोई तय संख्या सलाह नहीं है।',
    feedbackDoseTitle: 'मात्रा और नाप साफ़ होनी चाहिए', feedbackDoseBody: 'ज़्यादा या गलत नाप की दवा फसल को नुकसान पहुँचा सकती है। किसान ढक्कन के निशान और दुकानदार की सलाह का उपयोग कर सकते हैं, इसलिए ऐप में लेबल की मात्रा और टंकी का आकार साफ़ दिखना चाहिए।',
    feedbackTrustTitle: 'किसान सलाह लेकर फैसला करते हैं', feedbackTrustBody: 'दुकानदार और कंपनी के खेत अधिकारी सलाह के अहम स्रोत हैं। ऐप को दवा की जानकारी और सुरक्षा जाँच में मदद करनी चाहिए और स्थानीय सलाह देने वालों की भूमिका समझनी चाहिए।',
    feedbackIdentifyTitle: 'नाम और लक्षण उलझा सकते हैं', feedbackIdentifyBody: 'किसान दवा को अक्सर ब्रांड नाम से पहचानते हैं। कीट और रोग के शुरुआती लक्षण मिलते-जुलते हो सकते हैं, इसलिए फोटो से मिला संकेत अनिश्चित बताया जाए, पक्की पहचान नहीं।',
    feedbackAccessTitle: 'इस्तेमाल और मौसम दोनों ज़रूरी हैं', feedbackAccessBody: 'स्थानीय भाषा की आवाज़ ऐप चलाना आसान कर सकती है, लेकिन कुछ किसानों को पहले प्रदर्शन की ज़रूरत हो सकती है। मौसम की चेतावनी—खासकर मधुमक्खियों की सुरक्षा वाली—पसंद की गई।',
    feedbackCaveat: 'ये बातें ऐप सुधारने में मदद करती हैं; यह वैज्ञानिक सर्वे नहीं है और खेत परीक्षण या कृषि विशेषज्ञ की समीक्षा की जगह नहीं लेती।'
  },
  hinglish: {
    navLabels: '🖨️ QR Labels Print',
    navJudge: '🔬 Judge Audit Kholein',
    navApp: 'Farmer App Kholein →',
    heroTitle: 'Bharat ke 14 Crore Kisanon ke liye Zero-Typing Safe Spray Assistant.',
    heroSub: 'Khet ki dhoop aur geele haathon mein typing fail hoti hai — aur galat andaaza fasal ya jaan dono ko khatre mein daal sakta hai. Spray Sathi awaaz samajhta hai par dawa ki maatra hamesha verified code se nikalta hai.',
    uxTitle: 'Khet ke kaam ke liye banaya gaya interface',
    uxIntro: 'Screen par kisan ke field wale faisle isi order mein hain: fasal aur bottle pehchanein, spray ka sahi waqt dekhein, tank ke hisaab se quantity samjhein, phir re-entry ya harvest date yaad rakhein.',
    uxCropTitle: 'Pehchaan wale naam se shuru karein', uxCropBody: 'Fasal chunein aur dawa ko uske aam brand name se dhoondhein. Voice aur camera se typing aur technical chemical naam ki zaroorat kam hoti hai.',
    uxWeatherTitle: 'Pehle spray ka signal dekhein', uxWeatherBody: 'Green, amber ya red weather signal seedha agla step batata hai. Red par ruk jaayein; amber par wait karein ya warning padhein; green ka matlab weather check mein waqt theek mila.',
    uxDoseTitle: 'Quantity aasani se samjhein', uxDoseBody: 'Dose card par brand, active ingredient, tank size aur maapi hui quantity saath dikhte hain. Optional field-size calculator chune hue area ke liye total mix ka estimate deta hai.',
    uxDiaryTitle: 'Agli date yaad rakhein', uxDiaryBody: 'Spray diary dawa aur fasal ke saath re-entry aur safe-harvest date rakhti hai. Notifications mil sakein to alert local date aur time dikhata hai.',
    uxLimit: 'Ye choices padhna aur yaad rakhna aasaan karne ke liye hain. Ye product label, safety gear ya local agriculture advice ki jagah nahi leti.',
    feedbackTitle: 'Agriculture background wale logon se feedback',
    feedbackIntro: 'India ke ek leading agriculture college mein agriculture background wale lagbhag paanch logon se early feedback liya. Ye chhoti informal baat-cheet hai, farmers ka representative survey nahi.',
    feedbackSprayTitle: 'Spray ki zaroorat field par depend karti hai', feedbackSprayBody: 'Feedback mein field crops mein kam aur tomato aur capsicum jaise crops mein zyada spray ki baat aayi. Asli zaroorat crop stage aur pest ya disease pressure par depend karti hai; koi fixed count recommendation nahi hai.',
    feedbackDoseTitle: 'Dose aur measurement clear honi chahiye', feedbackDoseBody: 'Zyada ya galat naap ki dawa crop ko nuksan kar sakti hai. Farmers cap markings aur retailer advice le sakte hain, isliye app mein label dose aur tank size aasani se check hona chahiye.',
    feedbackTrustTitle: 'Farmers advice lekar faisla karte hain', feedbackTrustBody: 'Retailers aur company field officers advice ke important sources hain. App ko product information aur safety check mein help karni chahiye, aur trusted local advisers ki role ko samajhna chahiye.',
    feedbackIdentifyTitle: 'Naam aur symptoms confuse kar sakte hain', feedbackIdentifyBody: 'Farmers dawa ko aksar brand name se pehchante hain. Pest aur disease ke early symptoms milte-julte ho sakte hain, isliye photo clue ko uncertain batayein, confirmed diagnosis nahi.',
    feedbackAccessTitle: 'Use aur weather dono important hain', feedbackAccessBody: 'Local-language voice app use karna aasaan kar sakti hai, lekin kuch farmers ko pehle demo chahiye ho sakta hai. Weather warning—khaaskar honeybees ko bachane wali—pasand aayi.',
    feedbackCaveat: 'Ye baatein app ko improve karne mein madad karti hain; ye scientific survey nahi aur field trials ya agronomist review ki jagah nahi leti.'
  },
  en: {
    navLabels: '🖨️ Stage-Prop QR Labels',
    navJudge: '🔬 Open Judge Split-View',
    navApp: 'Open Farmer App →',
    heroTitle: 'Zero-Typing, Neuro-Symbolic Pesticide Safety for India’s 14 Crore Smallholders.',
    heroSub: 'When a farmer holds a pesticide sachet in wet, gloved hands under field sunlight, typing English search queries fails — and hallucinating an LLM dose can destroy a harvest or take a life. Spray Sathi separates vernacular AI comprehension from 100% deterministic CIBRC safety math.',
    uxTitle: 'How the interface is designed for field work',
    uxIntro: 'The screen follows the decisions a farmer needs to make in the field: identify the crop and bottle, check whether spraying is safe now, understand the amount for the chosen tank, and remember when it is safe to re-enter or harvest.',
    uxCropTitle: 'Start with familiar names', uxCropBody: 'Choose a crop and look for a medicine by its common brand name. Voice and camera options reduce the need to type or know a chemical’s technical name.',
    uxWeatherTitle: 'See the spray decision first', uxWeatherBody: 'A green, amber, or red weather signal puts the immediate action up front. Red means stop; amber means wait or check a warning; green means the weather check found a suitable window.',
    uxDoseTitle: 'Make the amount easier to follow', uxDoseBody: 'The dose card shows the brand, active ingredient, tank size, and measured amount together. A separate optional field-size calculator estimates total mix from the selected area.',
    uxDiaryTitle: 'Keep the next date visible', uxDiaryBody: 'The spray diary keeps the medicine and crop with scheduled re-entry and safe-harvest dates. Timed alerts include the local date and time when notifications are available.',
    uxLimit: 'These choices aim to reduce reading and memory effort. They do not replace the product label, protective equipment, or local agricultural advice.',
    feedbackTitle: 'Feedback from people in agriculture',
    feedbackIntro: 'We gathered early feedback from about five people with an agricultural background at a leading agricultural college in India. This is a small informal sample, not a representative study of farmers.',
    feedbackSprayTitle: 'Spray needs vary by field', feedbackSprayBody: 'Feedback described fewer sprays in field crops and more in crops such as tomato and capsicum. Actual need depends on crop stage and pest or disease pressure; a fixed count is not a recommendation.',
    feedbackDoseTitle: 'Dose and measurement must be clear', feedbackDoseBody: 'Too much or incorrectly measured pesticide can damage crops. Farmers may use cap markings and retailer guidance, so the app should make the label dose and tank size easy to check.',
    feedbackTrustTitle: 'Advice is part of farmers’ decisions', feedbackTrustBody: 'Retailers and company field officers are important sources of advice. The app should help farmers check product information and safety, while recognizing trusted local advisers.',
    feedbackIdentifyTitle: 'Names and symptoms can be confusing', feedbackIdentifyBody: 'Farmers often recognize a product by its brand. Early pest and disease symptoms can look alike, so a photo clue should be presented as uncertain, not as a confirmed diagnosis.',
    feedbackAccessTitle: 'Access and weather both matter', feedbackAccessBody: 'Local-language voice can make the app easier to use, but some farmers may need a demonstration first. The weather warning—especially the reminder to protect honeybees—was appreciated.',
    feedbackCaveat: 'These comments guide product improvements; they are not a scientific survey or a substitute for field trials and agronomist review.'
  }
};

function applyAboutLanguage(lang) {
  const safe = pageText[lang] ? lang : 'en';
  const words = newsText[safe] || newsText.en;
  const p = pageText[safe] || pageText.en;
  document.documentElement.lang = safe === 'hinglish' ? 'en' : safe;
  const setTxt = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
  setTxt('navLabelsLink', p.navLabels);
  setTxt('navJudgeLink', p.navJudge);
  setTxt('navAppLink', p.navApp);
  setTxt('aboutHeroTitle', p.heroTitle);
  setTxt('aboutHeroSub', p.heroSub);
  setTxt('farmerUxTitle', p.uxTitle);
  setTxt('farmerUxIntro', p.uxIntro);
  setTxt('farmerUxCropTitle', p.uxCropTitle);
  setTxt('farmerUxCropBody', p.uxCropBody);
  setTxt('farmerUxWeatherTitle', p.uxWeatherTitle);
  setTxt('farmerUxWeatherBody', p.uxWeatherBody);
  setTxt('farmerUxDoseTitle', p.uxDoseTitle);
  setTxt('farmerUxDoseBody', p.uxDoseBody);
  setTxt('farmerUxDiaryTitle', p.uxDiaryTitle);
  setTxt('farmerUxDiaryBody', p.uxDiaryBody);
  setTxt('farmerUxLimit', p.uxLimit);
  setTxt('farmerFeedbackTitle', p.feedbackTitle);
  setTxt('farmerFeedbackIntro', p.feedbackIntro);
  setTxt('feedbackSprayTitle', p.feedbackSprayTitle);
  setTxt('feedbackSprayBody', p.feedbackSprayBody);
  setTxt('feedbackDoseTitle', p.feedbackDoseTitle);
  setTxt('feedbackDoseBody', p.feedbackDoseBody);
  setTxt('feedbackTrustTitle', p.feedbackTrustTitle);
  setTxt('feedbackTrustBody', p.feedbackTrustBody);
  setTxt('feedbackIdentifyTitle', p.feedbackIdentifyTitle);
  setTxt('feedbackIdentifyBody', p.feedbackIdentifyBody);
  setTxt('feedbackAccessTitle', p.feedbackAccessTitle);
  setTxt('feedbackAccessBody', p.feedbackAccessBody);
  setTxt('farmerFeedbackCaveat', p.feedbackCaveat);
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
