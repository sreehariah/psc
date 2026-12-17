#!/usr/bin/env node
/**
 * English grammar/vocabulary MCQ generator from curated, correct data.
 * Each item has a verified answer; distractors are drawn from the pool.
 * Output: data/generated-english.json
 */
const fs = require('fs');
const path = require('path');

const TOPIC = 'English Grammar';
const out = [];
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const shuffle = (a) => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

function build(q, correct, distractorPool, explanation, difficulty = 2) {
  const opts = new Set([correct]);
  const pool = shuffle(distractorPool);
  for (const d of pool) { if (opts.size >= 4) break; if (d !== correct) opts.add(d); }
  if (opts.size < 4) return;
  const arr = shuffle([...opts]);
  out.push({ topic: TOPIC, q, options: arr, answer: arr.indexOf(correct), explanation, difficulty, source: 'generated' });
}

// [word, synonym]
const SYN = [["brave","courageous"],["happy","joyful"],["huge","enormous"],["fast","rapid"],["angry","furious"],
["rich","wealthy"],["clever","intelligent"],["calm","tranquil"],["begin","commence"],["end","terminate"],
["famous","renowned"],["honest","truthful"],["sad","sorrowful"],["strong","powerful"],["weak","feeble"],
["beautiful","gorgeous"],["difficult","arduous"],["easy","simple"],["afraid","frightened"],["help","assist"],
["big","large"],["small","tiny"],["ancient","old"],["quick","swift"],["wise","sagacious"],["brief","short"],
["loyal","faithful"],["generous","benevolent"],["bright","brilliant"],["quiet","silent"]];
const SYN_POOL = ["timid","dull","slow","poor","cruel","noisy","modern","complex","gentle","harsh","vague","minor","false","hostile","clumsy"];

// [word, antonym]
const ANT = [["ancient","modern"],["brave","cowardly"],["victory","defeat"],["expand","contract"],["accept","reject"],
["artificial","natural"],["permanent","temporary"],["praise","criticize"],["generous","selfish"],["humble","arrogant"],
["transparent","opaque"],["optimist","pessimist"],["include","exclude"],["ascend","descend"],["liquid","solid"],
["import","export"],["guilty","innocent"],["frequent","rare"],["visible","invisible"],["benevolent","malevolent"],
["unite","divide"],["expand","shrink"],["bold","timid"],["wealth","poverty"],["praise","blame"]];
const ANT_POOL = ["ancient","sweet","strong","happy","clear","open","true","soft","heavy","bright","clean","wide"];

// [correct spelling, misspellings...]
const SPELL = [["definitely",["definately","definitley","definetly"]],["occasion",["occassion","ocasion","occassion"]],
["separate",["seperate","separete","seperete"]],["necessary",["neccessary","necessery","nessecary"]],
["government",["goverment","govenment","governmant"]],["committee",["commitee","comittee","committe"]],
["privilege",["priviledge","privelege","privilage"]],["maintenance",["maintainance","maintenence","maintanance"]],
["accommodate",["accomodate","acommodate","accommadate"]],["embarrass",["embarass","embarras","embaras"]],
["beginning",["begining","beggining","beginnning"]],["receive",["recieve","receve","recieve"]],
["conscience",["concience","consience","conscence"]],["liaison",["liason","liaision","liasion"]],
["millennium",["millenium","milennium","millenium"]],["rhythm",["rythm","rhytham","rhytm"]]];

// [phrase, one-word]
const OWS = [["a person who writes books","author"],["a person who studies stars","astronomer"],
["one who cannot read or write","illiterate"],["a place where money is kept","bank"],
["a doctor for animals","veterinarian"],["one who loves mankind","philanthropist"],
["a person who cannot hear","deaf"],["murder of a king","regicide"],["one who walks on foot","pedestrian"],
["a government by the people","democracy"],["words of a departed person","will"],
["one who studies the past","historian"],["a medicine that kills germs","antiseptic"],
["list of items of business at a meeting","agenda"],["one who repairs machines","mechanic"],
["a person who flies an aircraft","pilot"],["study of the human body","anatomy"],["one who eats everything","omnivore"]];
const OWS_POOL = ["editor","scientist","engineer","novice","orphan","tyrant","traitor","optimist","fugitive","spectator"];

// [singular, plural]
const PLURAL = [["child","children"],["man","men"],["woman","women"],["foot","feet"],["tooth","teeth"],
["mouse","mice"],["goose","geese"],["ox","oxen"],["leaf","leaves"],["knife","knives"],["life","lives"],
["potato","potatoes"],["city","cities"],["baby","babies"],["datum","data"],["crisis","crises"],["cactus","cacti"]];
const PLURAL_POOL = ["childs","mans","foots","mouses","leafs","lifes","citys","gooses","tooths"];

// [sentence with blank, correct preposition]
const PREP = [["He has been living here ___ 2015.","since"],["She is good ___ mathematics.","at"],
["The book is ___ the table.","on"],["He is afraid ___ dogs.","of"],["They arrived ___ the airport.","at"],
["I will meet you ___ Monday.","on"],["She is fond ___ music.","of"],["Divide this ___ two parts.","into"],
["He succeeded ___ his efforts.","in"],["The train is ___ time.","on"],["He jumped ___ the river.","into"],
["Walk ___ the road carefully.","across"]];
const PREP_POOL = ["in","on","at","of","to","for","with","from","into","by","across","since"];

SYN.forEach(([w, s]) => build(`Choose the SYNONYM of '${w}':`, s, [...SYN_POOL, ...SYN.map(x => x[1])], `A synonym of '${w}' is '${s}'.`, 2));
ANT.forEach(([w, a]) => build(`Choose the ANTONYM of '${w}':`, a, [...ANT_POOL, ...ANT.map(x => x[1])], `The antonym of '${w}' is '${a}'.`, 2));
SPELL.forEach(([c, ms]) => build(`Choose the correctly spelt word:`, c, ms, `The correct spelling is '${c}'.`, 2));
OWS.forEach(([p, w]) => build(`One word for '${p}':`, w, [...OWS_POOL, ...OWS.map(x => x[1])], `'${w}' means '${p}'.`, 2));
PLURAL.forEach(([s, p]) => build(`What is the plural of '${s}'?`, p, [...PLURAL_POOL, ...PLURAL.map(x => x[1])], `The plural of '${s}' is '${p}'.`, 1));
PREP.forEach(([s, p]) => build(`Fill in the blank: ${s}`, p, PREP_POOL, `The correct preposition is '${p}'.`, 2));

fs.writeFileSync(path.resolve(__dirname, '..', 'data', 'generated-english.json'), JSON.stringify(out, null, 1));
console.log(`Generated ${out.length} English MCQs -> data/generated-english.json`);
