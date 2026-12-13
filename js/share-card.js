/**
 * Spray Sathi — "Shared Family Phone" 1-Tap WhatsApp Visual Mixing Card (`js/share-card.js`).
 *
 * Offline HTML5 Canvas generator (`800x1000` crisp card) showing:
 *  - Crop & Product Name + MoA Group
 *  - Official Color Toxicity Triangle
 *  - Visual Sprayer Tank + Bottle-Cap Count graphic (or Syringe alert if < 2ml/g)
 *  - Safe Harvest Date (PHI) & Re-Entry Interval (REI)
 *  - Simple PPE icons
 *
 * Shares via `navigator.share({ files })` on mobile, with automatic PNG download
 * + `https://wa.me/?text=...` WhatsApp text summary fallback.
 */

import { getToxicityMeta } from './avatar.js';
import { formatNumber } from '../lib/matcher.js';

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function drawToxicityDiamond(ctx, cx, cy, size, toxMeta) {
  const half = size / 2;
  ctx.save();
  // White diamond
  ctx.beginPath();
  ctx.moveTo(cx, cy - half);
  ctx.lineTo(cx + half, cy);
  ctx.lineTo(cx, cy + half);
  ctx.lineTo(cx - half, cy);
  ctx.closePath();
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = '#0F172A';
  ctx.stroke();

  // Lower colored triangle
  ctx.beginPath();
  ctx.moveTo(cx - half + 5, cy);
  ctx.lineTo(cx + half - 5, cy);
  ctx.lineTo(cx, cy + half - 5);
  ctx.closePath();
  ctx.fillStyle = toxMeta.fill;
  ctx.fill();

  // Upper warning word
  ctx.fillStyle = '#0F172A';
  ctx.font = 'bold 14px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(toxMeta.word, cx, cy - 8);
  ctx.restore();
}

function drawCapIcons(ctx, startX, startY, capsExact, useSyringe) {
  ctx.save();
  if (useSyringe) {
    // Draw clean syringe icon + text
    ctx.strokeStyle = '#92400E';
    ctx.fillStyle = '#FEF3C7';
    roundRect(ctx, startX, startY, 210, 44, 12);
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = '#78350F';
    ctx.font = 'bold 18px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('💉 Use 5ml Syringe / Dropper', startX + 12, startY + 28);
    ctx.restore();
    return;
  }

  const whole = Math.floor(capsExact);
  const rem = capsExact - whole;
  const count = Math.min(6, whole + (rem >= 0.2 ? 1 : 0));
  for (let i = 0; i < count; i += 1) {
    const x = startX + i * 38;
    const isPartial = i === whole && rem >= 0.2 && rem < 0.85;
    ctx.beginPath();
    roundRect(ctx, x, startY, 28, 34, 6);
    ctx.fillStyle = isPartial ? '#BBF7D0' : '#15803D';
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = '#064E3B';
    ctx.stroke();

    // Cap ridges
    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 12px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(isPartial ? '½' : '10', x + 14, startY + 22);
  }
  ctx.restore();
}

/**
 * Generates an 800x1000 PNG Blob on an offscreen HTML5 Canvas.
 */
export async function generateMixCardBlob(result, { cropLabel, productLabel, dateLabel, unitLabel } = {}) {
  if (typeof document === 'undefined') throw new Error('Canvas requires browser DOM');
  const { product, crop, dose, entry } = result;
  const canvas = document.createElement('canvas');
  canvas.width = 800;
  canvas.height = 1000;
  const ctx = canvas.getContext('2d');

  // Background
  ctx.fillStyle = '#F7FBF8';
  ctx.fillRect(0, 0, 800, 1000);

  // Top dark green banner
  ctx.fillStyle = '#0D3B26';
  ctx.fillRect(0, 0, 800, 128);
  ctx.fillStyle = '#86EFAC';
  ctx.font = 'bold 18px system-ui, sans-serif';
  ctx.fillText('🌾 SPRAY SATHI • VERIFIED FAMILY MIX CARD', 40, 48);
  ctx.fillStyle = '#FFFFFF';
  ctx.font = 'bold 34px system-ui, sans-serif';
  const cropText = cropLabel ? cropLabel(crop) : crop;
  const prodText = productLabel ? productLabel(product) : product.brand;
  ctx.fillText(`${cropText} — ${prodText}`.slice(0, 38), 40, 96);

  // Active Ingredient + MoA + Toxicity Triangle Card
  roundRect(ctx, 36, 152, 728, 156, 22);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = '#CBD5E1';
  ctx.stroke();

  const tox = getToxicityMeta(product.toxicity_color || product.toxicity_triangle);
  drawToxicityDiamond(ctx, 114, 230, 104, tox);

  const prodBrand = (() => {
    const rivals = Array.isArray(product.popular_brands) ? product.popular_brands : [];
    const rival = rivals.find((b) => String(b || '').trim().toLowerCase() !== String(product.brand || '').trim().toLowerCase());
    return rival ? `${product.brand} / ${rival}` : (productLabel ? productLabel(product) : product.brand);
  })();

  ctx.fillStyle = '#0A2E1E';
  ctx.font = 'bold 26px system-ui, sans-serif';
  ctx.fillText(String(prodBrand || '').slice(0, 34), 194, 202);
  ctx.fillStyle = '#475D50';
  ctx.font = '600 18px system-ui, sans-serif';
  ctx.fillText(product.active_ingredient || product.chemical || '', 194, 232);
  ctx.fillStyle = '#64748B';
  ctx.font = '500 16px system-ui, sans-serif';
  ctx.fillText(`Formulation: ${product.formulation_type || 'Standard'}  •  Group: ${product.moa_group || 'CIBRC'}`, 194, 260);
  ctx.fillStyle = tox.fill === '#FACC15' ? '#854D0E' : tox.fill;
  ctx.font = 'bold 18px system-ui, sans-serif';
  ctx.fillText(`${tox.word}: ${tox.en}`, 194, 288);

  // Tank + Cap Visual Graphic Box
  roundRect(ctx, 36, 332, 728, 280, 24);
  ctx.fillStyle = '#ECFDF5';
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = '#15803D';
  ctx.stroke();

  // Sprayer tank badge on left
  roundRect(ctx, 64, 366, 168, 196, 20);
  ctx.fillStyle = '#15803D';
  ctx.fill();
  ctx.fillStyle = '#FFFFFF';
  ctx.textAlign = 'center';
  ctx.font = 'bold 20px system-ui, sans-serif';
  ctx.fillText('SPRAYER TANK', 148, 408);
  ctx.font = '900 54px system-ui, sans-serif';
  ctx.fillText(`${formatNumber(dose.tank)}L`, 148, 474);
  ctx.font = '600 18px system-ui, sans-serif';
  ctx.fillText('Clean Water', 148, 514);

  // Arrow + Exact Dose + Cap Icons
  ctx.textAlign = 'left';
  ctx.fillStyle = '#065F46';
  ctx.font = 'bold 34px system-ui, sans-serif';
  ctx.fillText('➜', 248, 466);

  const unitStr = unitLabel ? unitLabel(dose.unit) : dose.unit;
  ctx.fillStyle = '#0A2E1E';
  ctx.font = '900 60px system-ui, sans-serif';
  ctx.fillText(`${formatNumber(dose.total)} ${unitStr}`, 300, 424);

  ctx.fillStyle = '#15803D';
  ctx.font = 'bold 26px system-ui, sans-serif';
  const capText = dose.useSyringeWarning
    ? 'Tiny dose (< 2ml): Use Syringe!'
    : `${dose.caps?.quarterText || formatNumber(dose.rawCaps)} Bottle-Caps (10${dose.unit} cap)`;
  ctx.fillText(capText, 300, 468);

  drawCapIcons(ctx, 300, 492, dose.caps?.exact || dose.rawCaps || 1, dose.useSyringeWarning);

  ctx.fillStyle = '#334155';
  ctx.font = '600 20px system-ui, sans-serif';
  ctx.fillText(`Formula: ${dose.formula}`, 300, 582);

  // Safe Harvest (PHI) + Re-Entry (REI) Split Cards
  roundRect(ctx, 36, 636, 352, 134, 20);
  ctx.fillStyle = '#FFFBEB';
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = '#D97706';
  ctx.stroke();
  ctx.fillStyle = '#92400E';
  ctx.font = 'bold 18px system-ui, sans-serif';
  ctx.fillText('📅 SAFE HARVEST DATE (PHI)', 60, 676);
  ctx.fillStyle = '#0A2E1E';
  ctx.font = '900 32px system-ui, sans-serif';
  const harvestTxt = dateLabel && entry?.safeDateISO ? dateLabel(entry.safeDateISO) : `${dose.phiDays} Days`;
  ctx.fillText(harvestTxt, 60, 722);
  ctx.fillStyle = '#78350F';
  ctx.font = '600 18px system-ui, sans-serif';
  ctx.fillText(`Wait ${dose.phiDays} full days before harvest`, 60, 752);

  roundRect(ctx, 412, 636, 352, 134, 20);
  ctx.fillStyle = '#EFF6FF';
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = '#1D4ED8';
  ctx.stroke();
  ctx.fillStyle = '#1E3A8A';
  ctx.font = 'bold 18px system-ui, sans-serif';
  ctx.fillText('⏱️ FIELD RE-ENTRY (REI)', 436, 676);
  ctx.fillStyle = '#0A2E1E';
  ctx.font = '900 32px system-ui, sans-serif';
  ctx.fillText(`${dose.reiHours} Hours`, 436, 722);
  ctx.fillStyle = '#1E40AF';
  ctx.font = '600 18px system-ui, sans-serif';
  ctx.fillText(dose.beeToxic ? '🐝 Spray Evening Only (Bee Safe)' : 'Keep family & cattle out until dry', 436, 752);

  // PPE Safety Strip
  roundRect(ctx, 36, 794, 728, 110, 20);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = '#CBD5E1';
  ctx.stroke();
  ctx.fillStyle = '#0A2E1E';
  ctx.font = 'bold 20px system-ui, sans-serif';
  ctx.fillText('MANDATORY SAFETY GEAR (PPE):', 60, 830);
  ctx.font = '700 22px system-ui, sans-serif';
  ctx.fillText('🧤 Gloves     😷 Mask     🥽 Goggles     🌬️ Never Spray Into Wind', 60, 874);

  // Footer
  ctx.fillStyle = '#475D50';
  ctx.font = '600 16px system-ui, sans-serif';
  ctx.fillText(`Verified: ${dose.sourceCitation || 'CIBRC Label'}   |   Poison Emergency: 108   |   Kisan Call Centre: 1800-180-1551`, 36, 956);

  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('Could not encode PNG'));
    }, 'image/png');
  });
}

export function buildWhatsappSummaryText(result, { cropLabel, productLabel, dateLabel, unitLabel, strings = {} } = {}) {
  const { product, crop, dose, entry } = result;
  const t = strings;
  const cName = cropLabel ? cropLabel(crop) : crop;
  const rivals = Array.isArray(product.popular_brands) ? product.popular_brands : [];
  const rival = rivals.find((b) => String(b || '').trim().toLowerCase() !== String(product.brand || '').trim().toLowerCase());
  const baseBrand = productLabel ? String(productLabel(product) || '').split(' (')[0].trim() : product.brand;
  const pName = rival ? `${baseBrand} / ${rival}` : baseBrand;
  const uName = unitLabel ? unitLabel(dose.unit) : dose.unit;
  const hDate = dateLabel && entry?.safeDateISO ? dateLabel(entry.safeDateISO) : `${dose.phiDays} ${t.days || 'days'}`;
  const capSummary = dose.useSyringeWarning
    ? `${formatNumber(dose.total)} ${uName} (${t.syringeWarn || `Use Syringe < 2${uName}`})`
    : `${formatNumber(dose.total)} ${uName} (~${dose.caps?.quarterText || formatNumber(dose.rawCaps)} ${t.capsUnit || 'caps'})`;

  return [
    `🌾 *Spray Sathi*`,
    `• ${t.crop || 'Crop'}: ${cName}`,
    `• ${t.chemical || 'Medicine'}: *${pName}* (${product.active_ingredient})`,
    `• ${String(product.toxicity_triangle || '').split('(')[0].trim()}`,
    `• ${t.doseTitle || 'Dose'} (${formatNumber(dose.tank)} ${t.literShort || 'L'} ${t.tank || 'Tank'}): *${capSummary}*`,
    `• ${t.phiTitle || 'Safe Harvest'} (PHI): ${hDate} (${dose.phiDays} ${t.days || 'days'})`,
    `• ${t.reiLabel || 'Re-Entry'} (REI): ${dose.reiHours} hrs`,
    `• ${t.safetyTitle || 'PPE'}: ${t.safety1 || 'Wear Gloves + Mask'}. ${t.safety2 || 'Never spray against wind'}.`,
    `• ${t.call108 || 'Emergency 108'} | ${t.callKcc || 'Kisan Helpline 1800-180-1551'}`
  ].join('\n');
}

export async function shareMixCardToWhatsApp(result, helpers = {}) {
  const summaryText = buildWhatsappSummaryText(result, helpers);
  let blob = null;
  try {
    blob = await generateMixCardBlob(result, helpers);
  } catch {
    blob = null;
  }

  // Tier 1: Web Share API with PNG image file (works seamlessly on Android Chrome / iOS Safari -> WhatsApp)
  if (blob && typeof navigator !== 'undefined' && typeof File !== 'undefined' && navigator.canShare) {
    try {
      const file = new File([blob], `spray-sathi-${result.crop}-${result.product.id}.png`, { type: 'image/png' });
      if (navigator.canShare({ files: [file] })) {
        await navigator.share({
          title: `Spray Sathi: ${result.product.brand}`,
          text: summaryText,
          files: [file]
        });
        return { method: 'web-share-file', ok: true };
      }
    } catch (err) {
      if (err?.name === 'AbortError') return { method: 'cancelled', ok: false };
    }
  }

  // Tier 2 Fallback: Auto-download PNG card + open WhatsApp wa.me text summary link
  if (blob && typeof document !== 'undefined') {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `spray-sathi-${result.crop}-${result.product.id}.png`;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }

  if (typeof window !== 'undefined') {
    const waUrl = `https://wa.me/?text=${encodeURIComponent(summaryText)}`;
    window.open(waUrl, '_blank', 'noopener,noreferrer');
  }

  return { method: 'download-plus-wame', ok: true, blob };
}
