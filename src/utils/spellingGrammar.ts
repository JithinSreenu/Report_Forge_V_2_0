import type { DocBlock, ReportDocument } from '../types/document';
import { stripHtmlToText } from './paginationEngine';

export type SpellLang = 'en-US' | 'en-GB';

export interface SpellGrammarIssue {
  id: string;
  blockId: string;
  kind: 'spelling' | 'grammar' | 'variant';
  word: string;
  message: string;
  suggestions: string[];
  context: string;
}

const PERSONAL_DICT_KEY = 'reportforge_personal_dict_v1';

export function loadPersonalDictionary(): string[] {
  try {
    const raw = localStorage.getItem(PERSONAL_DICT_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((s) => typeof s === 'string') : [];
  } catch {
    return [];
  }
}

export function addToPersonalDictionary(word: string): string[] {
  const clean = word.trim().toLowerCase();
  if (!clean) return loadPersonalDictionary();
  const cur = loadPersonalDictionary();
  if (cur.includes(clean)) return cur;
  const next = [...cur, clean];
  try {
    localStorage.setItem(PERSONAL_DICT_KEY, JSON.stringify(next));
  } catch {
    // ignore storage limits
  }
  return next;
}

// [US, UK] pairs for dialect-aware spelling detection & 1-click conversion
const US_UK_PAIRS: [string, string][] = [
  ['color', 'colour'],
  ['colors', 'colours'],
  ['colored', 'coloured'],
  ['center', 'centre'],
  ['centered', 'centred'],
  ['centers', 'centres'],
  ['analyze', 'analyse'],
  ['analyzed', 'analysed'],
  ['analyzing', 'analysing'],
  ['behavior', 'behaviour'],
  ['behaviors', 'behaviours'],
  ['organization', 'organisation'],
  ['organizations', 'organisations'],
  ['organize', 'organise'],
  ['organized', 'organised'],
  ['optimize', 'optimise'],
  ['optimized', 'optimised'],
  ['finalize', 'finalise'],
  ['finalized', 'finalised'],
  ['summarize', 'summarise'],
  ['customize', 'customise'],
  ['customized', 'customised'],
  ['standardize', 'standardise'],
  ['recognize', 'recognise'],
  ['minimize', 'minimise'],
  ['maximize', 'maximise'],
  ['prioritize', 'prioritise'],
  ['authorize', 'authorise'],
  ['authorized', 'authorised'],
  ['canceled', 'cancelled'],
  ['canceling', 'cancelling'],
  ['labeled', 'labelled'],
  ['labeling', 'labelling'],
  ['modeled', 'modelled'],
  ['modeling', 'modelling'],
  ['gray', 'grey'],
  ['defense', 'defence'],
  ['license', 'licence'],
  ['catalog', 'catalogue'],
  ['judgment', 'judgement'],
  ['favor', 'favour'],
  ['favorable', 'favourable'],
  ['honor', 'honour'],
  ['labor', 'labour'],
  ['neighbor', 'neighbour'],
  ['meter', 'metre'],
  ['meters', 'metres'],
  ['liter', 'litre'],
  ['fiber', 'fibre'],
  ['aluminum', 'aluminium'],
  ['check', 'cheque'],
  ['program', 'programme'],
  ['fulfill', 'fulfil'],
  ['enrollment', 'enrolment'],
  ['traveling', 'travelling'],
  ['traveled', 'travelled'],
  ['aging', 'ageing'],
  ['dialog', 'dialogue'],
  ['analog', 'analogue'],
  ['artifact', 'artefact'],
  ['maneuver', 'manoeuvre'],
  ['pediatric', 'paediatric'],
  ['specialty', 'speciality'],
  ['utilize', 'utilise'],
  ['utilized', 'utilised'],
  ['initialize', 'initialise'],
  ['synchronize', 'synchronise'],
  ['verify', 'verify'],
  ['realize', 'realise'],
  ['emphasize', 'emphasise'],
  ['characterize', 'characterise'],
  ['visualize', 'visualise'],
  ['stabilize', 'stabilise'],
  ['calibrate', 'calibrate'],
];

// Extensive offline common typos & report/engineering misspellings
const COMMON_TYPOS: Record<string, string[]> = {
  teh: ['the'],
  hte: ['the'],
  adn: ['and'],
  nad: ['and'],
  taht: ['that'],
  thta: ['that'],
  waht: ['what'],
  wihch: ['which'],
  wich: ['which'],
  recieve: ['receive'],
  recieved: ['received'],
  recieving: ['receiving'],
  beleive: ['believe'],
  acheive: ['achieve'],
  acheived: ['achieved'],
  seperate: ['separate'],
  seperated: ['separated'],
  occured: ['occurred'],
  occurence: ['occurrence'],
  ocurrence: ['occurrence'],
  refered: ['referred'],
  neccessary: ['necessary'],
  necesary: ['necessary'],
  accomodate: ['accommodate'],
  acommodate: ['accommodate'],
  adress: ['address'],
  addres: ['address'],
  aggrement: ['agreement'],
  allign: ['align'],
  allignment: ['alignment'],
  alligned: ['aligned'],
  anaylsis: ['analysis'],
  analisys: ['analysis'],
  appoval: ['approval'],
  aproved: ['approved'],
  arguement: ['argument'],
  assesment: ['assessment'],
  assureance: ['assurance'],
  availabe: ['available'],
  avalable: ['available'],
  basline: ['baseline'],
  begining: ['beginning'],
  bellow: ['below'],
  betwen: ['between'],
  buisness: ['business'],
  bussiness: ['business'],
  calender: ['calendar'],
  calibraton: ['calibration'],
  catagory: ['category'],
  catagories: ['categories'],
  certifcate: ['certificate'],
  changd: ['changed'],
  cheking: ['checking'],
  colum: ['column'],
  colums: ['columns'],
  comittee: ['committee'],
  commited: ['committed'],
  comparision: ['comparison'],
  compatability: ['compatibility'],
  compleat: ['complete'],
  compleated: ['completed'],
  completly: ['completely'],
  compliace: ['compliance'],
  concusion: ['conclusion'],
  confrim: ['confirm'],
  consistant: ['consistent'],
  contant: ['content'],
  contants: ['contents'],
  controll: ['control'],
  controlls: ['controls'],
  corect: ['correct'],
  costom: ['custom'],
  costomise: ['customise', 'customize'],
  curent: ['current'],
  corrent: ['current'],
  defalt: ['default'],
  definately: ['definitely'],
  definitly: ['definitely'],
  dependancy: ['dependency'],
  discription: ['description'],
  decription: ['description'],
  desing: ['design'],
  detial: ['detail'],
  detials: ['details'],
  devlopment: ['development'],
  differant: ['different'],
  differnt: ['different'],
  documet: ['document'],
  documnt: ['document'],
  documets: ['documents'],
  duplication: ['duplication'],
  effeciency: ['efficiency'],
  efective: ['effective'],
  elemnt: ['element'],
  enivronment: ['environment'],
  equipement: ['equipment'],
  eqation: ['equation'],
  evalute: ['evaluate'],
  excell: ['Excel'],
  excution: ['execution'],
  exisiting: ['existing'],
  expectd: ['expected'],
  extention: ['extension'],
  failur: ['failure'],
  feild: ['field'],
  finacial: ['financial'],
  follwing: ['following'],
  formate: ['format'],
  formated: ['formatted'],
  forword: ['forward'],
  fuction: ['function'],
  funtion: ['function'],
  goverment: ['government'],
  grammer: ['grammar'],
  guarentee: ['guarantee'],
  guidlines: ['guidelines'],
  headding: ['heading'],
  hedding: ['heading'],
  heigth: ['height'],
  hierachy: ['hierarchy'],
  implemetation: ['implementation'],
  imporant: ['important'],
  importent: ['important'],
  improvment: ['improvement'],
  includ: ['include'],
  independant: ['independent'],
  indepentant: ['independent'],
  indvidual: ['individual'],
  informtion: ['information'],
  inital: ['initial'],
  inspecion: ['inspection'],
  inspction: ['inspection'],
  instad: ['instead'],
  intallation: ['installation'],
  inteligent: ['intelligent'],
  intermedate: ['intermediate'],
  knowlege: ['knowledge'],
  langauge: ['language'],
  lenght: ['length'],
  libary: ['library'],
  liason: ['liaison'],
  listng: ['listing'],
  locaton: ['location'],
  maintenence: ['maintenance'],
  managment: ['management'],
  manufature: ['manufacture'],
  marigin: ['margin'],
  maxium: ['maximum'],
  measurment: ['measurement'],
  mesurement: ['measurement'],
  milstone: ['milestone'],
  minium: ['minimum'],
  mispelled: ['misspelled'],
  modificaton: ['modification'],
  muli: ['multi'],
  noticable: ['noticeable'],
  numebr: ['number'],
  numering: ['numbering'],
  objecive: ['objective'],
  offine: ['offline'],
  oparation: ['operation'],
  optinal: ['optional'],
  orientaton: ['orientation'],
  orignal: ['original'],
  outputted: ['output'],
  overalp: ['overlap'],
  paragrph: ['paragraph'],
  perfomance: ['performance'],
  performace: ['performance'],
  permision: ['permission'],
  posible: ['possible'],
  possibel: ['possible'],
  potental: ['potential'],
  previwe: ['preview'],
  primery: ['primary'],
  principel: ['principle'],
  procces: ['process'],
  proccess: ['process'],
  proceduer: ['procedure'],
  proffesional: ['professional'],
  projct: ['project'],
  provison: ['provision'],
  provistion: ['provision'],
  quaterly: ['quarterly'],
  questionaire: ['questionnaire'],
  recomend: ['recommend'],
  reccomend: ['recommend'],
  refference: ['reference'],
  referance: ['reference'],
  reort: ['report'],
  reprot: ['report'],
  repoort: ['report'],
  reqired: ['required'],
  requierd: ['required'],
  requirment: ['requirement'],
  resistence: ['resistance'],
  resouce: ['resource'],
  responce: ['response'],
  revison: ['revision'],
  sceduled: ['scheduled'],
  schedual: ['schedule'],
  secion: ['section'],
  selec: ['select'],
  selction: ['selection'],
  sensative: ['sensitive'],
  signiture: ['signature'],
  similiar: ['similar'],
  softwere: ['software'],
  speling: ['spelling'],
  standerd: ['standard'],
  statment: ['statement'],
  struture: ['structure'],
  submited: ['submitted'],
  sucessful: ['successful'],
  succesful: ['successful'],
  sumary: ['summary'],
  suport: ['support'],
  suppor: ['support'],
  suprise: ['surprise'],
  tabel: ['table'],
  tabels: ['tables'],
  tempate: ['template'],
  templete: ['template'],
  temprature: ['temperature'],
  thresold: ['threshold'],
  togather: ['together'],
  tolerence: ['tolerance'],
  tommorow: ['tomorrow'],
  trasparancy: ['transparency'],
  undu: ['undo'],
  untill: ['until'],
  updation: ['update'],
  ususal: ['usual'],
  valdiation: ['validation'],
  validaton: ['validation'],
  varience: ['variance'],
  verfication: ['verification'],
  verison: ['version'],
  verticle: ['vertical'],
  visable: ['visible'],
  warrenty: ['warranty'],
  widht: ['width'],
  writting: ['writing'],
};

function matchCase(source: string, replacement: string): string {
  if (source === source.toUpperCase() && source.length > 1) return replacement.toUpperCase();
  if (source[0] === source[0].toUpperCase()) {
    return replacement[0].toUpperCase() + replacement.slice(1);
  }
  return replacement;
}

function getSnippet(text: string, idx: number, len: number): string {
  const start = Math.max(0, idx - 18);
  const end = Math.min(text.length, idx + len + 18);
  return `${start > 0 ? '…' : ''}${text.slice(start, end)}${end < text.length ? '…' : ''}`;
}

export function scanTextForIssues(
  text: string,
  blockId: string,
  lang: SpellLang,
  ignoredWords: Set<string>
): SpellGrammarIssue[] {
  const issues: SpellGrammarIssue[] = [];
  if (!text || !text.trim()) return issues;

  // Build US/UK lookup map for active locale
  const wrongVariantMap = new Map<string, string>();
  for (const [us, uk] of US_UK_PAIRS) {
    if (us === uk) continue;
    if (lang === 'en-US') wrongVariantMap.set(uk, us);
    else wrongVariantMap.set(us, uk);
  }

  // 1. Repeated consecutive words ("the the")
  const dupRegex = /\b([A-Za-z]+)\s+\1\b/gi;
  let m: RegExpExecArray | null;
  while ((m = dupRegex.exec(text)) !== null) {
    issues.push({
      id: `dup_${blockId}_${m.index}`,
      blockId,
      kind: 'grammar',
      word: m[0],
      message: `Repeated word "${m[1]}".`,
      suggestions: [m[1]],
      context: getSnippet(text, m.index, m[0].length),
    });
  }

  // 2. Double spaces inside sentence
  const dblSpaceRegex = /([A-Za-z0-9,]) {2,}([A-Za-z0-9])/g;
  while ((m = dblSpaceRegex.exec(text)) !== null) {
    issues.push({
      id: `sp_${blockId}_${m.index}`,
      blockId,
      kind: 'grammar',
      word: m[0],
      message: 'Extra space between words.',
      suggestions: [`${m[1]} ${m[2]}`],
      context: getSnippet(text, m.index, m[0].length),
    });
  }

  // 3. Missing space after punctuation ("word.Next")
  const missingSpaceRegex = /([A-Za-z]{2,})([,;:.])([A-Za-z]{2,})/g;
  while ((m = missingSpaceRegex.exec(text)) !== null) {
    if (/\.(com|org|net|gov|edu|io|html|pdf|doc|xls|rfg|json)$/i.test(m[0])) continue;
    issues.push({
      id: `msp_${blockId}_${m.index}`,
      blockId,
      kind: 'grammar',
      word: m[0],
      message: `Missing space after "${m[2]}".`,
      suggestions: [`${m[1]}${m[2]} ${m[3]}`],
      context: getSnippet(text, m.index, m[0].length),
    });
  }

  // 4. "a" before vowel sound ("a apple") / "an" before consonant ("an table")
  const articleRegex = /\b(a)\s+([aeiou][a-z]{2,})\b/gi;
  while ((m = articleRegex.exec(text)) !== null) {
    const nextW = m[2].toLowerCase();
    if (/^(uni|use|eu|one|once)/.test(nextW)) continue;
    issues.push({
      id: `art_${blockId}_${m.index}`,
      blockId,
      kind: 'grammar',
      word: m[0],
      message: `Use "an" before vowel sound "${m[2]}".`,
      suggestions: [`${matchCase(m[1], 'an')} ${m[2]}`],
      context: getSnippet(text, m.index, m[0].length),
    });
  }

  // 5. Lowercase sentence start after period/question/exclamation
  const capRegex = /[.!?]\s+([a-z][a-z]+)/g;
  while ((m = capRegex.exec(text)) !== null) {
    const word = m[1];
    const cap = word[0].toUpperCase() + word.slice(1);
    issues.push({
      id: `cap_${blockId}_${m.index}`,
      blockId,
      kind: 'grammar',
      word,
      message: `Sentence should start with a capital letter.`,
      suggestions: [cap],
      context: getSnippet(text, m.index, m[0].length),
    });
  }

  // 6. Word-by-word Typo & US/UK Variant check
  const wordRegex = /\b[A-Za-z]{2,}\b/g;
  while ((m = wordRegex.exec(text)) !== null) {
    const raw = m[0];
    const low = raw.toLowerCase();
    if (ignoredWords.has(low)) continue;

    if (COMMON_TYPOS[low]) {
      issues.push({
        id: `typo_${blockId}_${m.index}_${low}`,
        blockId,
        kind: 'spelling',
        word: raw,
        message: `Possible spelling mistake: "${raw}".`,
        suggestions: COMMON_TYPOS[low].map((s) => matchCase(raw, s)),
        context: getSnippet(text, m.index, raw.length),
      });
      continue;
    }

    const expectedVariant = wrongVariantMap.get(low);
    if (expectedVariant) {
      issues.push({
        id: `var_${blockId}_${m.index}_${low}`,
        blockId,
        kind: 'variant',
        word: raw,
        message: `${lang === 'en-US' ? 'UK' : 'US'} spelling detected ("${raw}"). Use ${lang === 'en-US' ? 'US' : 'UK'} "${matchCase(raw, expectedVariant)}".`,
        suggestions: [matchCase(raw, expectedVariant)],
        context: getSnippet(text, m.index, raw.length),
      });
    }
  }

  return issues;
}

export function scanDocumentSpellingAndGrammar(
  doc: ReportDocument,
  lang: SpellLang,
  ignoredWords: Set<string>
): SpellGrammarIssue[] {
  const all: SpellGrammarIssue[] = [];
  for (const b of doc.blocks) {
    if (b.type === 'paragraph' || b.type === 'heading' || b.type === 'textbox' || b.type === 'callout') {
      all.push(...scanTextForIssues(stripHtmlToText(b.html), b.id, lang, ignoredWords));
    } else if (b.type === 'checklist') {
      all.push(...scanTextForIssues(b.title, b.id, lang, ignoredWords));
      b.items.forEach((it) => all.push(...scanTextForIssues(it.text, b.id, lang, ignoredWords)));
    } else if (b.type === 'table') {
      if (b.caption) all.push(...scanTextForIssues(b.caption, b.id, lang, ignoredWords));
      b.rows.forEach((row) =>
        row.forEach((cell) => {
          if (cell.kind === 'text' && cell.raw && !cell.raw.trim().startsWith('=')) {
            all.push(...scanTextForIssues(cell.raw, b.id, lang, ignoredWords));
          }
        })
      );
    } else if (b.type === 'cover') {
      all.push(...scanTextForIssues(b.title, b.id, lang, ignoredWords));
      all.push(...scanTextForIssues(b.subtitle, b.id, lang, ignoredWords));
    }
  }
  return all;
}

export function applySuggestionToBlock(block: DocBlock, target: string, replacement: string): DocBlock {
  const replaceOnce = (src: string): string => {
    const escaped = target.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = /^\w/.test(target) && /\w$/.test(target)
      ? new RegExp(`\\b${escaped}\\b`)
      : new RegExp(escaped);
    return src.replace(re, replacement);
  };
  if (block.type === 'paragraph' || block.type === 'heading' || block.type === 'textbox' || block.type === 'callout') {
    return { ...block, html: replaceOnce(block.html) };
  }
  if (block.type === 'checklist') {
    return {
      ...block,
      title: replaceOnce(block.title),
      items: block.items.map((it) => ({ ...it, text: replaceOnce(it.text) })),
    };
  }
  if (block.type === 'table') {
    let done = false;
    const nextCaption = replaceOnce(block.caption);
    if (nextCaption !== block.caption) done = true;
    const nextRows = block.rows.map((row) =>
      row.map((c) => {
        if (!done && c.kind === 'text' && !c.raw.trim().startsWith('=')) {
          const nr = replaceOnce(c.raw);
          if (nr !== c.raw) {
            done = true;
            return { ...c, raw: nr };
          }
        }
        return c;
      })
    );
    return { ...block, caption: nextCaption, rows: nextRows };
  }
  if (block.type === 'cover') {
    return { ...block, title: replaceOnce(block.title), subtitle: replaceOnce(block.subtitle) };
  }
  return block;
}
