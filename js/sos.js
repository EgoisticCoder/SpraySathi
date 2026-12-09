/**
 * Spray Sathi — One-Tap "Show This to Doctor" Hospital SOS Screen (`js/sos.js`).
 *
 * Displays:
 *  - English Clinical View for ER Doctors (active ingredient, formulation,
 *    WHO toxicity triangle, exact time sprayed, antidote/clinical warning).
 *  - Local-language family emergency actions.
 *  - 1-tap `tel:108` (Ambulance), `tel:18001801551` (Kisan Call Centre),
 *    and `tel:1800116117` (AIIMS National Poisons Info Centre).
 */
import { renderAvatar, renderToxicityTriangle } from './avatar.js';

function esc(v) {
  return String(v ?? '').replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[ch]));
}

function formatExactTime(iso) {
  if (!iso) return 'Time not recorded (scanned / manual selection)';
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return 'Time not recorded';
  const diffMin = Math.max(0, Math.round((Date.now() - d.getTime()) / 60000));
  const ago = diffMin < 60
    ? `${diffMin} min ago`
    : diffMin < 1440
      ? `${Math.round(diffMin / 60)} hr ago`
      : `${Math.round(diffMin / 1440)} day(s) ago`;
  return `${d.toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })} (${ago})`;
}

const FAMILY_GUIDANCE = {
  hi: [
    'रोगी को तुरंत ताजी हवा में ले जाएँ और दवा से भीगे कपड़े उतार दें।',
    'त्वचा को साबुन और खूब सारे साफ पानी से 15 मिनट धोएँ।',
    'आँख में छींटे पड़ने पर 15 मिनट साफ पानी से धीरे-धीरे धोएँ।',
    'बेहोश व्यक्ति को कुछ न पिलाएँ और उल्टी न कराएँ; बोतल डॉक्टर को दिखाएँ।'
  ],
  bn: [
    'রোগীকে অবিলম্বে খোলা বাতাসে নিয়ে যান এবং ওষুধ লাগা জামাকাপড় খুলে দিন।',
    'সাবান ও প্রচুর পরিষ্কার জল দিয়ে ১৫ মিনিট ত্বক ধুয়ে দিন।',
    'চোখে লাগলে ১৫ মিনিট ধরে পরিষ্কার জল দিয়ে চোখ ধুয়ে দিন।',
    'অজ্ঞান রোগীকে কিছু খাওয়াবেন না; ওষুধের বোতল/প্যাকেট ডাক্তারকে দেখান।'
  ],
  hinglish: [
    'Patient ko turant khuli hawa mein le jao aur dawa lage kapde utaar do.',
    'Skin ko saabun aur saaf paani se 15 minute achhe se dhoyo.',
    'Aankh mein gayi ho toh 15 minute saaf paani se dhoyo.',
    'Behosh vyakti ko kuch mat pilao; dawa ki bottle doctor ko zaroor dikhao.'
  ],
  mr: [
    'रुग्णाला ताबडतोब मोकळ्या हवेत न्या आणि औषध लागलेले कपडे काढा.',
    'त्वचा साबण व स्वच्छ पाण्याने १५ मिनिटे धुवा.',
    'डोळ्यात औषध गेल्यास १५ मिनिटे स्वच्छ पाण्याने धुवा.',
    'बेशुद्ध व्यक्तीला काहीही पाजू नका; बाटली डॉक्टरांना दाखवा.'
  ],
  te: [
    'రోగిని వెంటనే గాలి వచ్చే చోటుకి తీసుకెళ్లి మందు అంటిన బట్టలు తీసివేయండి.',
    'చర్మాన్ని సబ్బు మరియు శుభ్రమైన నీటితో 15 నిమిషాలు కడగండి.',
    'కంటిలో పడితే 15 నిమిషాలు శుభ్రమైన నీటితో కడగండి.',
    'అపస్మారక స్థితిలో ఉన్నవారికి ఏమీ తాగించకండి; బాటిల్ డాక్టర్‌కు చూపించండి.'
  ],
  ta: [
    'நோயாளியை உடனே காற்றோட்டமான இடத்திற்கு கொண்டு சென்று மருந்து பட்ட ஆடைகளை அகற்றுங்கள்.',
    'தோலை சோப்பு மற்றும் சுத்தமான நீரால் 15 நிமிடங்கள் நன்கு கழுவுங்கள்.',
    'கண்களில் பட்டால் 15 நிமிடங்கள் சுத்தமான ஓடும் நீரால் மெதுவாகக் கழுவுங்கள்.',
    'மயக்கமடைந்தவருக்கு எதுவும் கொடுக்க வேண்டாம்; பாட்டிலை மருத்துவரிடம் காட்டுங்கள்.'
  ],
  en: [
    'Move patient immediately into fresh air and remove contaminated clothing.',
    'Wash skin thoroughly with soap and plenty of clean water for 15 minutes.',
    'If splashed in eyes, flush gently with clean running water for 15 minutes.',
    'Do not give anything by mouth to an unconscious person; bring the pesticide bottle to ER.'
  ]
};

export function extractClinicalHighlight(product) {
  const text = `${product?.poisoning_first_aid || ''} ${product?.category || ''} ${product?.active_ingredient || ''}`;
  if (/paraquat/i.test(text)) {
    return {
      urgent: true,
      banner: 'CRITICAL CLINICAL WARNING: Paraquat poisoning — NEVER give supplemental oxygen unless directed by a specialist (oxygen worsens pulmonary fibrosis). NO KNOWN ANTIDOTE; urgent gastric decontamination / hemoperfusion protocol.'
    };
  }
  if (/atropine|organophosphate|monocrotophos|phorate|malathion/i.test(text)) {
    return {
      urgent: true,
      banner: 'CRITICAL ANTIDOTE PROTOCOL: Organophosphate cholinesterase inhibitor — Administer IV Atropine + PAM (Pralidoxime) per poisoning severity and monitor airway secretions.'
    };
  }
  return {
    urgent: false,
    banner: product?.poisoning_first_aid || 'Symptomatic & supportive care. Decontaminate skin/eyes and monitor vitals.'
  };
}

export function renderHospitalSosView({
  diary = [],
  products = [],
  selectedSosId = null,
  activeResultProduct = null,
  lang = 'en',
  gender = 'female',
  strings = {}
}) {
  // Choose selected diary entry, or most recent diary entry, or active result product
  const recentWithId = diary.slice(0, 6);
  let activeEntry = selectedSosId
    ? (diary.find((e) => e.id === selectedSosId) || diary.find((e) => e.productId === selectedSosId) || null)
    : recentWithId[0] || null;
  let product = activeEntry
    ? products.find((p) => p.id === activeEntry.productId) || null
    : activeResultProduct || null;

  // Allow direct bottle quick-selection even if diary is empty
  if (!product && selectedSosId) {
    product = products.find((p) => p.id === selectedSosId) || null;
  }

  const clinical = extractClinicalHighlight(product);
  const familySteps = FAMILY_GUIDANCE[lang] || FAMILY_GUIDANCE.en;
  const activeIngredient = activeEntry?.chemical || product?.active_ingredient || 'Not recorded (show physical bottle)';
  const brandName = activeEntry?.product || product?.brand || 'Unknown Pesticide';
  const formulation = product?.formulation_type || 'Check physical bottle';
  const toxColor = product?.toxicity_color || 'red';
  const sprayedAt = activeEntry?.createdAt ? formatExactTime(activeEntry.createdAt) : 'Not logged in diary';

  return `
    <section class="sos-page" aria-label="${esc(strings.sosTitle || 'Hospital Emergency Card')}">
      ${renderAvatar('danger', strings.sosAvatarLabel || 'SOS • SHOW DOCTOR', gender)}

      <div class="sos-hero-banner">
        <span class="pill red">🏥 ${esc(strings.sosAvatarLabel || 'SHOW THIS SCREEN TO DOCTOR / ER')}</span>
        <h2>${esc(strings.sosTitle || 'Medical Emergency Card')}</h2>
        <p class="sub">${esc(strings.sosSubtitle || 'High-contrast clinical brief for emergency physicians & ambulance staff')}</p>
      </div>

      <!-- Quick Bottle / Recent Spray Selector -->
      <div class="sos-picker-row">
        <small>${esc(strings.sosSelectLabel || 'Select exposed bottle / recent spray:')}</small>
        <div class="sample-chips">
          ${recentWithId.map((e) => `
            <button class="sample-chip ${activeEntry?.id === e.id ? 'is-selected' : ''}" data-act="selectSosTarget" data-id="${esc(e.id)}" type="button">
              🧴 ${esc(e.product)} (${esc(strings.crops?.[e.crop] || e.crop)})
            </button>
          `).join('')}
          ${products.filter((p) => ['monocrotophos_36_sl', 'paraquat_dichloride_24_sl', 'phorate_10_cg', 'imidacloprid_17_8_sl'].includes(p.id)).map((p) => `
            <button class="sample-chip ${product?.id === p.id && !activeEntry ? 'is-selected' : ''}" data-act="selectSosProduct" data-id="${esc(p.id)}" type="button">
              ⚠️ ${esc(p.localNames?.[lang] || p.brand)}
            </button>
          `).join('')}
        </div>
      </div>

      <!-- Giant 1-Tap Emergency Call Buttons -->
      <div class="sos-call-grid">
        <a class="btn danger call-btn-link sos-giant-btn" href="tel:108">${esc(strings.sosCall108 || '🚑 CALL 108 AMBULANCE')}</a>
        <a class="btn primary call-btn-link" href="tel:18001801551">${esc(strings.sosCallKcc || '📞 Kisan Call Centre (1800-180-1551)')}</a>
        <a class="btn ghost call-btn-link" href="tel:1800116117">${esc(strings.sosCallAiims || '🏥 AIIMS Poison Info (1800-116-117)')}</a>
      </div>

      <!-- English Clinical View for ER Doctors -->
      <article class="clinical-card" lang="en">
        <header class="clinical-head">
          <strong>🩺 ENGLISH CLINICAL VIEW (FOR ER DOCTOR)</strong>
        </header>

        ${product ? renderToxicityTriangle(toxColor, 'en', product.toxicity_triangle) : ''}

        <dl class="clinical-grid">
          <div><dt>Suspected Agent</dt><dd><strong>${esc(activeIngredient)}</strong> (${esc(brandName)})</dd></div>
          <div><dt>Formulation & Class</dt><dd>${esc(formulation)} · ${esc(product?.category || 'Agrochemical')} · ${esc(product?.moa_group || '')}</dd></div>
          <div><dt>Exposure / Spray Time</dt><dd>${esc(sprayedAt)}</dd></div>
        </dl>

        <div class="clinical-highlight ${clinical.urgent ? 'is-urgent' : ''}">
          <strong>${clinical.urgent ? '🚨 CRITICAL CLINICAL ACTION' : 'ℹ️ Clinical First-Aid Protocol'}</strong>
          <p>${esc(clinical.banner)}</p>
        </div>

        ${product?.poisoning_first_aid ? `
          <p class="clinical-raw"><strong>Label First-Aid Note:</strong> ${esc(product.poisoning_first_aid)}</p>
        ` : ''}
      </article>

      <!-- Local Language Family Instructions -->
      <article class="card safety">
        <small>${esc(strings.sosFamilyHeader || 'FAMILY IMMEDIATE STEPS')} (${esc(lang.toUpperCase())})</small>
        <ul>
          ${familySteps.map((line) => `<li>${esc(line)}</li>`).join('')}
        </ul>
      </article>

      <div class="row-actions">
        <button class="btn danger" data-act="speakSos" type="button">${esc(strings.sosSpeakBtn || '🔊 Read First Aid Aloud')}</button>
        <button class="btn ghost" data-act="new" type="button">🏠 ${esc(strings.navHome || 'Home')}</button>
      </div>
    </section>
  `;
}
