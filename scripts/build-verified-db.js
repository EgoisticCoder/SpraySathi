import { readFile, writeFile } from 'node:fs/promises';
const csv=await readFile(new URL('../data/product-identification.csv',import.meta.url),'utf8');
function rows(s){const out=[];let row=[],cell='',q=false;for(let i=0;i<s.length;i++){const c=s[i];if(c==='"'&&s[i+1]==='"'&&q){cell+='"';i++;}else if(c==='"')q=!q;else if(c===','&&!q){row.push(cell);cell='';}else if((c==='\n'||c==='\r')&&!q){if(c==='\r'&&s[i+1]==='\n')i++;row.push(cell);if(row.some(Boolean))out.push(row);row=[];cell='';}else cell+=c;}if(cell||row.length){row.push(cell);out.push(row);}return out;}
const [header,...records]=rows(csv.replace(/^\uFEFF/,''));
for(const field of ['id','status','active_ingredient','crop','dose_per_liter','unit','toxicity_triangle'])if(!header.includes(field))throw Error(`Missing CSV field ${field}`);
const products=JSON.parse(await readFile(new URL('../data/pesticides.json',import.meta.url),'utf8'));
const byChemical=new Map(products.products.map(p=>[p.id,p]));
for(const r of records){const o=Object.fromEntries(header.map((h,i)=>[h,r[i]||'']));if(!o.id||!o.crop)throw Error('CSV row missing id or crop');const p=byChemical.get(o.id);if(p){p.sourceCitation=o.restriction_order||'CIBRC label extract; verify printed label';p.moaGroup=p.moaGroup||'Unverified';p.reiHours=Number(o.waiting_period_days||0)*24;p.beeToxic=/bee|pollinator/i.test(o.safety_precautions);p.formulationType=(o.active_ingredient.match(/\b(WP|WG|SG|SC|SL|EC|CG)\b/i)||[])[0]?.toUpperCase()||'SC';}}
const mono=byChemical.get('monocrotophos_36_sl');if(mono)mono.aliases=(mono.aliases||[]).map(x=>x==='লাল दवा'?'লাল ওষুধ':x); 
await writeFile(new URL('../data/verified-pesticides.json',import.meta.url),JSON.stringify({meta:{version:'1.0.0',source:'Compiled CSV; citations and label records require review'},products:products.products},null,2)+'\n');
console.log(`Compiled ${records.length} crop records into verified-pesticides.json`);
