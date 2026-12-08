export const MIX_RULES = [
  ['mancozeb_75_wp','imidacloprid_17_8_sl','CAUTION','Compatible with jar test'],
  ['mancozeb_75_wp','chlorantraniliprole_18_5_sc','COMPATIBLE','Compatible'],
  ['metalaxyl_m_mancozeb','cymoxanil_mancozeb','BLOCK','Redundant fungicide groups; do not mix'],
  ['copper_oxychloride','mancozeb_75_wp','CAUTION','Copper products can raise pH; check both labels and jar test']
];
export function checkTankMix(a,b) {
  if (!a || !b) return { status:'UNKNOWN', message:'Select two verified products.' };
  if (a.status !== 'APPROVED' || b.status !== 'APPROVED') return { status:'BLOCK', message:'A restricted or banned product is a hard block.' };
  if (a.id === b.id || a.chemical === b.chemical) return { status:'BLOCK', message:'Duplicate active ingredient. Do not mix.' };
  if (a.moaGroup && a.moaGroup === b.moaGroup) return { status:'BLOCK', message:'Duplicate mode-of-action group. Do not mix.' };
  const rule=MIX_RULES.find(([x,y])=>[x,y].includes(a.id)&&[x,y].includes(b.id));
  if (!rule) return { status:'UNKNOWN', message:'No verified pair rule. Do not tank-mix unless both labels allow it.' };
  if (rule[2] === 'BLOCK') return { status:'BLOCK', message:rule[3] };
  const order=['WP','WG','SG'].includes(a.formulationType)?0:1;
  return { status:rule[2], message:rule[3], wales:`Water half-full → ${order===0?a.formulationType+' powders first':'check powder formulations'} → agitate → SC liquids → EC/SL last → fill tank.` };
}
