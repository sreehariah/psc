#!/usr/bin/env node
/**
 * Programmatic generator for quantitative & reasoning MCQs.
 * Every correct answer is COMPUTED, so it is guaranteed right.
 * Distractors are generated to be plausible, distinct and wrong.
 * Output: data/generated-quant.json
 *
 * Usage:  node scripts/gen_quant.cjs [count]   (default 1200)
 */
const fs = require('fs');
const path = require('path');

const TARGET = parseInt(process.argv[2] || '1200', 10);
const out = [];
const seen = new Set();

const ri = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
const gcd = (a, b) => (b === 0 ? a : gcd(b, a % b));

// Build an MCQ from a correct value + a distractor-generator.
function mcq(topic, q, correct, distractorFn, explanation, difficulty = 2) {
  const key = q.replace(/\s+/g, ' ').trim();
  if (seen.has(key)) return null;
  const opts = new Set([String(correct)]);
  let guard = 0;
  while (opts.size < 4 && guard++ < 50) {
    const d = distractorFn();
    if (d != null && String(d) !== String(correct)) opts.add(String(d));
  }
  if (opts.size < 4) return null;
  const arr = [...opts];
  for (let i = arr.length - 1; i > 0; i--) { const j = ri(0, i); [arr[i], arr[j]] = [arr[j], arr[i]]; }
  seen.add(key);
  return { topic, q: key, options: arr, answer: arr.indexOf(String(correct)),
    explanation, difficulty, source: 'generated' };
}

const QUANT = 'Maths & Mental Ability';

const templates = [
  // Average
  () => { const n = ri(3, 6); const nums = Array.from({ length: n }, () => ri(5, 60));
    const avg = nums.reduce((a, b) => a + b, 0) / n;
    if (!Number.isInteger(avg)) return null;
    return mcq(QUANT, `What is the average of ${nums.join(', ')}?`, avg,
      () => avg + ri(-6, 6), `Average = (sum ${nums.reduce((a,b)=>a+b,0)}) / ${n} = ${avg}.`, 1); },
  // Percentage of a number
  () => { const p = pick([5, 10, 15, 20, 25, 40, 50, 75]); const base = ri(2, 40) * 10;
    const val = (p * base) / 100; if (!Number.isInteger(val)) return null;
    return mcq(QUANT, `What is ${p}% of ${base}?`, val,
      () => val + ri(-5, 5) * 2, `${p}% of ${base} = ${p}/100 x ${base} = ${val}.`, 1); },
  // Find number given its percentage
  () => { const p = pick([10, 20, 25, 50]); const val = ri(2, 20) * p; const num = (val * 100) / p;
    if (!Number.isInteger(num)) return null;
    return mcq(QUANT, `If ${p}% of a number is ${val}, what is the number?`, num,
      () => num + ri(-4, 4) * 5, `Number = ${val} / ${p}% = ${val} x 100/${p} = ${num}.`, 2); },
  // Simple interest
  () => { const P = ri(2, 20) * 500; const R = pick([4, 5, 6, 8, 10]); const T = ri(2, 5);
    const si = (P * R * T) / 100;
    return mcq(QUANT, `Find the simple interest on Rs. ${P} at ${R}% per annum for ${T} years.`, si,
      () => si + ri(-5, 5) * 50, `SI = PRT/100 = ${P}x${R}x${T}/100 = ${si}.`, 2); },
  // Profit percentage
  () => { const cp = ri(2, 20) * 50; const prof = pick([10, 20, 25, 50]); const sp = cp + (cp * prof) / 100;
    if (!Number.isInteger(sp)) return null;
    return mcq(QUANT, `An article bought for Rs. ${cp} is sold for Rs. ${sp}. Find the profit percentage.`, prof + '%',
      () => (prof + ri(-3, 3) * 5) + '%', `Profit = ${sp - cp}; profit% = ${sp - cp}/${cp} x 100 = ${prof}%.`, 2); },
  // Speed = distance/time
  () => { const sp = ri(3, 12) * 10; const t = ri(2, 6); const d = sp * t;
    return mcq(QUANT, `A vehicle covers ${d} km in ${t} hours. What is its average speed?`, sp + ' km/h',
      () => (sp + ri(-4, 4) * 5) + ' km/h', `Speed = distance/time = ${d}/${t} = ${sp} km/h.`, 1); },
  // Time and work (together)
  () => { const a = ri(2, 12); let b = ri(2, 12); if (a === b) b += 1;
    const prod = a * b, sum = a + b; const g = gcd(prod, sum);
    const num = prod / g, den = sum / g; const ans = den === 1 ? `${num}` : `${num}/${den}`;
    return mcq(QUANT, `A can do a work in ${a} days and B in ${b} days. Working together, in how many days will they finish it?`,
      ans, () => { const x = num + ri(-2, 3); return den === 1 ? `${x}` : `${x}/${den}`; },
      `Together = (${a}x${b})/(${a}+${b}) = ${prod}/${sum} = ${ans} days.`, 3); },
  // Ratio division
  () => { const total = ri(6, 30) * 100; const r1 = ri(1, 5); let r2 = ri(1, 5);
    const share = (total * r1) / (r1 + r2); if (!Number.isInteger(share)) return null;
    return mcq(QUANT, `Rs. ${total} is divided between two people in the ratio ${r1}:${r2}. What is the first person's share?`,
      share, () => share + ri(-5, 5) * 20, `First share = ${total} x ${r1}/(${r1}+${r2}) = ${share}.`, 2); },
  // HCF
  () => { const a = ri(2, 12) * 6; const b = ri(2, 12) * 6; const h = gcd(a, b);
    return mcq(QUANT, `What is the HCF of ${a} and ${b}?`, h,
      () => { const ds = [1, 2, 3, 4, 6, 12]; return h + pick(ds) * pick([-1, 1]); },
      `The highest common factor of ${a} and ${b} is ${h}.`, 2); },
  // Number series: arithmetic
  () => { const start = ri(2, 10); const d = ri(2, 9); const seq = Array.from({ length: 5 }, (_, i) => start + i * d);
    const next = start + 5 * d;
    return mcq(QUANT, `Find the next term: ${seq.join(', ')}, ?`, next,
      () => next + ri(-3, 3), `Common difference is ${d}; next = ${seq[4]} + ${d} = ${next}.`, 1); },
  // Number series: squares
  () => { const s = ri(2, 6); const seq = Array.from({ length: 4 }, (_, i) => (s + i) ** 2); const next = (s + 4) ** 2;
    return mcq(QUANT, `Find the next term in the series: ${seq.join(', ')}, ?`, next,
      () => next + ri(1, 6) * pick([-1, 1]), `These are perfect squares; next = ${s + 4}^2 = ${next}.`, 2); },
  // Ages
  () => { const son = ri(5, 15); const k = pick([2, 3, 4]); const father = son * k; const yrs = ri(3, 8);
    return mcq(QUANT, `A father is ${k} times as old as his son. If the son is ${son} years old, how old is the father?`,
      father, () => father + ri(-3, 3) * 2, `Father = ${k} x ${son} = ${father} years.`, 1); },
  // Train crossing a pole
  () => { const len = ri(5, 30) * 10; const sp = ri(2, 6) * 10; const spms = (sp * 5) / 18;
    const t = len / spms; if (!Number.isInteger(t)) return null;
    return mcq(QUANT, `A train ${len} m long is running at ${sp} km/h. How long will it take to cross a pole?`,
      t + ' sec', () => (t + ri(-4, 4)) + ' sec', `Speed = ${sp}x5/18 = ${spms} m/s; time = ${len}/${spms} = ${t} sec.`, 3); },
  // Percentage increase
  () => { const base = ri(2, 20) * 50; const p = pick([10, 20, 25, 50]); const res = base + (base * p) / 100;
    if (!Number.isInteger(res)) return null;
    return mcq(QUANT, `If ${base} is increased by ${p}%, what is the result?`, res,
      () => res + ri(-5, 5) * 10, `${base} + ${p}% of ${base} = ${base} + ${res - base} = ${res}.`, 1); },
  // Calendar: day after N days
  () => { const days = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
    const start = ri(0, 6); const n = ri(8, 400); const ans = days[(start + n) % 7];
    return mcq(QUANT, `If today is ${days[start]}, what day will it be after ${n} days?`, ans,
      () => pick(days), `${n} mod 7 = ${n % 7}; ${days[start]} + ${n % 7} days = ${ans}.`, 2); },
  // Coding-decoding: shift by 1 (next letter)
  () => { const words = ['CAT','DOG','SUN','BOOK','TREE','FISH','BIRD','LAMP','KING','GOLD','RAIN','MOON'];
    const w = pick(words); const shift = ri(1, 3);
    const enc = [...w].map((c) => String.fromCharCode(((c.charCodeAt(0) - 65 + shift) % 26) + 65)).join('');
    return mcq('Maths & Mental Ability', `In a certain code, each letter is moved ${shift} step(s) forward in the alphabet. How is "${w}" written?`,
      enc, () => [...w].map((c) => String.fromCharCode(((c.charCodeAt(0) - 65 + ri(1,5)) % 26) + 65)).join(''),
      `Each letter of ${w} shifted ${shift} forward gives ${enc}.`, 2); },
  // Odd one out: one non-prime among primes
  () => { const primes = [11,13,17,19,23,29,31,37,41,43,47,53]; const comps = [15,21,25,27,33,35,49,51,55];
    const chosen = []; while (chosen.length < 3) { const p = pick(primes); if (!chosen.includes(p)) chosen.push(p); }
    const odd = pick(comps); const all = [...chosen, odd]; for (let i=all.length-1;i>0;i--){const j=ri(0,i);[all[i],all[j]]=[all[j],all[i]];}
    return mcq('Maths & Mental Ability', `Find the odd one out: ${all.join(', ')}`, odd,
      () => pick(chosen), `${chosen.join(', ')} are prime numbers; ${odd} is composite (the odd one).`, 2); },
];

let guard = 0;
while (out.length < TARGET && guard++ < TARGET * 40) {
  const q = pick(templates)();
  if (q) out.push(q);
}

const outPath = path.resolve(__dirname, '..', 'data', 'generated-quant.json');
fs.writeFileSync(outPath, JSON.stringify(out, null, 1));
console.log(`Generated ${out.length} computed MCQs -> data/generated-quant.json`);
