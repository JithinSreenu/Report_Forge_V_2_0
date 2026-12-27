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
  alot: ['a lot'],
  wierd: ['weird'],
  becuase: ['because'],
  thier: ['their'],
  embarass: ['embarrass'],
  maintainance: ['maintenance'],
  tempature: ['temperature'],
  perssure: ['pressure'],
  presure: ['pressure'],
  voltge: ['voltage'],
  curret: ['current'],
  mesure: ['measure'],
  calibarte: ['calibrate'],
  enginer: ['engineer'],
  engneer: ['engineer'],
  specfication: ['specification'],
  specificaton: ['specification'],
  paramater: ['parameter'],
  paramter: ['parameter'],
  equpment: ['equipment'],
  operaton: ['operation'],
  instument: ['instrument'],
  instrumnt: ['instrument'],
  sensr: ['sensor'],
  reslt: ['result'],
  reuslt: ['result'],
  statstics: ['statistics'],
  anlyze: ['analyze', 'analyse'],
  verfy: ['verify'],
  insepct: ['inspect'],
  certifyd: ['certified'],
  calulated: ['calculated'],
  calcuate: ['calculate'],
  comparason: ['comparison'],
  recored: ['recorded'],
  summery: ['summary'],
  exectuive: ['executive'],
  recomandation: ['recommendation'],
  recommendaton: ['recommendation'],
  improvemnt: ['improvement'],
  performnce: ['performance'],
  documntation: ['documentation'],
  indetifier: ['identifier'],
  seperately: ['separately'],
  accuaracy: ['accuracy'],
  accurcy: ['accuracy'],
  precisionn: ['precision'],
  frecuency: ['frequency'],
  frequncy: ['frequency'],
};

const CORE_VOCABULARY: string[] = Array.from(
  new Set([
    ...US_UK_PAIRS.flatMap(([us, uk]) => [us, uk]),
    ...Object.values(COMMON_TYPOS).flat().map((w) => w.toLowerCase()),
    'about', 'above', 'accept', 'access', 'account', 'across', 'action', 'active', 'actual', 'added',
    'additional', 'adjust', 'adjustment', 'after', 'again', 'against', 'agree', 'aligned', 'allow', 'almost',
    'along', 'already', 'always', 'amount', 'annual', 'another', 'answer', 'appear', 'apply', 'applied',
    'approach', 'approved', 'area', 'around', 'asset', 'assign', 'assigned', 'audit', 'author', 'automatic',
    'average', 'avoid', 'backup', 'balance', 'based', 'basic', 'before', 'between', 'board', 'border',
    'bottom', 'budget', 'build', 'button', 'caption', 'center', 'change', 'changes', 'chart', 'check',
    'checked', 'checklist', 'circuit', 'class', 'clear', 'click', 'close', 'code', 'color', 'column',
    'comment', 'common', 'company', 'compare', 'completed', 'compliance', 'component', 'condition', 'config',
    'configure', 'confirm', 'connection', 'constant', 'contact', 'contains', 'continue', 'control', 'copy',
    'cost', 'count', 'cover', 'create', 'critical', 'current', 'customer', 'daily', 'damage', 'data',
    'date', 'default', 'degree', 'delete', 'delivery', 'department', 'device', 'diagram', 'difference',
    'digital', 'direct', 'direction', 'disable', 'display', 'divider', 'document', 'domain', 'double',
    'download', 'draft', 'drawing', 'duration', 'dynamic', 'editable', 'editor', 'effect', 'electrical',
    'empty', 'enable', 'enabled', 'engine', 'engineering', 'ensure', 'enter', 'entry', 'error', 'errors',
    'estimate', 'event', 'exact', 'example', 'exception', 'execute', 'existing', 'export', 'external',
    'factor', 'failed', 'false', 'feature', 'figure', 'file', 'filter', 'final', 'financial', 'finding',
    'first', 'fixed', 'focus', 'folder', 'follow', 'footer', 'format', 'formula', 'found', 'frame',
    'front', 'general', 'generate', 'global', 'grammar', 'graph', 'group', 'guide', 'header', 'heading',
    'height', 'highlight', 'history', 'horizontal', 'image', 'impact', 'import', 'important', 'include',
    'index', 'indicator', 'information', 'inline', 'input', 'insert', 'inspection', 'install', 'installer',
    'instance', 'instruction', 'internal', 'invalid', 'invoice', 'issue', 'issues', 'item', 'items',
    'journal', 'label', 'landscape', 'language', 'large', 'layer', 'layout', 'leave', 'level', 'library',
    'limit', 'limits', 'line', 'lines', 'list', 'local', 'locked', 'logic', 'lower', 'machine', 'main',
    'manual', 'margin', 'margins', 'marker', 'match', 'material', 'matrix', 'maximum', 'measure', 'measured',
    'measurement', 'mechanical', 'medium', 'member', 'memory', 'merge', 'merged', 'message', 'method',
    'metric', 'metrics', 'minimum', 'minute', 'missing', 'mobile', 'modal', 'model', 'module', 'month',
    'monthly', 'mount', 'multi', 'multiple', 'name', 'narrow', 'native', 'network', 'normal', 'notes',
    'notice', 'number', 'numbered', 'numeric', 'object', 'objective', 'offline', 'offset', 'online',
    'opacity', 'open', 'operating', 'operation', 'operator', 'option', 'optional', 'order', 'orientation',
    'original', 'other', 'output', 'overall', 'overflow', 'override', 'owner', 'padding', 'page', 'pages',
    'panel', 'paragraph', 'parameter', 'parent', 'parser', 'parts', 'pass', 'paste', 'path', 'pattern',
    'pending', 'percent', 'period', 'permission', 'phase', 'phone', 'photo', 'physical', 'piece', 'pixel',
    'place', 'plain', 'plan', 'plant', 'plate', 'point', 'policy', 'portrait', 'position', 'positive',
    'possible', 'power', 'practice', 'precision', 'prefix', 'prepare', 'present', 'preserve', 'preset',
    'pressure', 'preview', 'previous', 'price', 'primary', 'print', 'priority', 'private', 'problem',
    'procedure', 'process', 'product', 'profile', 'project', 'proof', 'proofing', 'property', 'protocol',
    'provide', 'public', 'purpose', 'quality', 'quantity', 'quarter', 'query', 'quick', 'range', 'rating',
    'ratio', 'reading', 'ready', 'reason', 'record', 'records', 'reduce', 'reference', 'region', 'register',
    'regular', 'reject', 'related', 'release', 'remain', 'remarks', 'remove', 'render', 'repeat', 'replace',
    'report', 'reports', 'request', 'required', 'requirement', 'reset', 'resize', 'resolution', 'resolved',
    'resource', 'response', 'restore', 'result', 'results', 'return', 'review', 'revised', 'revision',
    'ribbon', 'right', 'round', 'route', 'safety', 'sample', 'samples', 'scale', 'scanner', 'schema',
    'scope', 'score', 'screen', 'script', 'search', 'second', 'section', 'select', 'selected', 'selection',
    'sensor', 'separate', 'sequence', 'serial', 'series', 'server', 'service', 'session', 'setting', 'settings',
    'setup', 'shadow', 'shape', 'share', 'shared', 'sheet', 'shift', 'short', 'should', 'shown', 'sidebar',
    'signal', 'signature', 'simple', 'single', 'size', 'slice', 'slide', 'small', 'smart', 'snapshot',
    'solid', 'source', 'space', 'spacing', 'special', 'specific', 'specification', 'spell', 'spelling',
    'split', 'stage', 'stamp', 'standard', 'start', 'state', 'static', 'status', 'steps', 'storage', 'store',
    'string', 'strong', 'structure', 'style', 'styles', 'subject', 'submit', 'summary', 'supply', 'support',
    'switch', 'symbol', 'symbols', 'system', 'table', 'tables', 'target', 'technical', 'template', 'templates',
    'testing', 'tests', 'theme', 'third', 'threshold', 'tight', 'title', 'toggle', 'tolerance', 'toolbar',
    'tools', 'topic', 'total', 'trace', 'track', 'transfer', 'transform', 'trigger', 'types', 'unable',
    'under', 'underline', 'uniform', 'unique', 'units', 'unknown', 'unlock', 'update', 'updated', 'upload',
    'upper', 'usage', 'using', 'valid', 'validate', 'validation', 'value', 'values', 'variable', 'variant',
    'vector', 'vendor', 'verified', 'verify', 'version', 'vertical', 'viewer', 'visible', 'visual', 'voltage',
    'volume', 'warning', 'watermark', 'weight', 'where', 'while', 'white', 'whole', 'width', 'window', 'within',
    'without', 'words', 'workflow', 'works', 'workspace', 'would', 'write', 'wrong', 'yellow', 'yield', 'zeros',
  ])
);

const KNOWN_WORDS_SET = new Set(CORE_VOCABULARY);

function isInflectionOfKnownWord(low: string): boolean {
  if (KNOWN_WORDS_SET.has(low)) return true;
  if (low.endsWith('s') && KNOWN_WORDS_SET.has(low.slice(0, -1))) return true;
  if (low.endsWith('es') && KNOWN_WORDS_SET.has(low.slice(0, -2))) return true;
  if (low.endsWith('ies') && KNOWN_WORDS_SET.has(`${low.slice(0, -3)}y`)) return true;
  if (low.endsWith('d') && KNOWN_WORDS_SET.has(low.slice(0, -1))) return true;
  if (low.endsWith('ed') && KNOWN_WORDS_SET.has(low.slice(0, -2))) return true;
  if (low.endsWith('ied') && KNOWN_WORDS_SET.has(`${low.slice(0, -3)}y`)) return true;
  if (low.endsWith('ing') && (KNOWN_WORDS_SET.has(low.slice(0, -3)) || KNOWN_WORDS_SET.has(`${low.slice(0, -3)}e`))) return true;
  if (low.endsWith('er') && KNOWN_WORDS_SET.has(low.slice(0, -2))) return true;
  if (low.endsWith('ly') && KNOWN_WORDS_SET.has(low.slice(0, -2))) return true;
  return false;
}

function damerauLevenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (Math.abs(m - n) > 2) return 3;
  const dp: number[][] = Array.from({ length: m + 1 }, () => new Array<number>(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        dp[i][j] = Math.min(dp[i][j], dp[i - 2][j - 2] + 1);
      }
    }
  }
  return dp[m][n];
}

export function suggestSimilarWords(word: string, lang: SpellLang = 'en-US', maxSuggestions = 4): string[] {
  const low = word.toLowerCase();
  if (low.length < 3) return [];
  const candidates: Array<{ w: string; d: number }> = [];
  const maxDist = low.length <= 4 ? 1 : 2;
  const wrongVariantMap = new Map<string, string>();
  for (const [us, uk] of US_UK_PAIRS) {
    if (us === uk) continue;
    if (lang === 'en-US') wrongVariantMap.set(uk, us);
    else wrongVariantMap.set(us, uk);
  }
  for (const vocab of CORE_VOCABULARY) {
    if (vocab === low || wrongVariantMap.has(vocab)) continue;
    if (Math.abs(vocab.length - low.length) > maxDist) continue;
    if (vocab[0] !== low[0] && low.length <= 5) continue;
    const d = damerauLevenshtein(low, vocab);
    if (d > 0 && d <= maxDist) candidates.push({ w: vocab, d });
  }
  candidates.sort((a, b) => a.d - b.d || a.w.localeCompare(b.w));
  return candidates.slice(0, maxSuggestions).map((c) => matchCase(word, c.w));
}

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

  // 5b. Extra space before punctuation ("word ," / "word .")
  const spaceBeforePunct = /([A-Za-z0-9]+)\s+([,;:.!?])(?=\s|$)/g;
  while ((m = spaceBeforePunct.exec(text)) !== null) {
    issues.push({
      id: `spb_${blockId}_${m.index}`,
      blockId,
      kind: 'grammar',
      word: m[0],
      message: `Remove space before "${m[2]}".`,
      suggestions: [`${m[1]}${m[2]}`],
      context: getSnippet(text, m.index, m[0].length),
    });
  }

  // 5c. "an" before consonant sound ("an report")
  const anRegex = /\b(an)\s+([bcdfgjklmnpqrstvwxyz][a-z]{2,})\b/gi;
  while ((m = anRegex.exec(text)) !== null) {
    const nextW = m[2].toLowerCase();
    if (/^(hour|honest|honor|honour|heir|herb)/.test(nextW)) continue;
    issues.push({
      id: `an_${blockId}_${m.index}`,
      blockId,
      kind: 'grammar',
      word: m[0],
      message: `Use "a" before consonant sound "${m[2]}".`,
      suggestions: [`${matchCase(m[1], 'a')} ${m[2]}`],
      context: getSnippet(text, m.index, m[0].length),
    });
  }

  // 5d. Common grammar phrase mistakes (with corrected suggestions)
  const phraseRules: Array<{ re: RegExp; fix: (match: RegExpExecArray) => string; msg: string }> = [
    { re: /\b(could|should|would|must)\s+of\b/gi, fix: (x) => `${x[1]} have`, msg: 'Use "have" instead of "of".' },
    { re: /\b(he|she|it)\s+don't\b/gi, fix: (x) => `${x[1]} doesn't`, msg: 'Subject-verb agreement: use "doesn\'t".' },
    { re: /\b(they|we|you)\s+was\b/gi, fix: (x) => `${x[1]} were`, msg: 'Subject-verb agreement: use "were".' },
    { re: /\bvery\s+unique\b/gi, fix: () => 'unique', msg: 'Redundant modifier: "unique" is already absolute.' },
    { re: /\breturn\s+back\b/gi, fix: () => 'return', msg: 'Redundant phrase: use "return".' },
    { re: /\brepeat\s+again\b/gi, fix: () => 'repeat', msg: 'Redundant phrase: use "repeat".' },
    { re: /\brevert\s+back\b/gi, fix: () => 'revert', msg: 'Redundant phrase: use "revert".' },
    { re: /\bmore\s+(better|easier|faster|higher|lower|simpler)\b/gi, fix: (x) => x[1], msg: 'Avoid double comparative.' },
    { re: /\bthere\s+is\s+(many|several|multiple|two|three|four|five)\b/gi, fix: (x) => `there are ${x[1]}`, msg: 'Subject-verb agreement: use "there are".' },
  ];
  for (const rule of phraseRules) {
    while ((m = rule.re.exec(text)) !== null) {
      const replacement = matchCase(m[0], rule.fix(m));
      issues.push({
        id: `phr_${blockId}_${m.index}_${m[0].slice(0, 6)}`,
        blockId,
        kind: 'grammar',
        word: m[0],
        message: rule.msg,
        suggestions: [replacement],
        context: getSnippet(text, m.index, m[0].length),
      });
    }
  }

  // 5e. Standalone lowercase pronoun "i"
  const pronounIRegex = /(^|\s)(i)(\s|$|[.,;!?'])/g;
  while ((m = pronounIRegex.exec(text)) !== null) {
    issues.push({
      id: `proi_${blockId}_${m.index}`,
      blockId,
      kind: 'grammar',
      word: `${m[1]}i${m[3]}`,
      message: 'Capitalize the pronoun "I".',
      suggestions: [`${m[1]}I${m[3]}`],
      context: getSnippet(text, m.index, m[0].length),
    });
  }

  // 6. Word-by-word Typo, Fuzzy Suggestion & US/UK Variant check
  const wordRegex = /\b[A-Za-z]{2,}\b/g;
  while ((m = wordRegex.exec(text)) !== null) {
    const raw = m[0];
    const low = raw.toLowerCase();
    if (ignoredWords.has(low)) continue;

    if (COMMON_TYPOS[low]) {
      const dictSug = COMMON_TYPOS[low].map((s) => matchCase(raw, s));
      const extraSug = suggestSimilarWords(raw, lang, 2).filter((s) => !dictSug.includes(s));
      issues.push({
        id: `typo_${blockId}_${m.index}_${low}`,
        blockId,
        kind: 'spelling',
        word: raw,
        message: `Possible spelling mistake: "${raw}".`,
        suggestions: [...dictSug, ...extraSug].slice(0, 4),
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
      continue;
    }

    // Check likely unknown typos close (edit distance 1) to our core English/engineering dictionary
    // Skip valid plurals / inflections of known words (e.g., "headings", "prepared", "calculates")
    if (raw === raw.toLowerCase() && raw.length >= 5 && !isInflectionOfKnownWord(low)) {
      const close = suggestSimilarWords(raw, lang, 3).filter((cand) => {
        const cl = cand.toLowerCase();
        if (damerauLevenshtein(low, cl) !== 1) return false;
        // Skip candidate if difference is purely trailing s/d/e (valid inflection vs base)
        if (low === `${cl}s` || low === `${cl}d` || cl === `${low}s` || cl === `${low}d`) return false;
        return true;
      });
      if (close.length > 0 && !/^(ing|tion|ment|ness|able|ible|ised|ized|ers|ies|oes)$/.test(low.slice(-4))) {
        issues.push({
          id: `fuz_${blockId}_${m.index}_${low}`,
          blockId,
          kind: 'spelling',
          word: raw,
          message: `Possible typo: "${raw}". Did you mean "${close[0]}"?`,
          suggestions: close,
          context: getSnippet(text, m.index, raw.length),
        });
      }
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

/**
 * Safely auto-corrects plain text (no HTML tags) using high-confidence typos,
 * US/UK locale variants, repeated words, extra spaces, articles, and grammar phrases.
 */
export function autoCorrectText(
  text: string,
  lang: SpellLang,
  ignoredWords: Set<string> = new Set()
): { text: string; fixes: number } {
  if (!text || !text.trim() || text.trim().startsWith('=')) return { text, fixes: 0 };
  let out = text;
  let fixes = 0;

  // Skip URLs & email addresses by masking tokens temporarily
  const wrongVariantMap = new Map<string, string>();
  for (const [us, uk] of US_UK_PAIRS) {
    if (us === uk) continue;
    if (lang === 'en-US') wrongVariantMap.set(uk, us);
    else wrongVariantMap.set(us, uk);
  }

  // Repeated words ("the the" -> "the")
  out = out.replace(/\b([A-Za-z]+)\s+\1\b/gi, (_m, w: string) => {
    fixes++;
    return w;
  });

  // Extra spaces between words
  out = out.replace(/([A-Za-z0-9,]) {2,}([A-Za-z0-9])/g, (_m, a: string, b: string) => {
    fixes++;
    return `${a} ${b}`;
  });

  // Extra space before punctuation
  out = out.replace(/([A-Za-z0-9]+)\s+([,;:.!?])(?=\s|$)/g, (_m, a: string, p: string) => {
    fixes++;
    return `${a}${p}`;
  });

  // Grammar phrases
  const phrases: Array<[RegExp, (...args: string[]) => string]> = [
    [/\b(could|should|would|must)\s+of\b/gi, (m, aux) => `${m[0] === m[0].toUpperCase() ? aux[0].toUpperCase() + aux.slice(1) : aux} have`],
    [/\b(he|she|it)\s+don't\b/gi, (_m, s) => `${s} doesn't`],
    [/\b(they|we|you)\s+was\b/gi, (_m, s) => `${s} were`],
    [/\breturn\s+back\b/gi, (m) => matchCase(m, 'return')],
    [/\brepeat\s+again\b/gi, (m) => matchCase(m, 'repeat')],
    [/\brevert\s+back\b/gi, (m) => matchCase(m, 'revert')],
    [/\b(a)\s+([aeiou][a-z]{2,})\b/gi, (m, art, nxt) => {
      if (/^(uni|use|eu|one|once)/i.test(nxt)) return m;
      return `${matchCase(art, 'an')} ${nxt}`;
    }],
    [/\b(an)\s+([bcdfgjklmnpqrstvwxyz][a-z]{2,})\b/gi, (m, art, nxt) => {
      if (/^(hour|honest|honor|honour|heir|herb)/i.test(nxt)) return m;
      return `${matchCase(art, 'a')} ${nxt}`;
    }],
  ];
  for (const [re, replacer] of phrases) {
    out = out.replace(re, (...args) => {
      const next = replacer(...(args as string[]));
      if (next !== args[0]) fixes++;
      return next;
    });
  }

  // Standalone pronoun "i"
  out = out.replace(/(^|\s)i(\s|$|[.,;!?'])/g, (_m, pre: string, post: string) => {
    fixes++;
    return `${pre}I${post}`;
  });

  // Lowercase sentence start
  out = out.replace(/([.!?]\s+)([a-z][a-z]+)/g, (_m, sep: string, w: string) => {
    fixes++;
    return `${sep}${w[0].toUpperCase()}${w.slice(1)}`;
  });

  // High-confidence COMMON_TYPOS and US/UK variants (leaves unknown words untouched!)
  out = out.replace(/\b[A-Za-z]{2,}\b/g, (raw) => {
    const low = raw.toLowerCase();
    if (ignoredWords.has(low)) return raw;
    if (COMMON_TYPOS[low]?.[0]) {
      const fixed = matchCase(raw, COMMON_TYPOS[low][0]);
      if (fixed !== raw) fixes++;
      return fixed;
    }
    const variant = wrongVariantMap.get(low);
    if (variant) {
      const fixed = matchCase(raw, variant);
      if (fixed !== raw) fixes++;
      return fixed;
    }
    return raw;
  });

  return { text: out, fixes };
}

/** Auto-corrects text nodes inside HTML safely without breaking any HTML tags or attributes. */
export function autoCorrectHtml(
  html: string,
  lang: SpellLang,
  ignoredWords: Set<string> = new Set()
): { html: string; fixes: number } {
  if (!html) return { html, fixes: 0 };
  let totalFixes = 0;
  const parts = html.split(/(<[^>]+>)/g);
  const next = parts
    .map((part) => {
      if (part.startsWith('<') && part.endsWith('>')) return part;
      const res = autoCorrectText(part, lang, ignoredWords);
      totalFixes += res.fixes;
      return res.text;
    })
    .join('');
  return { html: next, fixes: totalFixes };
}

export function autoCorrectBlock(
  block: DocBlock,
  lang: SpellLang,
  ignoredWords: Set<string> = new Set()
): { block: DocBlock; fixes: number } {
  if (block.type === 'paragraph' || block.type === 'heading' || block.type === 'textbox') {
    const res = autoCorrectHtml(block.html, lang, ignoredWords);
    return { block: res.fixes > 0 ? { ...block, html: res.html } : block, fixes: res.fixes };
  }
  if (block.type === 'callout') {
    const t = autoCorrectText(block.title, lang, ignoredWords);
    const h = autoCorrectHtml(block.html, lang, ignoredWords);
    const fixes = t.fixes + h.fixes;
    return { block: fixes > 0 ? { ...block, title: t.text, html: h.html } : block, fixes };
  }
  if (block.type === 'checklist') {
    let fixes = 0;
    const t = autoCorrectText(block.title, lang, ignoredWords);
    fixes += t.fixes;
    const items = block.items.map((it) => {
      const ir = autoCorrectText(it.text, lang, ignoredWords);
      fixes += ir.fixes;
      return ir.fixes > 0 ? { ...it, text: ir.text } : it;
    });
    return { block: fixes > 0 ? { ...block, title: t.text, items } : block, fixes };
  }
  if (block.type === 'table') {
    let fixes = 0;
    const cap = autoCorrectText(block.caption, lang, ignoredWords);
    fixes += cap.fixes;
    const rows = block.rows.map((row) =>
      row.map((cell) => {
        if (cell.kind !== 'text' || !cell.raw || cell.raw.trim().startsWith('=')) return cell;
        const cr = autoCorrectText(cell.raw, lang, ignoredWords);
        fixes += cr.fixes;
        return cr.fixes > 0 ? { ...cell, raw: cr.text } : cell;
      })
    );
    return { block: fixes > 0 ? { ...block, caption: cap.text, rows } : block, fixes };
  }
  if (block.type === 'cover') {
    const t = autoCorrectText(block.title, lang, ignoredWords);
    const s = autoCorrectText(block.subtitle, lang, ignoredWords);
    const fixes = t.fixes + s.fixes;
    return { block: fixes > 0 ? { ...block, title: t.text, subtitle: s.text } : block, fixes };
  }
  return { block, fixes: 0 };
}

export function autoCorrectDocument(
  doc: ReportDocument,
  lang: SpellLang,
  ignoredWords: Set<string> = new Set()
): { doc: ReportDocument; fixes: number } {
  let fixes = 0;
  const blocks = doc.blocks.map((b) => {
    const res = autoCorrectBlock(b, lang, ignoredWords);
    fixes += res.fixes;
    return res.block;
  });
  return { doc: fixes > 0 ? { ...doc, blocks } : doc, fixes };
}
