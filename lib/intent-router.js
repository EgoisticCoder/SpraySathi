const ROUTES=[['POISON_SOS',/poison|swallowed|inhaled|108|bish/i],['SCAN_BOTTLE',/scan|bottle|qr|label/i],['TANK_MIX_CHECK',/mix|combine|together/i],['SPRAY_WEATHER',/weather|rain|wind|spray time/i],['DOSAGE_CHECK',/dose|how much|kitna|koto|debo|dal[u]?/i]];
const NUMBER=/\b\d+(?:\.\d+)?\s*(?:ml|millilitre|g|gram|litre|liter|L)\b/i;
export function routeIntent(text){const s=String(text||'');return ROUTES.find(([,r])=>r.test(s))?.[0]||'GENERAL_AGRONOMY';}
export function guardGeneralAnswer(text){const safe=String(text||'').replace(NUMBER,'').trim();if(/pesticide|chemical|medicine|spray dose/i.test(text))return 'For chemical advice, use the verified product check flow.';return safe;}
