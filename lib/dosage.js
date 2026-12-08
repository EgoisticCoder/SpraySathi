export function computeVerifiedDose(product, tankLiters) {
  const tank = Number(tankLiters), rate = Number(product?.dosePerLiter);
  if (!Number.isFinite(tank) || tank <= 0 || tank > 2000 || !Number.isFinite(rate) || rate <= 0) throw new RangeError('Valid verified rate and tank size required');
  if (product.status !== 'APPROVED') throw new Error('Product is not approved for dose calculation');
  const total = Math.round(rate * tank * 100) / 100, unit = product.unit;
  const cap = unit === 'g' ? 10 : 10;
  return { tank, total, unit, caps: Math.round(total / cap * 100) / 100, capUnit: unit, warning: total < 2 ? 'Use a syringe or dropper; do not estimate below 2 units.' : '' };
}
