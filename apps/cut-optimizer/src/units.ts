export function parseDimension(text: string, displayUnit: 'mm' | 'in'): number {
  const match = text.trim().toLowerCase().match(/^(.+?)\s*(mm|cm|m|inches|inch|in|[″"])?$/);
  if (!match) throw Error('Enter a dimension, for example 600 mm or 23 1/2".');
  const number = match[1].trim(), suffix = match[2] || displayUnit;
  let value: number;
  const fraction = number.match(/^(?:(\d+)\s+)?(\d+)\s*\/\s*(\d+)$/);
  if (fraction) {
    if (Number(fraction[3]) === 0) throw Error('Fraction denominator cannot be zero.');
    value = Number(fraction[1] || 0) + Number(fraction[2]) / Number(fraction[3]);
  } else {
    if (!/^[+]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(number)) throw Error('Use a decimal or fraction, optionally followed by mm, cm, m, or in.');
    value = Number(number);
  }
  const factor = suffix === 'mm' ? 1 : suffix === 'cm' ? 10 : suffix === 'm' ? 1000 : 25.4;
  const mm = value * factor;
  if (!Number.isFinite(mm) || mm < 0 || mm > 1000000) throw Error('Dimension must be between 0 and 1,000,000 mm.');
  return mm;
}
export function fractionalInches(mm:number,precision=64):string {
  if(!Number.isFinite(mm))return '';
  const ticks=Math.round(mm/25.4*precision),whole=Math.floor(ticks/precision);
  let numerator=ticks%precision,denominator=precision;
  if(!numerator)return String(whole);
  while(numerator%2===0){numerator/=2;denominator/=2;}
  return `${whole?`${whole} `:''}${numerator}/${denominator}`;
}
export function displayDimension(mm: number, unit: 'mm' | 'in', format:'decimal'|'fraction'='decimal',precision=64) {
  if(unit==='in'&&format==='fraction')return fractionalInches(mm,precision);
  return Number.isFinite(mm) ? String(Number((mm / (unit === 'in' ? 25.4 : 1)).toFixed(5))) : '';
}
