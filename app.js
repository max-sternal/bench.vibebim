import { View, Rig, loadModel, CLASSES } from './viewer.js';

/* ---------- helpers ---------- */
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
let lang = 'en';
try { lang = localStorage.getItem('vbb-lang') || 'en'; } catch (_) { /* storage blocked */ }
const L = (en, de) => lang === 'de' ? de : en;
const nf = (v, d) => v.toLocaleString(lang === 'de' ? 'de-DE' : 'en-GB', { minimumFractionDigits: d, maximumFractionDigits: d });
const usd = v => v == null ? '–' : nf(v, +v.toFixed(3) < 0.1 ? 3 : 2) + ' USD';
const mins = s => s == null ? '–' : s < 90 ? nf(s, 0) + ' s' : nf(s / 60, 1) + ' min';
const day = d => new Date(d + 'T12:00:00Z').toLocaleDateString(lang === 'de' ? 'de-DE' : 'en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
const span = (a, b) => a.slice(0, 7) === b.slice(0, 7) ? L(`${+a.slice(8)} to ${day(b)}`, `${+a.slice(8)}. bis ${day(b)}`) : L(`${day(a)} to ${day(b)}`, `${day(a)} bis ${day(b)}`);
const mean = all => { const a = all.filter(x => x != null); return a.length ? a.reduce((x, y) => x + y, 0) / a.length : null; };

let TOOLS = [], TASKS = [], RUNS = [], GROUPS = [], SUITE = {}, TEXT = {}, HAS3D = new Set();
const say = s => TEXT[s] ? L(TEXT[s].en || s, TEXT[s].de) : s; // check names and run notes, worded for readers
const tool = id => TOOLS.find(t => t.id === id);
const brief = t => t.name.replace(/ \(.*\)$/, ''); // program name without the addition in brackets
const soft = t => esc(brief(t)).replace(/([a-z])([A-Z])/g, '$1<wbr>$2'); // may break before an inner capital
const MODEL_NAMES = { 'claude-sonnet-5-6': 'Claude Sonnet 5.6', 'claude-opus-5-6': 'Claude Opus 5.6', 'hy4-flash': 'Hy4 Flash', 'hy4-flash-fireworks': 'Hy4 Flash (Fireworks)', 'mistral-5-flash': 'Mistral 5 Flash' };
const HARNESS = { pi: 'Pi 1.11.0', 'claude-code': 'Claude Code 2.1' };
const EFFORT = { off: ['no thinking', 'ohne Denken'] };
// A group is one model at one reasoning effort in one harness; another model provider is another group. Groups are never mixed.
const groupOf = r => [r.model, r.effort, r.harness].join('|');
const groupName = g => { const [m, e, h] = g.split('|'); return `${MODEL_NAMES[m] || m}, ${EFFORT[e] ? L(...EFFORT[e]) : e}, ${HARNESS[h].replace(/ [\d.]+$/, '')}`; };
const MAIN = 'claude-sonnet-5-6|low|claude-code'; // the only group that has run the core set in every program
const ORDER = [MAIN, 'claude-opus-5-6|low|claude-code', 'claude-sonnet-5-6|low|pi', 'claude-sonnet-5-6|medium|pi', 'claude-sonnet-5-6|high|pi', 'claude-opus-5-6|medium|claude-code', 'claude-opus-5-6|xhigh|claude-code', 'mistral-5-flash|low|pi', 'hy4-flash|high|pi', 'hy4-flash-fireworks|high|pi', 'hy4-flash|off|pi', 'hy4-flash|low|pi'];
const BY_CODE = 'freecad-ifc-code'; // FreeCAD runs whose parts were made by IfcOpenShell code, set apart in the export
const IFC4_ONLY = ['openarch', 'arch3d', 'creabim', 'constructcraft'];
const CORE4 = ['REL-T01', 'SPC-T01', 'SPC-T02', 'WF-T01'];
const SHORT = {
  'GEO-T04': ['Boolean cut', 'Boolescher Schnitt'], 'OBJ-T05': ['Type change', 'Typ ändern'], 'OBJ-T09': ['Straight stair', 'Gerade Treppe'],
  'OBJ-T10': ['Curved wall', 'Gekrümmte Wand'], 'REL-T01': ['Wall joint', 'Wandanschluss'], 'REL-T03': ['Wall thickness', 'Wanddicke'],
  'SPC-T01': ['Storeys', 'Geschosse'], 'SPC-T02': ['Rooms', 'Räume'], 'SPC-T03': ['Rooms follow', 'Räume folgen'],
  'SPC-T06': ['Grid', 'Raster'], 'WF-T01': ['House', 'Haus'], 'WF-T02': ['Vibiennale pavilion', 'Vibiennale-Pavillon'], 'WF-T03': ['Small house', 'Kleines Haus'],
  'WF-T04': ['Museum', 'Museum'], 'WF-T05': ['Pavilion, own design', 'Pavillon, eigener Entwurf'], 'WF-T06': ['Museum, spiral', 'Museum, Spirale'],
  'WF-T07': ['Museum, sails', 'Museum, Segel'], 'WF-T08': ['Museum, flow', 'Museum, Fluss'],
  'WF-T09': ['Apartment building', 'Mehrfamilienhaus'], 'WF-T10': ['Timber daycare', 'Kita aus Holz'], 'WF-T11': ['Twisted tower', 'Gedrehter Turm'],
};
// Runs before 25 December 2026 had an older sentence on the IFC version in the brief; the free designs always had the current one.
const oldBrief = r => r.round < '2026-12-25' && !DESIGN.includes(r.task);
const runsPerCell = rs => { const n = {}; rs.forEach(r => { const k = [r.tool, r.task, r.group]; n[k] = (n[k] || 0) + 1; }); const v = Object.values(n); return [Math.min(...v), Math.max(...v)]; };
const perCell = rs => { const [a, b] = runsPerCell(rs); return a === b ? count(a, ['run per cell', 'runs per cell'], ['Lauf je Zelle', 'Läufe je Zelle']) : L(`${a} to ${b} runs per cell`, `${a} bis ${b} Läufe je Zelle`); };
const tag = (t, unsure) => `<span class="tag${unsure ? ' unsure' : ''}">${t}</span>`;
const short = t => SHORT[t] ? L(...SHORT[t]) : t; // a task without a short name shows its id
// Verifier versions of the runs on the page, read from the data.
const verifiers = () => [...new Set(RUNS.map(r => r.verifier))].sort((a, b) => a.split('.')[1] - b.split('.')[1]).join(', ');
const DOMAINS = {
  A: ['Geometry kernel', 'Geometrie-Kern'], B: ['Building elements', 'Bauteile'], C: ['Relations and parametrics', 'Beziehungen und Parametrik'],
  D: ['Editing', 'Bearbeiten'], E: ['Rooms and structure', 'Raum und Struktur'], F: ['Data and quantities', 'Daten und Mengen'], G: ['Drawings', 'Darstellung'],
  H: ['Exchange', 'Austausch'], I: ['Analysis', 'Analyse'], J: ['Automation and agents', 'Automatisierung und Agenten'], K: ['Collaboration', 'Zusammenarbeit'],
};
const ST = {
  PASS: ['Passed', 'Bestanden'], PARTIAL: ['Partly met', 'Teilweise erfüllt'], FAIL: ['Failed', 'Gescheitert'],
  BUDGET: ['Cost limit reached', 'Kostenlimit erreicht'], TIMEOUT: ['Time limit reached', 'Zeitlimit erreicht'],
};
const stat = s => ST[s] ? L(...ST[s]) : s;
const pipClass = s => s === 'BUDGET' || s === 'TIMEOUT' ? 'LIMIT' : s;
const pipText = r => `${tool(r.tool).name}, ${short(r.task)}, ${L('run', 'Lauf')} ${r.run}: ${stat(r.status)}, ${L('score', 'Punkte')} ${nf(r.score, 2)}, ${usd(r.usd)}, ${mins(r.sec)}${r.note ? '\n' + say(r.note) : ''}`;
const pip = r => `<a class="pip ${pipClass(r.status)}" href="#run-${r.id}" data-tip="${esc(pipText(r))}" aria-label="${esc(pipText(r))}"></a>`;
/** Name of a check; the two deliveries of a change task share their names, so the step is put in front. */
const checkName = c => { const n = say(c[1]), s = /-([ab])$/.exec(c[0]); return s && !/^(Step|Schritt) /.test(n) ? `${L('Step', 'Schritt')} ${s[1].toUpperCase()}: ${n}` : n; };
// A note that states a plain fact (no model, 0 points) leaves the values as they are; any other note makes the run uncertain.
const isFact = r => /^(Counts 0|No model was delivered\.$)/.test(r.note || ''), unsure = r => !!r.note && !isFact(r);
const doubt = rs => rs.some(unsure) ? tag(L('uncertain', 'unsicher'), true) : '';
const pips = rs => `<span class="pips">${rs.map(pip).join('')}</span>`;
const legend = () => `<div class="key">${[['PASS', L('passed', 'bestanden')], ['PARTIAL', L('partly met', 'teilweise erfüllt')], ['FAIL', L('failed', 'gescheitert')], ['LIMIT', L('stopped at the time or cost limit', 'am Zeit- oder Kostenlimit gestoppt')]].map(([c, t]) => `<span><i class="pip ${c}"></i>${t}</span>`).join('')}<span>${L('1 square = 1 run', '1 Quadrat = 1 Lauf')}</span></div>`;

/* ---------- state and data ---------- */
const state = { group: MAIN, measure: 'pass', sort: 'house', cols: 'core' };
const find = q => RUNS.filter(r => Object.entries(q).every(([k, v]) => r[k] === v)).sort((a, b) => a.run - b.run);
const task = id => TASKS.find(t => t.id === id);
const core = (id, m) => RUNS.filter(r => r.tool === id && r.group === m && CORE4.includes(r.task));
const passes = rs => rs.filter(r => r.status === 'PASS').length;
const perPass = rs => passes(rs) ? rs.reduce((s, r) => s + (r.usd ?? 0), 0) / passes(rs) : null;
const DESIGN = ['WF-T05', 'WF-T06', 'WF-T07', 'WF-T08', 'WF-T09', 'WF-T10', 'WF-T11']; // free designs: the checks cover only minimum requirements
const count = (n, en, de) => `${n} ${L(n === 1 ? en[0] : en[1], n === 1 ? de[0] : de[1])}`;

let views = [];
const track = v => (views.push(v), v);
const lost = () => L('This model could not be loaded.', 'Dieses Modell konnte nicht geladen werden.');
/** Puts a model on a canvas. The file is loaded only when the canvas comes near the window. */
function show(cv, id, rig, opt = {}) {
  const v = track(new View(cv, rig, opt));
  v.ready = new Promise(done => {
    const near = new IntersectionObserver(e => {
      if (!e.some(x => x.isIntersecting)) return;
      near.disconnect();
      loadModel(id).then(m => { v.setModel(m); done(m); }).catch(() => { cv.replaceWith(Object.assign(document.createElement('div'), { className: 'ph', textContent: lost() })); });
    }, { rootMargin: '400px' });
    near.observe(cv);
  });
  return v;
}
document.addEventListener('nowebgl', e => e.target.replaceWith(Object.assign(document.createElement('div'), { className: 'ph', textContent: L('No 3D view: this browser has no WebGL.', 'Keine 3D-Ansicht: Dieser Browser hat kein WebGL.') })));

const seg = (name, opts, cur, label) => `<div class="f"><span id="l-${name}">${label}</span><div class="seg" role="group" aria-labelledby="l-${name}" data-seg="${name}">${opts.map(([v, t]) => `<button type="button" data-v="${v}" aria-pressed="${v === cur}">${t}</button>`).join('')}</div></div>`;
const modelSeg = (groups = GROUPS, cur = state.group) => `<label for="group">${L('Model, effort, harness', 'Modell, Denkstufe, Harness')}<select id="group" data-pick="group">${[[L('Focus', 'Fokus'), g => FOCUS.includes(g)], [L('Other settings', 'Andere Einstellungen'), g => !FOCUS.includes(g) && !g.includes('opus')], [L('Baseline', 'Vergleichsmodell'), g => g.includes('opus')]].map(([n, f]) => [n, groups.filter(f)]).filter(([, x]) => x.length).map(([n, x]) => `<optgroup label="${n}">${x.map(g => `<option value="${g}" ${g === cur ? 'selected' : ''}>${esc(groupName(g))}</option>`).join('')}</optgroup>`).join('')}</select></label>`;
function wireSegs(root, redraw) {
  $$('[data-seg]', root).forEach(s => s.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    state[s.dataset.seg] = b.dataset.v; redraw(); $(`[data-seg="${s.dataset.seg}"] [data-v="${b.dataset.v}"]`)?.focus();
  }));
  $$('[data-pick]', root).forEach(s => s.addEventListener('change', () => { state[s.dataset.pick] = s.value; redraw(); $('#' + s.id)?.focus(); }));
}

/* ---------- abilities ---------- */
// Focus of the benchmark: affordable models, mostly at low effort. Opus is the baseline and stays out of the profile.
const FOCUS = ['claude-sonnet-5-6|low|claude-code', 'claude-sonnet-5-6|low|pi', 'mistral-5-flash|low|pi', 'hy4-flash|high|pi', 'hy4-flash-fireworks|high|pi'];
// An ability is a set of checks of one task (by check number). Gate and info checks never count.
// SPC-T06 leaves out the storeys, which are an ability of their own.
const ABILITIES = [
  ['storeys', 'SPC-T01', null, ['Create storeys and assign walls to them', 'Geschosse anlegen und Wände zuordnen']],
  ['corner', 'REL-T01', 'F1 F2', ['Join two walls without double volume', 'Zwei Wände ohne doppeltes Volumen verbinden']],
  ['grid', 'SPC-T06', 'O1 O2', ['Create a named grid', 'Achsraster mit Namen anlegen']],
  ['openings', 'WF-T01', 'F8 F9 F10 F11', ['Windows and doors in the right number and size', 'Fenster und Türen in richtiger Anzahl und Größe']],
  ['thickness', 'REL-T03', 'F1 F2 F3 O1 O2 O3 O5', ['Change a wall thickness later, openings stay', 'Wanddicke später ändern, Öffnungen bleiben']],
  ['type', 'OBJ-T05', 'O1 O2 O3 O4 O5 O6', ['Change the type of placed walls', 'Typ platzierter Wände ändern']],
  ['rooms', 'SPC-T02', 'F1 F2 O1 O2 O3', ['Create rooms with correct volume and area', 'Räume mit richtigem Volumen und richtiger Fläche anlegen']],
  ['stair', 'OBJ-T09', null, ['Create a stair with the right steps', 'Treppe mit richtigen Stufen anlegen']],
  ['follow', 'SPC-T03', 'F2 O1 O2 O3', ['Move a wall, rooms follow', 'Wand verschieben, Räume folgen']],
  ['cut', 'GEO-T04', 'F1 F2 F3', ['Cut a round hole exactly', 'Rundes Loch exakt schneiden']],
  ['width', 'REL-T03', 'O4', ['Update quantities after a change', 'Mengen nach einer Änderung aktualisieren']],
  ['bounds', 'SPC-T02', 'O4', ['Link rooms to the walls around them', 'Räume mit ihren Wänden verknüpfen']],
  ['joint', 'REL-T01', 'O2', ['Store the joint between two walls', 'Den Anschluss zweier Wände speichern']],
  ['walls', 'WF-T01', 'F2 F3', ['Exact wall volumes in a house', 'Exakte Wandvolumen im Haus']],
  ['arc', 'OBJ-T10', 'O2', ['Store a curved wall as a true arc', 'Gekrümmte Wand als echten Bogen speichern']],
  ['whole', 'WF-T01', 'all', ['A whole house without a mistake', 'Ein ganzes Haus ohne Fehler']],
];
const abilityName = a => L(...a[3]);
const RELIABLE = 0.9;
/** Mean share of the ability's checks a run meets; 'all' asks for every check of the task at once. */
function abilityOf(r, want) {
  const c = r.checks.filter(([n]) => /^[FO]/.test(n) && (!want || want === 'all' || want.split(' ').includes(n.split('-')[0]))).map(x => x[1]);
  return want === 'all' ? +(c.length > 0 && c.every(v => v >= 0.9995)) : mean(c) ?? 0;
}
/** One entry per setup (program, model, effort, harness) that ran the task. Groups are counted side by side, never averaged. */
const setups = (id, [, t, want]) => FOCUS.map(g => [g, find({ tool: id, task: t, group: g })]).filter(([, rs]) => rs.length).map(([g, rs]) => ({ g, rs, v: mean(rs.map(r => abilityOf(r, want))) }));
const reliable = x => x.filter(s => s.v >= RELIABLE).length;
function profile() {
  const progs = TOOLS.filter(t => t.id !== BY_CODE);
  const rows = ABILITIES.map(a => {
    const cells = progs.map(t => ({ t, s: setups(t.id, a) })), all = cells.flatMap(c => c.s), k = reliable(all);
    return { a, cells, k, n: all.length, share: k / all.length, best: cells.filter(c => c.s.length > 1 && reliable(c.s) === c.s.length).map(c => c.t) };
  }).sort((x, y) => y.share - x.share);
  return { progs, rows, good: rows.filter(r => r.share >= 0.75), gaps: rows.filter(r => r.share <= 0.5) };
}
function profileTable({ progs, rows }) {
  const cell = c => {
    if (!c.s.length) return `<td class="none" aria-label="${L('not run', 'kein Lauf')}">·</td>`;
    const k = reliable(c.s), n = c.s.length, kind = k === n ? 'all' : k ? 'some' : 'zero';
    const tip = c.s.map(x => `${groupName(x.g)}: ${nf(x.v * 100, 0)} %, ${count(x.rs.length, ['run', 'runs'], ['Lauf', 'Läufe'])}`).join('\n');
    return `<td class="${kind}"><a href="#run-${(c.s.find(x => x.v < RELIABLE) || c.s[0]).rs[0].id}" data-tip="${esc(c.t.name + '\n' + tip)}" aria-label="${esc(`${c.t.name}: ${k} ${L('of', 'von')} ${n}`)}">${k}/${n}</a></td>`;
  };
  return `<div class="scroll" tabindex="0" role="region" aria-label="${L('Abilities by program', 'Fähigkeiten nach Programm')}"><table class="profile"><thead><tr><th scope="col">${L('Ability', 'Fähigkeit')}</th><th scope="col" class="sum">${L('All setups', 'Alle Setups')}</th>${progs.map(t => `<th scope="col" class="p"><a href="#tool-${t.id}">${esc(brief(t))}</a></th>`).join('')}</tr></thead>
    <tbody>${rows.map(r => `<tr><th scope="row"><a href="#task-${r.a[1]}">${abilityName(r.a)}</a></th><td class="sum num">${nf(r.share * 100, 0)} %</td>${r.cells.map(cell).join('')}</tr>`).join('')}</tbody></table></div>`;
}

/* ---------- home ---------- */
let film = null; // the film keeps playing when the start page is drawn again
function home(main) {
  if (!RUNS.some(r => r.group === state.group && r.task === 'WF-T01' && r.model3d)) state.group = MAIN;
  film = film || $('.film', main);
  const house = m => TOOLS.map(t => [t, find({ tool: t.id, task: 'WF-T01', group: m })]).filter(([, r]) => r[0]?.model3d);
  const P = profile(), names = ts => ts.map(t => `<a href="#tool-${t.id}">${esc(brief(t))}</a>`).join(', ');
  const best = P.gaps.filter(r => r.best.length), pct = r => `${nf(r.share * 100, 0)} %`;
  const line = r => `<li><a href="#task-${r.a[1]}">${abilityName(r.a)}</a><span class="num">${pct(r)}</span></li>`;
  const column = (title, sub, list, cls = '') => `<div><h2>${title}</h2><p class="small muted">${sub}</p><ul class="${cls}">${list}</ul></div>`;
  const focus = RUNS.filter(r => FOCUS.includes(r.group) && ABILITIES.some(a => a[1] === r.task)), shown = house(state.group), programs = TOOLS.filter(t => t.id !== BY_CODE).length;
  const stats = [[RUNS.length, L('runs', 'Läufe'), 'results', 1], [programs, L('programs', 'Programme'), 'results'], [new Set(RUNS.map(r => r.task)).size, L('tasks', 'Aufgaben'), 'tasks'], [RUNS.reduce((n, r) => n + r.checks.length, 0), L('measured checks', 'gemessene Prüfungen'), 'method']];
  main.innerHTML = `
  <div class="wrap hero"><div>
    <h1 tabindex="-1">${L('How well do AI agents build in BIM programs?', 'Wie gut bauen <span class="nb">KI-Agenten</span> in <span class="nb">BIM-Programmen?</span>')}</h1>
    <p class="sub">${L('One written brief, many programs, one script that measures the finished IFC model.', 'Ein schriftlicher Auftrag, viele Programme, ein Skript, das das fertige IFC-Modell misst.')}</p>
    <p class="lead">${L(`Storeys and walls: reliable in ${pct(P.rows.find(x => x.a[0] === 'storeys'))} of setups.<br>A whole house without a mistake: ${pct(P.rows.find(x => x.a[0] === 'whole'))}.`, `Geschosse und Wände: in ${pct(P.rows.find(x => x.a[0] === 'storeys'))} der Setups verlässlich.<br>Ein ganzes Haus ohne Fehler: ${pct(P.rows.find(x => x.a[0] === 'whole'))}.`)}</p>
    <ul class="stats">${stats.map(([n, t, h, pre]) => `<li><a href="#${h}"><b>${nf(n, 0)}</b><span>${t}</span>${pre ? tag(L('pretest', 'Vortest'), true) : ''}</a></li>`).join('')}</ul>
    <p class="cta"><a class="btn main" href="#results">${L('Results', 'Ergebnisse')}</a><a class="btn" href="#gallery">${L('3D gallery', '3D-Galerie')}</a></p>
  </div><i id="film"></i></div>
  <section><div class="wrap found">
    ${column(L('Reliable in most setups', 'In den meisten Setups verlässlich'), L('Share of setups that do it reliably', 'Anteil der Setups, die es verlässlich schaffen'), P.good.map(line).join(''))}
    ${column(L('Reliable in individual programs', 'In einzelnen Programmen verlässlich'), L('At most half of all setups, but every setup of these programs', 'Höchstens die Hälfte aller Setups, aber jedes Setup dieser Programme'), best.map(r => `<li><span>${abilityName(r.a)}</span><strong>${names(r.best)}</strong></li>`).join(''), 'who')}
    ${column(L('Not reliable yet', 'Noch nicht verlässlich'), L('At most half of all setups', 'Höchstens die Hälfte aller Setups'), [...P.gaps].reverse().map(line).join(''))}
  </div></section>
  <section><div class="wrap">
    <h2>${L('Abilities by program', 'Fähigkeiten nach Programm')}</h2>
    <p class="sub">${L('A setup is one program with one model in one harness. 3/4: three of four setups are reliable.', 'Ein Setup ist ein Programm mit einem Modell in einem Harness. 3/4: Drei von vier Setups sind verlässlich.')}</p>
    <div class="key"><span><i class="sw all"></i>${L('all setups', 'alle Setups')}</span><span><i class="sw some"></i>${L('some', 'einige')}</span><span><i class="sw zero"></i>${L('none', 'keines')}</span><span>· ${L('no run', 'kein Lauf')}</span>${tag(perSetup(focus), true)}</div>
    ${profileTable(P)}
    <p class="small muted" style="margin-top:10px">${L('Reliable: a setup meets at least 90 % of the checks, mean of its runs. Models: Claude Sonnet 5.6 (low), Mistral 5 Flash (low), Hy4 Flash (high, two providers).', 'Verlässlich: Ein Setup erfüllt im Mittel seiner Läufe mindestens 90 % der Prüfungen. Modelle: Claude Sonnet 5.6 (low), Mistral 5 Flash (low), Hy4 Flash (high, zwei Anbieter).')} <a href="#method">${L('Method', 'Methode')}</a></p>
  </div></section>
  <div class="stage"><div class="wrap">
    <div class="head"><div>
      <h2>${L(`One brief, ${shown.length} houses`, `Ein Auftrag, ${shown.length} Häuser`)}</h2>
      <p class="sub">${L('Same brief, same model, different programs. Drag one house, all turn.', 'Gleicher Auftrag, gleiches Modell, verschiedene Programme. Ein Haus ziehen, alle drehen sich.')}</p>
    </div>${modelSeg(GROUPS.filter(g => house(g).length))}</div>
    <div class="houses" id="houses"></div>
  </div></div>`;
  if (film) { $('#film').replaceWith(film); window.vibebimFilm?.(); } else $('#film').remove();
  const rig = new Rig(0.6, 0.42, 1.06), box = $('#houses');
  box.innerHTML = `<div class="house"><canvas data-id="reference-WF-T01" tabindex="0" role="img" aria-label="${L('Reference house', 'Referenzhaus')}"></canvas><a href="#task-WF-T01"><strong>${L('Reference', 'Referenz')}</strong><span class="small muted">${L('what the brief asks for', 'was der Auftrag verlangt')}</span></a></div>` + shown.map(([t, rs]) => `<div class="house"><canvas data-id="${rs[0].id}" tabindex="0" role="img" aria-label="${esc(t.name)}: ${L('house from run', 'Haus aus Lauf')} ${rs[0].run}"></canvas>
    <a href="#run-${rs[0].id}"><strong>${esc(brief(t))}</strong><span class="row small muted num"><span class="pips">${rs.map(r => `<i class="pip ${pipClass(r.status)}"></i>`).join('')}</span><span data-note>${passes(rs)} ${L('of', 'von')} ${rs.length} ${L('passed', 'bestanden')}</span></span></a></div>`).join('');
  loadModel('reference-WF-T01').then(ref => $$('canvas', box).forEach(cv => {
    const v = show(cv, cv.dataset.id, rig);
    v.ready.then(m => {
      if (!m) return;
      v.setModel(m, ref);
      if (m.size[0] < 0.1) $('[data-note]', cv.parentNode).textContent = L(`same scale: ${nf(m.size[0] * 1000, 0)} mm long`, `gleicher Maßstab: ${nf(m.size[0] * 1000, 0)} mm lang`);
    });
  })).catch(() => {});
  wireSegs(main, () => route(true));
}
const perSetup = rs => { const [a, b] = runsPerCell(rs); return L(`${a} to ${b} runs per setup`, `${a} bis ${b} Läufe je Setup`); };

/* ---------- results ---------- */
function results(main) {
  const inGroup = RUNS.filter(r => r.group === state.group);
  const every = TASKS.map(t => t.id).filter(id => inGroup.some(r => r.task === id)).sort((a, b) => CORE4.includes(b) - CORE4.includes(a) || a.localeCompare(b));
  const some = every.filter(c => CORE4.includes(c)), choice = some.length && some.length < every.length, cols = choice && state.cols === 'core' ? some : every;
  const rows = TOOLS.filter(t => inGroup.some(r => r.tool === t.id && cols.includes(r.task))), lastCore = cols.length > some.length ? some.at(-1) : null;
  const h = t => mean(find({ tool: t.id, task: 'WF-T01', group: state.group }).map(r => r.score)) ?? -1;
  const cp = t => perPass(core(t.id, state.group)) ?? 1e9;
  if (state.sort === 'house') rows.sort((a, b) => h(b) - h(a)); else if (state.sort === 'cost') rows.sort((a, b) => cp(a) - cp(b)); else rows.sort((a, b) => a.name.localeCompare(b.name));
  const val = rs => state.measure === 'pass' ? `${passes(rs)}/${rs.length}` : state.measure === 'score' ? nf(mean(rs.map(r => r.score)), 2) : state.measure === 'usd' ? usd(mean(rs.map(r => r.usd))) : mins(mean(rs.map(r => r.sec)));
  const plan = state.group.endsWith('claude-code'), byCode = (t, c) => t.id === 'freecad' && find({ tool: BY_CODE, task: c, group: state.group }).length;
  main.innerHTML = `<section class="page"><div class="wrap">
    <h1 tabindex="-1">${L('Results by program and task', 'Ergebnisse nach Programm und Aufgabe')}</h1>
    <p class="sub">${L(`${nf(passes(RUNS), 0)} of ${nf(RUNS.length, 0)} runs passed every check. One view shows one model in one harness.`, `${nf(passes(RUNS), 0)} von ${nf(RUNS.length, 0)} Läufen bestehen jede Prüfung. Eine Ansicht zeigt ein Modell in einem Harness.`)}</p>
    <div class="bar">${modelSeg()}
      ${choice ? seg('cols', [['core', L('Core tasks', 'Kernaufgaben')], ['all', L(`All ${every.length}`, `Alle ${every.length}`)]], state.cols, L('Tasks', 'Aufgaben')) : ''}
      ${seg('measure', [['pass', L('Passed', 'Bestanden')], ['score', L('Score', 'Punkte')], ['usd', L('Cost', 'Kosten')], ['sec', L('Time', 'Zeit')]], state.measure, L('Value', 'Wert'))}
      <label for="sort">${L('Sort by', 'Sortieren nach')}<select id="sort"><option value="house">${L('House score', 'Punkte im Haus')}</option><option value="cost">${L('Cost per passed run', 'Kosten je bestandenem Lauf')}</option><option value="name">Name</option></select></label>
    </div>${legend()}
    <div class="scroll" tabindex="0" role="region" aria-label="${L('Results by program and task', 'Ergebnisse nach Programm und Aufgabe')}"><table class="matrix"><thead><tr><th scope="col">${L('Program', 'Programm')}</th>${cols.map(c => `<th scope="col" class="${c === lastCore ? 'cut' : ''}"><a href="#task-${c}">${short(c)}</a><small class="id">${c}</small></th>`).join('')}</tr></thead><tbody>
    ${rows.map(t => `<tr><th scope="row"><a href="#tool-${t.id}">${soft(t)}</a><small>${esc(t.version)}</small>${IFC4_ONLY.includes(t.id) ? tag(L('IFC4 only, max. 0.90', 'nur IFC4, max. 0,90')) : ''}</th>${cols.map(c => { const rs = find({ tool: t.id, task: c, group: state.group }), k = c === lastCore ? 'cut' : ''; return rs.length ? `<td class="${k}">${pips(rs)}<small class="num">${val(rs)}</small>${doubt(rs)}</td>` : `<td class="none ${k}">${byCode(t, c) ? `<small>${L('via IfcOpenShell code', 'per IfcOpenShell-Code')}</small>` : `<span aria-label="${L('no run', 'kein Lauf')}">·</span>`}</td>`; }).join('')}</tr>`).join('')}
    </tbody></table></div>
    <p class="tags">${tag(L('pretest', 'Vortest'), true)}${tag(perCell(inGroup.filter(r => cols.includes(r.task))), true)}${tag(HARNESS[state.group.split('|')[2]])}${tag(L('Verifier ', 'Prüfskript ') + verifiers())}${plan ? tag(L('cost at list price', 'Kosten nach Listenpreis')) : ''}${lastCore ? tag(L('left of the line: core tasks', 'links der Linie: Kernaufgaben')) : ''}</p>
  </div></section>
  ${some.length < 4 ? '' : `<section><div class="wrap">
    <h2>${L('Passed runs and cost per run', 'Bestandene Läufe und Kosten je Lauf')}</h2>
    <p class="sub">${L('Core tasks: wall joint, storeys, rooms, house. Line: 95 % confidence interval.', 'Kernaufgaben: Wandanschluss, Geschosse, Räume, Haus. Linie: 95-%-Konfidenzintervall.')}</p>
    <p class="tags">${tag(L('few runs, no ranking', 'wenige Läufe, keine Rangliste'), true)}</p>
    <div class="panel" style="margin-top:12px"><svg id="plot" role="img" aria-label="${L('Share of passed runs and mean cost by program', 'Anteil bestandener Läufe und mittlere Kosten nach Programm')}"></svg></div>
    <details style="margin-top:10px"><summary>${L('Show as table', 'Als Tabelle zeigen')}</summary><div class="scroll" id="plottable"></div></details>
  </div></section>`}`;
  $('#sort').value = state.sort;
  $('#sort').addEventListener('change', e => { state.sort = e.target.value; route(true); $('#sort').focus(); });
  wireSegs(main, () => route(true));
  if (some.length === 4) scatter();
  // The address names the view, so a link or a reload shows the same table.
  history.replaceState(null, '', `#results?view=${[state.group.replace(/\|/g, ','), state.measure, state.cols].join(';')}`);
}
const wilson = (k, n) => { const z = 1.96, p = k / n, d = 1 + z * z / n, c = p + z * z / (2 * n), w = z * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)); return [(c - w) / d, (c + w) / d]; };
let plotWatch = null;
function scatter() {
  const name = t => brief(t) + (IFC4_ONLY.includes(t.id) ? ' (IFC4)' : '');
  const pts = TOOLS.map(t => { const rs = core(t.id, state.group); return { t, n: rs.length, k: passes(rs), x: mean(rs.map(r => r.usd)), pp: perPass(rs), sec: mean(rs.map(r => r.sec)) }; }).filter(p => p.n >= 4).sort((a, b) => b.k / b.n - a.k / a.n || a.x - b.x);
  $('#plottable').innerHTML = `<table class="stack"><thead><tr>${[L('Program', 'Programm'), L('Passed', 'Bestanden'), L('Cost per run', 'Kosten je Lauf'), L('Cost per passed run', 'Kosten je bestandenem Lauf'), L('Time per run', 'Zeit je Lauf')].map(x => `<th scope="col">${x}</th>`).join('')}</tr></thead><tbody>${pts.map(p => `<tr class="num"><td>${esc(name(p.t))}</td><td>${p.k} / ${p.n}</td><td>${usd(p.x)}</td><td>${usd(p.pp)}</td><td>${mins(p.sec)}</td></tr>`).join('')}</tbody></table>`;
  labelCells();
  const svg = $('#plot');
  // One row per program: position is the share of passed runs, the figure at the end is the cost.
  const draw = () => {
    const W = svg.clientWidth; if (!W) return;
    const narrow = W < 560, left = narrow ? 8 : 196, right = narrow ? 88 : 130, rowH = narrow ? 50 : 34, H = pts.length * rowH + 34, x = v => left + v * (W - left - right);
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`); svg.style.height = H + 'px';
    svg.innerHTML = [0, .25, .5, .75, 1].map(v => `<line class="grid" x1="${x(v)}" x2="${x(v)}" y1="0" y2="${H - 26}"/><text x="${x(v)}" y="${H - 8}" text-anchor="${v === 0 && narrow ? 'start' : 'middle'}">${v * 100} %</text>`).join('') +
      `<text x="${W}" y="${H - 8}" text-anchor="end">${L('per run', 'je Lauf')}</text>` +
      pts.map((p, i) => { const y = i * rowH + (narrow ? 34 : 18), [a, b] = wilson(p.k, p.n); return `<g data-tip="${esc(`${p.t.name}: ${p.k} ${L('of', 'von')} ${p.n} ${L('runs passed', 'Läufen bestanden')}\n${L('Interval', 'Intervall')} ${nf(a * 100, 0)}–${nf(b * 100, 0)} %\n${usd(p.x)} ${L('per run', 'je Lauf')}${p.pp == null ? '' : `, ${usd(p.pp)} ${L('per passed run', 'je bestandenem Lauf')}`}`)}"><rect x="0" y="${y - 18}" width="${W}" height="${rowH}" fill="transparent"/><text class="n" x="${narrow ? left : 0}" y="${narrow ? y - 14 : y + 5}">${esc(name(p.t))}</text><line x1="${x(a)}" x2="${x(b)}" y1="${y}" y2="${y}" stroke="var(--s1)" stroke-width="2" opacity=".5"/><circle cx="${x(p.k / p.n)}" cy="${y}" r="6" fill="var(--s1)"/><text class="n num" x="${W}" y="${y + 5}" text-anchor="end">${usd(p.x)}</text></g>`; }).join('');
  };
  plotWatch?.disconnect(); plotWatch = new ResizeObserver(draw); plotWatch.observe(svg);
}

/* ---------- reports: GitHub forms of .github/ISSUE_TEMPLATE, fields filled in by id ---------- */
const REPORT = () => L('Missing or outdated? Report it', 'Etwas fehlt oder ist veraltet? Melden');
const report = (form, fields) => 'https://github.com/max-sternal/bench.vibebim/issues/new' + (form ? '?' + esc(new URLSearchParams({ template: form + '.yml', ...fields })) : '/choose');

/* ---------- program page ---------- */
function toolPage(main, id) {
  const t = tool(id); if (!t) return home(main);
  const mcp = t.mcp.replace(', shortened tool list', ''); // shown as a tag
  const all = RUNS.filter(r => r.tool === id), groups = GROUPS.filter(g => all.some(r => r.group === g)), g = groups.includes(state.group) ? state.group : groups[0];
  const rs = all.filter(r => r.group === g), meshes = TASKS.map(k => find({ tool: id, task: k.id, group: g }).find(r => r.model3d)).filter(Boolean);
  const rule = { a: L('open source, own MCP server', 'Open Source, eigener MCP-Server'), b: L('open source, MCP server from the community', 'Open Source, MCP-Server aus der Community'), c: L('closed source, own MCP server', 'Closed Source, eigener MCP-Server'), d: L('open source, adapter by VibeBIMBench', 'Open Source, Adapter von VibeBIMBench') }[t.rule] || L('IFC library, baseline without a program', 'IFC-Bibliothek, Vergleich ohne Programm');
  const able = id === BY_CODE ? [] : ABILITIES.map(a => { const s = setups(id, a); return { a, n: s.length, k: reliable(s) }; }).filter(x => x.n);
  const list = (title, f) => { const x = able.filter(f); return `<div><h3>${title}</h3><ul>${x.length ? x.map(y => `<li><a href="#task-${y.a[1]}">${abilityName(y.a)}</a><span class="num">${y.k}/${y.n}</span></li>`).join('') : '<li>–</li>'}</ul></div>`; };
  const missed = (k, x) => { const miss = {}; x.forEach(r => r.checks.forEach(([c, p]) => { if (p < 1 && c[0] !== 'I' && !(c.startsWith('G2-schema') && IFC4_ONLY.includes(id))) miss[c] = (miss[c] || 0) + 1; })); const top = Object.entries(miss).sort((a, b) => b[1] - a[1])[0]; const c = top && k.checks.find(x => x[0] === top[0]); return c ? esc(checkName(c)) : '–'; };
  main.innerHTML = `<section class="page"><div class="wrap">
    <p class="crumb"><a href="#results">${L('Results', 'Ergebnisse')}</a></p>
    <h1 tabindex="-1">${esc(t.name)}</h1>
    <p class="tags">${tag(L('pretest', 'Vortest'), true)}${IFC4_ONLY.includes(id) ? tag(L('IFC4 only, max. 0.90', 'nur IFC4, max. 0,90')) : ''}${id === BY_CODE ? tag(L('parts made by IfcOpenShell code, not by FreeCAD tools', 'Bauteile per IfcOpenShell-Code, nicht mit FreeCAD-Werkzeugen')) : ''}${SERVER_ONLY_CORE.includes(id) ? tag(L('shortened tool list', 'gekürzte Werkzeugliste')) : ''}</p>
    <dl class="meta">${[[L('Runs', 'Läufe'), nf(all.length, 0)], [L('Passed', 'Bestanden'), nf(passes(all), 0)], [L('Version', 'Version'), t.version], [L('MCP server', 'MCP-Server'), L(mcp, mcp.replace('VibeBIMBench adapter', 'VibeBIMBench-Adapter'))], [L('Access', 'Zugang'), rule]].map(([a, b]) => `<div><dt>${a}</dt><dd>${esc(b)}</dd></div>`).join('')}</dl>
    ${id === 'freecad' ? `<p class="small" style="margin-top:12px"><a href="#tool-${BY_CODE}">${L('FreeCAD runs built with IfcOpenShell code', 'FreeCAD-Läufe mit IfcOpenShell-Code')}</a></p>` : ''}
    <p class="small" style="margin-top:12px"><a href="${report('outdated', { title: 'Outdated: ' + t.name, tool: t.name, shown: t.version })}">${REPORT()}</a></p>
  </div></section>
  ${able.length ? `<section><div class="wrap"><h2>${L('Abilities', 'Fähigkeiten')}</h2><p class="sub">${L('Reliable setups of this program, models in focus only.', 'Verlässliche Setups dieses Programms, nur Modelle im Fokus.')}</p>
    <div class="found" style="margin-top:16px">${list(L('In all setups', 'In allen Setups'), x => x.k === x.n)}${list(L('In some setups', 'In einigen Setups'), x => x.k && x.k < x.n)}${list(L('In no setup', 'In keinem Setup'), x => !x.k)}</div></div></section>` : ''}
  <section><div class="wrap"><h2>${L('Runs by task', 'Läufe nach Aufgabe')}</h2>
    <div class="bar">${modelSeg(groups, g)}</div>${legend()}
    <div class="scroll"><table class="stack"><thead><tr><th scope="col">${L('Task', 'Aufgabe')}</th><th scope="col">${L('Runs', 'Läufe')}</th><th scope="col">${L('Mean score', 'Punkte im Mittel')}</th><th scope="col">${L('Cost per run', 'Kosten je Lauf')}</th><th scope="col">${L('Missed most often', 'Am häufigsten verfehlt')}</th></tr></thead><tbody>${TASKS.filter(k => rs.some(r => r.task === k.id)).map(k => { const x = rs.filter(r => r.task === k.id).sort((a, b) => a.run - b.run); return `<tr><td><a href="#task-${k.id}">${short(k.id)}</a> <span class="id muted">${k.id}</span></td><td>${pips(x)} ${doubt(x)}</td><td class="num">${nf(mean(x.map(r => r.score)), 2)}</td><td class="num">${usd(mean(x.map(r => r.usd)))}</td><td>${missed(k, x)}</td></tr>`; }).join('')}</tbody></table></div>
    ${meshes.length ? `<h2 style="margin-top:28px">${L('3D models', '3D-Modelle')}</h2><div class="cards" id="cards"></div>` : ''}
  </div></section>`;
  if (meshes.length) cards($('#cards'), meshes.map(r => ({ id: r.id, href: '#run-' + r.id, t: short(r.task), r })));
  wireSegs(main, () => route(true)); labelCells();
}
const SERVER_ONLY_CORE = ['bimcraft', 'open-bim-studio', 'cadcraft', 'constructcraft']; // the agent saw only part of the tools of these programs

function cards(box, list) {
  const rig = new Rig(0.6, 0.45, 1.05);
  box.innerHTML = list.map(c => `<div class="card">${c.id ? `<canvas data-id="${c.id}" tabindex="0" role="img" aria-label="${esc(c.t)}"></canvas>` : `<div class="ph">${esc(c.ph)}</div>`}<a href="${c.href}"><strong>${esc(c.t)}</strong>${c.r ? `<span class="small muted state"><i class="pip ${pipClass(c.r.status)}"></i>${stat(c.r.status)}, ${nf(c.r.score, 2)}</span>` : c.s ? `<span class="small muted">${esc(c.s)}</span>` : ''}${c.m ? `<span class="small muted">${esc(c.m)}</span>` : ''}${c.tag ? tag(c.tag) : ''}</a></div>`).join('');
  $$('canvas', box).forEach(cv => { const v = show(cv, cv.dataset.id, rig); if (/SPC/.test(cv.dataset.id)) v.hidden.clear(); });
}

/* ---------- tasks ---------- */
const hasRef = id => HAS3D.has('reference-' + id);
const CAPITAL = s => s.charAt(0).toUpperCase() + s.slice(1);
const title = t => CAPITAL(L(t.en.title, t.de.title).replace(/^(Reference workflow|Referenz-Workflow): /, '').replace('zweistöckiges Einfamilienhaus', 'zweigeschossiges Haus').replace('Runde Wand', 'Gekrümmte Wand'));
function tasks(main) {
  const built = new Set(TASKS.map(t => t.id)), planned = Object.values(SUITE).flat();
  main.innerHTML = `<section class="page"><div class="wrap">
    <h1 tabindex="-1">${L('Tasks', 'Aufgaben')}</h1>
    <p class="sub">${L(`${TASKS.length} tasks with a written brief, a reference and measured checks.`, `${TASKS.length} Aufgaben mit schriftlichem Auftrag, Referenz und gemessenen Prüfungen.`)}</p>
    <div class="cards" id="cards"></div>
  </div></section>
  <section><div class="wrap">
    <h2>${L(`${planned.length} single tasks in ${Object.keys(SUITE).length} domains, ${planned.filter(i => built.has(i)).length} built`, `${planned.length} Einzelaufgaben in ${Object.keys(SUITE).length} Bereichen, ${planned.filter(i => built.has(i)).length} gebaut`)}</h2>
    <p class="sub">${L('Filled: built. Empty: specified. Grid and whole buildings are not in this list.', 'Gefüllt: gebaut. Leer: beschrieben. Raster und ganze Gebäude stehen nicht in dieser Liste.')}</p>
    <div class="dom">${Object.entries(SUITE).map(([d, ids]) => `<span>${L(...DOMAINS[d])}</span><span class="b">${ids.map(i => `<i class="${built.has(i) ? 'on' : ''}" data-tip="${i}, ${built.has(i) ? L('built', 'gebaut') : L('specified', 'beschrieben')}"></i>`).join('')}</span><span class="num muted">${ids.filter(i => built.has(i)).length} ${L('of', 'von')} ${ids.length}</span>`).join('')}</div>
  </div></section>`;
  const order = ['WF-T01', 'WF-T02', 'WF-T04', 'WF-T05', 'WF-T06', 'WF-T07', 'WF-T08', 'WF-T09', 'WF-T10', 'WF-T11', 'WF-T03'];
  cards($('#cards'), [...TASKS].sort((a, b) => (order.indexOf(b.id) >= 0) - (order.indexOf(a.id) >= 0) || order.indexOf(a.id) - order.indexOf(b.id) || a.id.localeCompare(b.id)).map(t => {
    const n = RUNS.filter(r => r.task === t.id).length;
    return { id: hasRef(t.id) ? 'reference-' + t.id : null, ph: L('Grid lines only', 'Nur Rasterlinien'), href: '#task-' + t.id, t: title(t), s: `${t.id}, ${t.checks.filter(c => c[2] !== 'info').length} ${L('checks', 'Prüfungen')}, ${count(n, ['run', 'runs'], ['Lauf', 'Läufe'])}`, tag: DESIGN.includes(t.id) ? L('own design', 'eigener Entwurf') : '' };
  }));
}

function taskPage(main, id) {
  const t = task(id); if (!t) return tasks(main);
  const rs = RUNS.filter(r => r.task === id), free = DESIGN.includes(id), gs = GROUPS.filter(m => rs.some(r => r.group === m));
  const rate = c => { const x = rs.map(r => r.checks.find(k => k[0] === c)).filter(Boolean); return x.length ? `${nf(x.filter(k => k[1] === 1).length / x.length * 100, 0)} %` : '–'; };
  const text = esc(L(t.en.brief, t.de.brief)).replace(/^\|[-| :]+\|\n/gm, '').replace(/^\| (.*) \|$/gm, (_, r) => '– ' + r.replace(/ \| /g, ': ')).replace(/^#+ (.*)$/gm, '<strong>$1</strong>').replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>').replace(/`([^`]+)`/g, '<code>$1</code>');
  main.innerHTML = `<section class="page"><div class="wrap">
    <p class="crumb"><a href="#tasks">${L('Tasks', 'Aufgaben')}</a> / <span class="id">${id}</span></p>
    <h1 tabindex="-1">${esc(title(t))}</h1>
    ${free ? `<p class="tags">${tag(L('own design: the checks cover minimum requirements', 'eigener Entwurf: Die Prüfungen decken Mindestanforderungen ab'))}</p>` : ''}
    <dl class="meta">${[[L('Runs', 'Läufe'), nf(rs.length, 0)], [L('Passed', 'Bestanden'), nf(passes(rs), 0)], [L('Domain', 'Bereich'), DOMAINS[t.domain] ? L(...DOMAINS[t.domain]) : L('Whole building', 'Ganzes Gebäude')], [L('Difficulty', 'Schwierigkeit'), t.level.slice(1) + ' / 5'], [L('Time limit', 'Zeitlimit'), nf(t.limit / 60, 0) + ' min'], [L('Weight of form / objects', 'Gewicht Form / Objekte'), `${nf(t.weights.form * 100, 0)} % / ${nf(t.weights.object * 100, 0)} %`]].map(([a, b]) => `<div><dt>${a}</dt><dd>${b}</dd></div>`).join('')}</dl>
  </div></section>
  <section><div class="wrap two">
    <div><h2>${L('Reference model', 'Referenzmodell')}</h2><div class="view" style="margin-top:10px">${hasRef(id) ? `<div class="views"><canvas id="ref" tabindex="0" role="img" aria-label="${L('Reference model', 'Referenzmodell')}"></canvas></div>` : `<div class="ph">${L('Grid lines only', 'Nur Rasterlinien')}</div>`}</div><p class="small muted" style="margin-top:6px">${L('Passes every check. Not shown to agents.', 'Besteht jede Prüfung. Für Agenten nicht sichtbar.')}</p></div>
    <div><h2>${L('Brief', 'Auftrag')}</h2><div class="panel brief" style="margin-top:10px" tabindex="0">${text}</div></div>
  </div></section>
  <section><div class="wrap">
    <h2>${L('Results', 'Ergebnisse')}</h2>
    ${legend()}<div class="scroll" tabindex="0" role="region" aria-label="${L('Results', 'Ergebnisse')}"><table class="matrix"><thead><tr><th scope="col">${L('Program', 'Programm')}</th>${gs.map(m => `<th scope="col">${groupName(m)}</th>`).join('')}</tr></thead><tbody>${TOOLS.filter(x => rs.some(r => r.tool === x.id)).map(x => `<tr><th scope="row"><a href="#tool-${x.id}">${soft(x)}</a></th>${gs.map(m => { const c = find({ tool: x.id, task: id, group: m }); return c.length ? `<td>${pips(c)}${doubt(c)}</td>` : '<td class="none">·</td>'; }).join('')}</tr>`).join('')}</tbody></table></div>
    <h2 style="margin-top:28px">${L('Checks', 'Prüfungen')}</h2>
    <div class="scroll"><table class="stack"><thead><tr><th scope="col">${L('Check', 'Prüfung')}</th><th scope="col">${L('Part', 'Teil')}</th><th scope="col">${L('Weight', 'Gewicht')}</th><th scope="col">${L('Met by', 'Erfüllt von')}</th></tr></thead><tbody>${t.checks.filter(c => c[2] !== 'info').map(c => `<tr><td>${esc(checkName(c))}</td><td>${group(c[2])}</td><td class="num">${c[2] === 'gate' ? L('must pass', 'Pflicht') : c[3]}</td><td class="num">${rate(c[0])} ${L('of runs', 'der Läufe')}</td></tr>`).join('')}</tbody></table></div>
  </div></section>`;
  if (hasRef(id)) { const v = show($('#ref'), 'reference-' + id, new Rig()); if (/SPC|WF-T03/.test(id)) v.hidden.clear(); }
  labelCells();
}
const group = g => ({ missed: L('Not fully met', 'Nicht ganz erfüllt'), gate: L('File', 'Datei'), form: L('Form', 'Form'), object: L('Objects', 'Objekte') }[g] || g);

/* ---------- run page ---------- */
// Which element classes a check is about, read from its name.
function target(text) {
  const s = text.toLowerCase();
  if (/stair flight|riser|tread|ifcstair|flight/.test(s)) return p => p.cls === 'STAIR';
  if (/doors\/windows/.test(s)) return p => p.cls === 'DOOR' || p.cls === 'WINDOW';
  if (/window/.test(s)) return p => p.cls === 'WINDOW';
  if (/door/.test(s)) return p => p.cls === 'DOOR';
  if (/interior wall/.test(s)) return p => p.cls === 'WALL' && /interior|innen|partition|drywall/i.test(p.name || '');
  if (/exterior wall/.test(s) && !/interior/.test(s)) return p => p.cls === 'WALL' && !/interior|innen|partition|drywall/i.test(p.name || '');
  if (/roof|ridge/.test(s)) return p => p.cls === 'ROOF';
  if (/slab|stairwell/.test(s)) return p => p.cls === 'SLAB';
  if (/room/.test(s)) return p => p.cls === 'SPACE';
  if (/wall|joint/.test(s)) return p => p.cls === 'WALL';
  return null;
}
function measured(v) {
  const n = x => typeof x === 'number' ? nf(x, Number.isInteger(x) ? 0 : x > 20 ? 2 : 3) : String(x);
  if (v == null) return '';
  if (typeof v === 'number') return n(v);
  if (typeof v === 'string') return L(v, v.replace(/specifications/g, 'Spezifikationen').replace(/entities/g, 'Objekte'));
  if (Array.isArray(v) && new Set(v).size > 4 && v.every(x => typeof x === 'number')) return `${v.length} ${L('values', 'Werte')} (${n(Math.min(...v))} … ${n(Math.max(...v))})`;
  if (Array.isArray(v)) return v.every(x => typeof x !== 'object') ? [...new Set(v.map(n))].join(', ') : v.every(x => Array.isArray(x)) ? v.map(x => x.map(n).join(' ')).join(', ') : v.every(x => x?.name) ? v.map(x => `${x.name} ${n(x.elevation ?? '')}`).join(', ') : '';
  if (v.min && v.max) return v.max.map((x, i) => nf(x - v.min[i], 2)).join(' × ') + ' m';
  if (v.missing?.length) return L('missing: ', 'fehlt: ') + v.missing.map(String).join(', ');
  return '';
}
const KIND = [[/code|script|_execute$|call_tool|run_flow/, 'code'], [/screenshot|render|capture|plot/, 'view'], [/edit|export|save|new_|apply|create|ifc_new/, 'write'], [/./, 'read']];
const kind = n => KIND.find(k => k[0].test(n))[1];
const KINDS = { code: ['Writes code', 'Schreibt Code'], write: ['Changes or saves', 'Ändert oder sichert'], view: ['Looks at an image', 'Sieht sich ein Bild an'], read: ['Reads or asks', 'Liest oder fragt'] };

let plotWatch2 = null;
async function runPage(main, id) {
  const r = RUNS.find(x => x.id === id); if (!r) { main.innerHTML = `<section class="page"><div class="wrap"><h1 tabindex="-1">${L('No such run', 'Diesen Lauf gibt es nicht')}</h1><p class="sub"><a href="#results">${L('All results', 'Alle Ergebnisse')}</a></p></div></section>`; return; }
  main.innerHTML = `<section><div class="wrap"><p>${L('Loading run …', 'Lauf wird geladen …')}</p></div></section>`;
  const token = visit, detail = r.detail ? await get(`data/runs/${r.id}.json`).catch(() => ({})) : {};
  if (token !== visit) return;
  const t = task(r.task), tl = tool(r.tool), fact = isFact(r), sib = find({ tool: r.tool, task: r.task, group: r.group }), others = TOOLS.filter(x => find({ tool: x.id, task: r.task, group: r.group }).length);
  const ref = hasRef(r.task) ? 'reference-' + r.task : null, obs = detail.measured || {}, steps = detail.steps?.length ? detail.steps : null;
  const row = ([cid, pt]) => { const c = t.checks.find(k => k[0] === cid) || [cid, cid, '', 1], o = obs[cid], a = o && measured(o[0]), b = o && measured(o[1]);
    return `<li><button type="button" data-c="${cid}" aria-pressed="false"><i class="pip ${pt >= 1 ? 'PASS' : pt > 0 ? 'PARTIAL' : 'FAIL'}"></i><span>${esc(checkName(c))}${a && (pt < 1 || b) ? `<small>${o[0]?.missing?.length ? '' : L('measured', 'gemessen') + ' '}${esc(a)}${b && b !== a ? `, ${L('expected', 'gefordert')} ${esc(b)}` : ''}</small>` : ''}</span><span class="num muted">${c[2] === 'gate' ? (pt >= 1 ? L('yes', 'ja') : L('no', 'nein')) : nf(pt, 2)}</span></button></li>`; };
  const part = c => t.checks.find(k => k[0] === c[0])?.[2], listed = (r.checks || []).filter(c => ['gate', 'form', 'object'].includes(part(c)));
  const groups = [['missed', listed.filter(c => c[1] < 1)], ...['gate', 'form', 'object'].map(g => [g, listed.filter(c => part(c) === g && c[1] >= 1)])].filter(g => g[1].length); // missed checks first
  main.innerHTML = `<section style="padding-bottom:14px"><div class="wrap">
    <p class="crumb"><a href="#results">${L('Results', 'Ergebnisse')}</a> / <a href="#tool-${r.tool}">${esc(tl.name)}</a> / <a href="#task-${r.task}">${r.task}</a></p>
    <div class="runhead"><h1 tabindex="-1">${esc(brief(tl))}: ${short(r.task)}</h1><span class="badge"><i class="pip ${pipClass(r.status)}"></i>${stat(r.status)}, ${nf(r.score, 2)}</span></div>
    <div class="bar">
      <label for="other">${L('Program', 'Programm')}<select id="other">${others.map(x => `<option value="${find({ tool: x.id, task: r.task, group: r.group })[0].id}" ${x.id === r.tool ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select></label>
      <label for="what">${L('Task', 'Aufgabe')}<select id="what">${TASKS.filter(k => find({ tool: r.tool, task: k.id, group: r.group }).length).map(k => `<option value="${find({ tool: r.tool, task: k.id, group: r.group })[0].id}" ${k.id === r.task ? 'selected' : ''}>${short(k.id)}</option>`).join('')}</select></label>
      <div class="f"><span>${L('Run', 'Lauf')}</span><div class="seg">${sib.map(x => `<button type="button" data-go="${x.id}" aria-pressed="${x === r}">${x.run}</button>`).join('')}</div></div>
    </div>
    ${r.note ? `<p class="remark">${tag(fact ? L('note', 'Hinweis') : L('uncertain', 'unsicher'), !fact)}<span>${esc(say(r.note))}</span></p>` : ''}
    <div class="runmain"><div>
      <div class="view"><div class="views" id="views"></div></div>
      <div class="tools" id="vt"></div>
      <p class="small muted" id="pick" aria-live="polite"></p>
      ${detail.ifc?.offered === false ? `<p class="small muted">${L(`IFC file: ${nf(detail.ifc.bytes / 1e6, 0)} MB, no download`, `IFC-Datei: ${nf(detail.ifc.bytes / 1e6, 0)} MB, kein Download`)}</p>` : detail.ifc ? `<p class="small"><a href="data/ifc/${r.id}.ifc" download>${L('Download the IFC file', 'IFC-Datei herunterladen')}</a> (${nf(detail.ifc.bytes / 1024, 0)} KB)</p>` : ''}
      <p class="small"><a href="${report('result', { title: `Result: ${brief(tl)}, ${short(r.task)}, run ${r.run}`, run: r.id })}">${L('Mistake in this run? Report it', 'Fehler in diesem Lauf? Melden')}</a></p>
    </div>
    <div class="panel"><h2>${L('Checks', 'Prüfungen')}</h2><p class="small muted">${L('Select a check: its elements light up in the model.', 'Prüfung auswählen: Ihre Bauteile leuchten im Modell auf.')}</p>
      <ul class="checks">${groups.map(([g, cs]) => `<li><h3>${group(g)} <span class="muted small num">${g === 'missed' ? cs.length : g === 'gate' ? '' : nf(g === 'form' ? r.form ?? 0 : r.object ?? 0, 2)}</span></h3></li>${cs.map(row).join('')}`).join('')}</ul></div>
    </div>
    <dl class="meta">${[[L('Model', 'Modell'), groupName(r.group).split(', ').slice(0, 2).join(', ')], ['Harness', HARNESS[r.harness]], [L('Program version', 'Programmversion'), tl.version], [L('Date', 'Datum'), day(r.date)], [r.harness === 'pi' ? L('Cost', 'Kosten') : L('Cost at list price', 'Kosten nach Listenpreis'), usd(r.usd)], [L('Time', 'Zeit'), mins(r.sec)], [L('Turns / tool calls', 'Runden / Aufrufe'), `${r.turns} / ${r.calls}`], [L('Tokens in / out', 'Tokens ein / aus'), `${nf(r.tok_in, 0)} / ${nf(r.tok_out, 0)}`], [L('Tools', 'Werkzeuge'), r.mode === 'code' ? L('including free code', 'einschließlich freiem Code') : L('fixed tools only', 'nur feste Werkzeuge')], [L('Brief', 'Auftrag'), oldBrief(r) ? L('older wording', 'ältere Fassung') : L('current wording', 'aktuelle Fassung')], [L('Verifier', 'Prüfskript'), r.verifier]].map(([a, b]) => `<div><dt>${a}</dt><dd class="num">${esc(b)}</dd></div>`).join('')}</dl>
  </div></section>
  <section><div class="wrap"><h2>${L('Steps of the agent', 'Schritte des Agenten')}</h2>
    ${steps ? `<p class="sub">${steps[0][0] == null ? L('Tool calls over time. One dot is one turn.', 'Aufrufe über die Zeit. Ein Punkt ist eine Runde.') : L('Cost over time. One dot is one turn.', 'Kosten über die Zeit. Ein Punkt ist eine Runde.')}</p>
    <div class="panel" style="margin-top:12px"><svg id="trace" role="img" aria-label="${steps[0][0] == null ? L('Tool calls so far over time', 'Bisherige Aufrufe über die Zeit') : L('Cost so far over time', 'Bisherige Kosten über die Zeit')}"></svg><div class="bar" style="margin:12px 0 0;align-items:center"><button class="btn" type="button" id="prev">${L('Previous', 'Zurück')}</button><button class="btn" type="button" id="next">${L('Next', 'Weiter')}</button><p id="turn" aria-live="polite" style="flex:1 1 260px"></p></div></div>` : `<p class="panel" style="margin-top:10px">${L('No step list recorded.', 'Keine Schrittliste aufgezeichnet.')}</p>`}
  </div></section>`;
  const go = e => { linked = true; location.hash = 'run-' + (e.target.dataset.go || e.target.value); };
  $('#other').addEventListener('change', go); $('#what').addEventListener('change', go);
  $$('[data-go]').forEach(b => b.addEventListener('click', go));
  viewer(r, ref, t);
  if (steps) trace(steps);
  scrollTo(0, goal);
  if (moved) $('h1', main).focus({ preventScroll: true });
}

function viewer(r, ref, t) {
  const rig = new Rig(0.62, 0.45, 1), box = $('#views'), bar = $('#vt');
  if (!r.model3d) { box.innerHTML = `<div class="ph" style="height:300px">${r.status === 'BUDGET' || r.status === 'TIMEOUT' ? L('Stopped at the limit.', 'Am Limit gestoppt.') + ' ' : ''}${r.task === 'SPC-T06' ? L('Grid lines and levels only, no solid geometry.', 'Nur Rasterlinien und Ebenen, keine Körper.') : L('No model with solid geometry delivered.', 'Kein Modell mit Körpern abgegeben.')}</div>`; return; }
  let mode = 'result', hot = null, hidden = new Set(/SPC/.test(r.task) ? [] : ['SPACE']), vs = [];
  const loaded = Promise.all([loadModel(r.id), ref ? loadModel(ref).catch(() => null) : null]);
  const info = p => { $('#pick').textContent = p ? `${p.name || L('no name', 'ohne Namen')} (Ifc${p.ifc.charAt(0) + p.ifc.slice(1).toLowerCase()}), GlobalId ${p.guid || '–'}` : ''; };
  const build = () => {
    vs.forEach(v => { v.dispose(); views = views.filter(x => x !== v); });
    const list = mode === 'both' ? ['result', 'ref'] : [mode];
    loaded.then(([m, q]) => {
      if (!box.isConnected) return;
      const size = x => x.size.map(v => nf(v, x.size[0] < 0.1 ? 3 : 2)); // y is up in the viewer
      box.innerHTML = list.map(k => { const x = k === 'ref' ? q : m, [a, h, b] = size(x); return `<figure><canvas tabindex="0" role="img" aria-label="${k === 'ref' ? L('Reference', 'Referenz') : L('Result', 'Ergebnis')}"></canvas><figcaption>${k === 'ref' ? L('Reference', 'Referenz') : L('Result', 'Ergebnis')}<small class="num">${a} × ${b} × ${h} m</small></figcaption></figure>`; }).join('');
      vs = $$('canvas', box).map((cv, i) => { const v = track(new View(cv, rig, { onPick: info })); v.hidden = hidden; v.hot = hot; v.setModel(list[i] === 'ref' ? q : m, list[i] === 'ref' ? m : q); return v; });
    }).catch(() => { box.innerHTML = `<div class="ph" style="height:300px">${lost()}</div>`; });
  };
  loaded.then(([m, q]) => {
    const present = CLASSES.filter(k => [...m.parts, ...(q?.parts || [])].some(p => p.cls === k.id)), tiny = q && m.size[0] * 20 < q.size[0];
    bar.innerHTML = `${q ? `<div class="seg">${[['result', L('Result', 'Ergebnis')], ['ref', L('Reference', 'Referenz')], ['both', L('Side by side', 'Nebeneinander')]].map(([k, n]) => `<button type="button" data-mode="${k}" aria-pressed="${k === mode}">${n}</button>`).join('')}</div>` : ''}<div class="seg"><button type="button" data-z="0.8" aria-label="${L('Zoom out', 'Verkleinern')}">−</button><button type="button" data-z="1.25" aria-label="${L('Zoom in', 'Vergrößern')}">+</button></div>${tiny ? `<button type="button" class="btn" id="tiny">${L('Zoom to the model', 'Zum Modell zoomen')}</button>` : ''}${present.map(k => `<button type="button" class="chip" data-cls="${k.id}" aria-pressed="${!hidden.has(k.id)}"><i style="background:#${k.c.toString(16).padStart(6, '0')}"></i>${L(k.en, k.de)}</button>`).join('')}`;
    if (tiny) { $('#pick').textContent = L(`This model is ${nf(q.size[0] / m.size[0], 0)} times smaller than the reference.`, `Dieses Modell ist ${nf(q.size[0] / m.size[0], 0)}-mal kleiner als die Referenz.`); $('#tiny').addEventListener('click', () => { rig.zoom = q.size[0] / m.size[0]; rig.draw(); }); }
    bar.addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.z) rig.scale(+b.dataset.z);
      if (b.dataset.mode) { mode = b.dataset.mode; $$('[data-mode]', bar).forEach(x => x.setAttribute('aria-pressed', x === b)); build(); }
      if (b.dataset.cls) { hidden.has(b.dataset.cls) ? hidden.delete(b.dataset.cls) : hidden.add(b.dataset.cls); b.setAttribute('aria-pressed', !hidden.has(b.dataset.cls)); vs.forEach(v => v.style()); }
    });
  }).catch(() => {});
  $$('.checks button').forEach(b => b.addEventListener('click', () => {
    const on = b.getAttribute('aria-pressed') !== 'true';
    $$('.checks button').forEach(x => x.setAttribute('aria-pressed', x === b && on));
    const text = t.checks.find(k => k[0] === b.dataset.c)?.[1] || '';
    hot = on ? target(text) : null;
    vs.forEach(v => { v.hot = hot; v.picked = null; v.style(); });
    const lit = hot && vs.some(v => v.model?.parts.some(hot));
    $('#pick').textContent = !on || lit ? '' : hot ? L('No matching element in this model.', 'Kein passendes Bauteil in diesem Modell.') : L('This check covers the whole file.', 'Diese Prüfung betrifft die ganze Datei.');
    if (!lit) { hot = null; vs.forEach(v => { v.hot = null; v.style(); }); }
    if (on && innerWidth <= 860) box.scrollIntoView({ block: 'nearest' });
  }));
  build();
}

function trace(steps) {
  const svg = $('#trace'); let cur = 0, sum = 0;
  const priced = steps[0][0] != null, level = steps.map(([c, , calls]) => priced ? c : (sum += calls.reduce((n, k) => n + k[1], 0)));
  const label = i => { const [c, s, calls] = steps[i]; const bad = calls.reduce((n, k) => n + k[2], 0);
    return `<strong>${L('Turn', 'Runde')} ${i + 1} ${L('of', 'von')} ${steps.length}</strong>, ${mins(s)}, ${priced ? usd(c) : `${level[i]} ${L('calls so far', 'Aufrufe bisher')}`}<br>${calls.length ? calls.map(([n, k]) => `${L(...KINDS[kind(n)])}: <code>${esc(n)}</code>${k > 1 ? ` × ${k}` : ''}`).join(', ') : L('No call, final answer', 'Kein Aufruf, Schlussantwort')}${bad ? `. ${bad} ${L(bad > 1 ? 'calls returned an error' : 'call returned an error', bad > 1 ? 'Aufrufe meldeten einen Fehler' : 'Aufruf meldete einen Fehler')}` : ''}`; };
  const draw = () => {
    const W = svg.clientWidth, H = 230; if (!W) return;
    const l = 46, b = 28, end = steps.at(-1), last = level.at(-1), step = priced ? [0.01, 0.02, 0.05, 0.1, 0.25, 0.5, 1, 2].find(x => last / x <= 5) || 5 : [1, 2, 5, 10, 20, 50, 100, 200, 500].find(x => last / x <= 6) || 1000, top = Math.ceil(last / step) * step || step, minute = [1, 2, 5, 10].find(m => end[1] / 60 / m <= W / 60) || 20, x = s => l + s / (end[1] || 1) * (W - l - 12), y = c => H - b - c / top * (H - b - 12);
    const rad = steps.length > 60 ? 3 : 5; let d = `M${x(0)} ${y(0)}`; steps.forEach(([, s], i) => { d += `H${x(s)}V${y(level[i])}`; });
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`); svg.style.height = H + 'px';
    const ticks = []; for (let v = 0; v <= top + 1e-9; v += step) ticks.push(v);
    svg.innerHTML = ticks.map(v => `<line class="grid" x1="${l}" x2="${W}" y1="${y(v)}" y2="${y(v)}"/><text x="${l - 8}" y="${y(v) + 4}" text-anchor="end">${nf(v, priced ? 2 : 0)}</text>`).join('') +
      Array.from({ length: Math.floor(end[1] / 60 / minute) + 1 }, (_, k) => k * minute).map(m => `<text x="${x(m * 60)}" y="${H - 6}" text-anchor="middle">${m}${m ? ' min' : ''}</text>`).join('') +
      `<path d="${d}" fill="none" stroke="var(--s1)" stroke-width="2"/>` +
      steps.map(([, s, calls], i) => { const c = level[i], bad = calls.some(k => k[2]); return `<g data-i="${i}" data-tip="${esc(`${L('Turn', 'Runde')} ${i + 1}: ${calls.map(k => k[0]).join(', ') || L('final answer', 'Schlussantwort')}${bad ? ' (' + L('error', 'Fehler') + ')' : ''}`)}" style="cursor:pointer"><circle cx="${x(s)}" cy="${y(c)}" r="11" fill="transparent"/>${bad ? `<rect x="${x(s) - rad}" y="${y(c) - rad}" width="${2 * rad}" height="${2 * rad}" transform="rotate(45 ${x(s)} ${y(c)})" fill="var(--s2)" stroke="var(--surface)" stroke-width="${rad / 3}"/>` : `<circle cx="${x(s)}" cy="${y(c)}" r="${rad}" fill="var(--s1)" stroke="var(--surface)" stroke-width="${rad / 3}"/>`}${i === cur ? `<circle cx="${x(s)}" cy="${y(c)}" r="10" fill="none" stroke="var(--ink)" stroke-width="2"/>` : ''}</g>`; }).join('') +
      `<text x="${l + 6}" y="14">${priced ? 'USD' : L('calls', 'Aufrufe')}</text><g transform="translate(${l + 62} 10)"><rect x="-4" y="-4" width="8" height="8" transform="rotate(45)" fill="var(--s2)"/><text x="11" y="4">${L('turn with an error', 'Runde mit Fehler')}</text></g>`;
  };
  const set = i => { cur = Math.max(0, Math.min(steps.length - 1, i)); $('#turn').innerHTML = label(cur); $('#prev').disabled = cur === 0; $('#next').disabled = cur === steps.length - 1; draw(); };
  svg.addEventListener('click', e => { const g = e.target.closest('[data-i]'); if (g) set(+g.dataset.i); });
  $('#prev').addEventListener('click', () => set(cur - 1)); $('#next').addEventListener('click', () => set(cur + 1));
  plotWatch2?.disconnect(); plotWatch2 = new ResizeObserver(draw); plotWatch2.observe(svg);
  set(0);
}

/* ---------- gallery ---------- */
const gal = { task: 'WF-T01', group: MAIN };
function gallery(main) {
  const has = TASKS.filter(t => RUNS.some(r => r.model3d && r.task === t.id));
  main.innerHTML = `<section class="page"><div class="wrap">
    <h1 tabindex="-1">${L('3D gallery', '3D-Galerie')}</h1>
    <p class="sub">${L(`${nf(RUNS.filter(r => r.model3d).length, 0)} runs with a 3D model. Drag one, all turn.`, `${nf(RUNS.filter(r => r.model3d).length, 0)} Läufe mit 3D-Modell. Eines ziehen, alle drehen sich.`)}</p>
    <div class="bar"><label for="gt">${L('Task', 'Aufgabe')}<select id="gt">${has.map(t => `<option value="${t.id}" ${t.id === gal.task ? 'selected' : ''}>${short(t.id)}</option>`).join('')}</select></label>
    <label for="gm">${L('Model, effort, harness', 'Modell, Denkstufe, Harness')}<select id="gm"><option value="all">${L('All', 'Alle')}</option>${GROUPS.map(k => [k, groupName(k)]).map(([k, n]) => `<option value="${k}" ${k === gal.group ? 'selected' : ''}>${n}</option>`).join('')}</select></label></div>
    <div class="cards" id="cards"></div>
  </div></section>`;
  $('#gm').value = gal.group;
  const list = RUNS.filter(r => r.model3d && r.task === gal.task && (gal.group === 'all' || r.group === gal.group)).sort((a, b) => b.score - a.score);
  if (list.length) cards($('#cards'), [{ id: 'reference-' + gal.task, href: '#task-' + gal.task, t: L('Reference', 'Referenz'), s: L('passes every check', 'besteht jede Prüfung') }, ...list.map(r => ({ id: r.id, href: '#run-' + r.id, t: `${brief(tool(r.tool))}, ${L('run', 'Lauf')} ${r.run}`, r, m: gal.group === 'all' ? groupName(r.group) : '' }))]);
  else $('#cards').innerHTML = `<p>${L('No runs for this choice.', 'Keine Läufe zu dieser Auswahl.')}</p>`;
  $('#gt').addEventListener('change', e => { gal.task = e.target.value; route(true); $('#gt').focus(); });
  $('#gm').addEventListener('change', e => { gal.group = e.target.value; route(true); $('#gm').focus(); });
}

/* ---------- method ---------- */
function method(main) {
  const rows = (list, cls = 'facts2') => `<tbody>${list.map(r => `<tr>${r.map((c, i) => `<td${i === 0 && cls === 'log' ? ' class="date"' : ''}>${c}</td>`).join('')}</tr>`).join('')}</tbody>`;
  const table = (head, list, cls = 'facts2') => `<div class="scroll"><table class="stack ${cls === 'log' ? 'facts2' : cls}"><thead><tr>${head.map(h => `<th scope="col">${h}</th>`).join('')}</tr></thead>${rows(list, cls)}</table></div>`;
  const role = g => g.includes('opus') ? L('baseline', 'Vergleichsmodell') : FOCUS.includes(g) ? L('focus', 'Fokus') : L('other setting', 'andere Einstellung');
  const part = g => groupName(g).split(', ');
  const planned = tag(L('planned', 'geplant'), true);
  main.innerHTML = `<section class="page"><div class="wrap">
    <h1 tabindex="-1">${L('Method', 'Methode')}</h1>
    <p class="sub">${L('One brief, one IFC model, measured by a script.', 'Ein Auftrag, ein IFC-Modell, gemessen von einem Skript.')}</p>
    <ol class="flow">${[
      [L('Brief', 'Auftrag'), L('Text with sizes, names and data. Checks and reference stay hidden.', 'Text mit Maßen, Namen und Daten. Prüfungen und Referenz bleiben verborgen.')],
      ['Harness', L('Pi or Claude Code. Runs the model, counts tokens, cost and time.', 'Pi oder Claude Code. Führt das Modell aus, zählt Tokens, Kosten und Zeit.')],
      [L('MCP server', 'MCP-Server'), L('The only access to the program. File and shell tools are off.', 'Der einzige Zugang zum Programm. Datei- und Shell-Werkzeuge sind aus.')],
      [L('BIM program', 'BIM-Programm'), L('One fixed version, one fresh project per run.', 'Eine feste Version, ein frisches Projekt je Lauf.')],
      ['model.ifc', L('Only the exported file counts, not the answer of the agent.', 'Nur die exportierte Datei zählt, nicht die Antwort des Agenten.')],
      [L('Verifier', 'Prüfskript'), L('Rebuilds the geometry, measures volumes, sizes, relations and data. No AI judge.', 'Baut die Geometrie nach, misst Volumen, Maße, Beziehungen und Daten. Keine Bewertung durch KI.')],
    ].map(([a, b]) => `<li><strong>${a}</strong><span>${b}</span></li>`).join('')}</ol>
  </div></section>
  <section><div class="wrap two">
    <div><h2>${L('Score', 'Punkte')}</h2>
      <p class="formula">${L('IFC version × (form + objects)', 'IFC-Version × (Form + Objekte)')}</p>
      <p class="sub" style="margin-top:6px">${L('IFC 4.3 counts 1.0, IFC4 0.9, IFC2X3 0.8. Each task page lists the weights of form and objects.', 'IFC 4.3 zählt 1,0, IFC4 0,9, IFC2X3 0,8. Die Gewichte von Form und Objekten stehen auf jeder Aufgabenseite.')}</p>
      <div class="scroll"><table class="states"><tbody>${[
        ['PASS', L('full score, IFC 4.3, valid geometry', 'volle Punktzahl, IFC 4.3, gültige Geometrie')],
        ['PARTIAL', L('some checks met', 'einige Prüfungen erfüllt')],
        ['FAIL', L('no readable model, or 0 points', 'kein lesbares Modell oder 0 Punkte')],
        ['LIMIT', L('stopped at the time or cost limit', 'am Zeit- oder Kostenlimit gestoppt')],
      ].map(([s, d]) => `<tr><td><i class="pip ${s}"></i></td><td><strong>${s === 'LIMIT' ? L('Limit reached', 'Limit erreicht') : stat(s)}</strong></td><td>${d}</td></tr>`).join('')}</tbody></table></div></div>
    <div class="panel calc"><h2>${L('Calculator: house', 'Rechner: Haus')}</h2>
      <label for="c-ifc">${L('File', 'Datei')}<select id="c-ifc"><option value="1">IFC 4.3</option><option value="0.9">IFC4</option><option value="0.8">IFC2X3</option><option value="0">${L('no readable model', 'kein lesbares Modell')}</option></select></label>
      <label class="tick" for="c-gate"><input type="checkbox" id="c-gate" checked> ${L('All geometry is valid', 'Die ganze Geometrie ist gültig')}</label>
      <label for="c-form">${L('Form (40 %): shapes and sizes', 'Form (40 %): Körper und Maße')}<input type="range" id="c-form" min="0" max="1" step="0.01" value="0.9"></label>
      <label for="c-obj">${L('Objects (60 %): classes, relations, data', 'Objekte (60 %): Klassen, Beziehungen, Daten')}<input type="range" id="c-obj" min="0" max="1" step="0.01" value="0.8"></label>
      <p><output id="c-out" for="c-gate c-form c-obj"></output> <span id="c-why" class="muted"></span></p></div>
  </div></section>
  <section><div class="wrap two">
    <div><h2>${L('Terms', 'Begriffe')}</h2>${table([L('Term', 'Begriff'), L('Meaning', 'Bedeutung')], [
      ['Setup', L('one program with one model from one provider, one effort and one harness', 'ein Programm mit einem Modell eines Anbieters, einer Denkstufe und einem Harness')],
      [L('Reliable', 'Verlässlich'), L('a setup meets at least 90 % of the checks, mean of its 1 to 4 runs', 'ein Setup erfüllt im Mittel seiner 1 bis 4 Läufe mindestens 90 % der Prüfungen')],
      ['Harness', L('the agent software that runs the model: Claude Code or Pi', 'die Agenten-Software, die das Modell ausführt: Claude Code oder Pi')],
      [L('Effort', 'Denkstufe'), L('how much the model thinks before it acts: none, low, medium, high, xhigh', 'wie viel das Modell vor dem Handeln nachdenkt: ohne, low, medium, high, xhigh')],
      [L('MCP server', 'MCP-Server'), L('the interface through which the agent operates the program', 'die Schnittstelle, über die der Agent das Programm bedient')],
      [L('Core tasks', 'Kernaufgaben'), L('wall joint, storeys, rooms, house', 'Wandanschluss, Geschosse, Räume, Haus')],
      [L('FreeCAD, via IfcOpenShell code', 'FreeCAD, per IfcOpenShell-Code'), L('runs in FreeCAD whose parts came from IfcOpenShell code', 'Läufe in FreeCAD, deren Bauteile aus IfcOpenShell-Code stammen')],
    ])}</div>
    <div><h2>${L('Tags', 'Kennzeichen')}</h2>${table([L('Tag', 'Kennzeichen'), L('Meaning', 'Bedeutung')], [
      [tag(L('pretest', 'Vortest'), true), L('few runs per cell, tasks and verifier can still change', 'wenige Läufe je Zelle, Aufgaben und Prüfskript können sich noch ändern')],
      [tag(L('uncertain', 'unsicher'), true), L('something disturbed the run, the reason is on the run page', 'etwas hat den Lauf gestört, der Grund steht auf der Laufseite')],
      [tag(L('IFC4 only, max. 0.90', 'nur IFC4, max. 0,90')), L('the program does not write IFC 4.3 and cannot pass', 'das Programm schreibt kein IFC 4.3 und kann nicht bestehen')],
      [tag(L('cost at list price', 'Kosten nach Listenpreis')), L('the run used a subscription, tokens × list price', 'der Lauf nutzte ein Abo, Tokens × Listenpreis')],
      [tag(L('own design', 'eigener Entwurf')), L('the checks cover minimum requirements, not architectural quality', 'die Prüfungen decken Mindestanforderungen ab, keine architektonische Qualität')],
    ])}</div>
  </div></section>
  <section><div class="wrap">
    <h2>${L('Models and harnesses', 'Modelle und Harnesses')}</h2>
    ${table([L('Model', 'Modell'), L('Effort', 'Denkstufe'), 'Harness', L('Runs', 'Läufe'), L('Role', 'Rolle')], [
      ...GROUPS.map(g => [part(g)[0], part(g)[1], HARNESS[g.split('|')[2]], nf(RUNS.filter(r => r.group === g).length, 0), role(g)]),
      ...['Inkling 2 Small', 'Inkling 2 Mini', 'DeepSeek V4.1 Flash'].map(m => [m, '–', '–', '0', planned]),
    ], 'models')}
  </div></section>
  <section><div class="wrap">
    <h2>${L('Choice of programs', 'Auswahl der Programme')}</h2>
    <ol class="rules"><li>${L('It creates building models.', 'Es erzeugt Gebäudemodelle.')}</li><li>${L('It has an MCP server, or it is open source and a server can be added.', 'Es hat einen MCP-Server, oder es ist Open Source und ein Server lässt sich ergänzen.')}</li><li>${L('Programs with IFC 4.3 and MCP come first.', 'Programme mit IFC 4.3 und MCP kommen zuerst.')}</li></ol>
    <p class="small muted" style="margin-top:8px">${L('All known programs:', 'Alle bekannten Programme:')} <a href="https://atlas.vibebim.org/">VibeBIMAtlas</a></p>
  </div></section>
  <section><div class="wrap">
    <h2>${L('Limits', 'Grenzen')}</h2>
    ${table([L('Limit', 'Grenze'), L('Effect', 'Wirkung')], [
      [CAPITAL(perCell(RUNS)), L('a difference of one run can be chance', 'ein Unterschied von einem Lauf kann Zufall sein')],
      [L('Program and MCP server are measured together', 'Programm und MCP-Server werden zusammen gemessen'), L('the score is for the pair, not for the program alone', 'die Punkte gelten für das Paar, nicht für das Programm allein')],
      [L('Two harnesses', 'Zwei Harnesses'), L('setups in different harnesses differ in more than the model', 'Setups in verschiedenen Harnesses unterscheiden sich nicht nur im Modell')],
      [L('Two providers for Hy4 Flash: Tencent and Fireworks', 'Zwei Anbieter für Hy4 Flash: Tencent und Fireworks'), L('counted as two setups', 'als zwei Setups gezählt')],
      [L('Brief: one sentence on the IFC version changed during the pretest', 'Auftrag: Ein Satz zur IFC-Version hat sich im Vortest geändert'), L('each run page names its wording', 'jede Laufseite nennt ihre Fassung')],
      [L('OpenConstructionDesign: 11 of 13 files with the round hole contain no element', 'OpenConstructionDesign: 11 von 13 Dateien zum runden Loch enthalten kein Bauteil'), L('low score in the Boolean cut', 'wenige Punkte im booleschen Schnitt')],
      [L('FreeCAD: window sizes in millimetres or missing in some runs', 'FreeCAD: Fenstermaße in einigen Läufen in Millimetern oder nicht vorhanden'), L('window size check not met', 'Prüfung der Fenstergröße nicht erfüllt')],
      [L('FreeCAD: the server can read files on the test computer', 'FreeCAD: Der Server kann Dateien auf dem Testrechner lesen'), L('two runs read the verifier or other results, tagged uncertain', 'zwei Läufe lasen das Prüfskript oder andere Ergebnisse, als unsicher gekennzeichnet')],
      [L('CreaBIM: the server cannot change a saved model', 'CreaBIM: Der Server kann kein gespeichertes Modell ändern'), L('fewer points in three tasks', 'weniger Punkte in drei Aufgaben')],
      [L('BIMCraft, Open BIM Studio, CadCraft, ConstructCraft: shortened tool list', 'BIMCraft, Open BIM Studio, CadCraft, ConstructCraft: gekürzte Werkzeugliste'), L('only the core tasks were run', 'nur die Kernaufgaben wurden gemessen')],
      [L('Open-source programs only', 'Nur Open-Source-Programme'), L('no results for Revit, Archicad or other closed programs', 'keine Ergebnisse zu Revit, Archicad oder anderen Closed-Source-Programmen')],
    ])}
  </div></section>
  <section><div class="wrap">
    <h2>${L('Changes', 'Änderungen')}</h2>
    ${table([L('Date', 'Datum'), L('Change', 'Änderung')], [
      ['2027-01-01', L('Verifier 0.14 repairs three checks: stair volume, stairwell, type change. All runs scored again, 182 changed (159 up, 23 down). Passed runs: 942 before, 970 now.', 'Prüfskript 0.14 repariert drei Prüfungen: Treppenvolumen, Treppenloch, Typänderung. Alle Läufe neu bewertet, 182 geändert (159 besser, 23 schlechter). Bestandene Läufe: vorher 942, jetzt 970.')],
      ['2026-12-28', L('BIMCraft, Open BIM Studio, CadCraft and ConstructCraft added.', 'BIMCraft, Open BIM Studio, CadCraft und ConstructCraft ergänzt.')],
      ['2026-12-27', L('CreaBIM added. The first house run of each model is left out: the adapter had no tool for floor plans.', 'CreaBIM ergänzt. Der erste Lauf zum Haus je Modell ist ausgeschlossen: Der Adapter hatte kein Werkzeug für Grundrisse.')],
      ['2026-12-25', L('All runs scored again with verifier 0.12.', 'Alle Läufe mit Prüfskript 0.12 neu bewertet.')],
      ['2026-12-24', L('FreeCAD runs built with IfcOpenShell code moved to their own row.', 'FreeCAD-Läufe mit IfcOpenShell-Code in eine eigene Zeile verschoben.')],
      ['2026-12-23', L('56 FreeCAD runs repeated: a recovery dialog had slowed down the first ones.', '56 FreeCAD-Läufe wiederholt: Ein Wiederherstellungsdialog hatte die ersten gebremst.')],
      ['2026-12-22', L('IFC4 loses 10 %, IFC2X3 20 %. Before, both scored 0. Invalid geometry: the score counts, but no pass.', 'IFC4 verliert 10 %, IFC2X3 20 %. Vorher zählten beide 0. Ungültige Geometrie: Die Punkte zählen, aber der Lauf besteht nicht.')],
    ].map(([d, t]) => [day(d), t]), 'log')}
  </div></section>`;
  const calc = () => { const g = $('#c-gate').checked, w = +$('#c-ifc').value, f = +$('#c-form').value, o = +$('#c-obj').value, s = w * (0.4 * f + 0.6 * o); $('#c-out').textContent = nf(s, 2); $('#c-why').textContent = `= ${nf(w, 1)} × (${nf(0.4, 1)} × ${nf(f, 2)} + ${nf(0.6, 1)} × ${nf(o, 2)}), ${(!w ? stat('FAIL') : g && w === 1 && s >= 0.9995 ? stat('PASS') : stat('PARTIAL')).toLowerCase()}`; };
  ['c-ifc', 'c-gate', 'c-form', 'c-obj'].forEach(i => $('#' + i).addEventListener('input', calc)); calc();
  labelCells();
}

/* ---------- related work ---------- */
// name, link, field, what it tests, interface, size, source
const REL = [
  ['BIMArena', 'https://tumcms.github.io/BIMArena.github.io/', 'cad', ['Modelling in Revit and Archicad', 'Modellieren in Revit und Archicad'], ['screen, mouse, keyboard', 'Bildschirm, Maus, Tastatur'], ['409 tasks', '409 Aufgaben'], 'deng'],
  ['S2Bench', 'https://tumcms.github.io/S2Bench.github.io/', 'cad', ['Scan to BIM in Rhino 8', 'Scan-to-BIM in Rhino 8'], ['Python code', 'Python-Code'], ['128 scenes', '128 Szenen'], 'du'],
  ['BIBIMBAP', 'https://nbharathik.github.io/bibimbap/', 'cad', ['Creating, reading and changing IFC objects', 'IFC-Objekte erzeugen, lesen und ändern'], ['IfcOpenShell code', 'IfcOpenShell-Code'], ['100 tasks', '100 Aufgaben'], 'kujat'],
  ['EngiWorld', 'https://engiworld.github.io', 'cad', ['26 engineering programs, including Archicad, Bonsai and Revit', '26 Ingenieurprogramme, darunter Archicad, Bonsai und Revit'], ['screen or command line', 'Bildschirm oder Kommandozeile'], ['1,301 tasks', '1.301 Aufgaben'], 'gao'],
  ['BenchCAD 2.1', 'https://benchcad.com', 'cad', ['Mechanical parts and assemblies from drawings and views', 'Maschinenteile und Baugruppen aus Zeichnungen und Ansichten'], ['CadQuery code', 'CadQuery-Code'], ['100 core cases', '100 Kernfälle'], 'benchcad'],
  ['CADWorld', 'https://cad-world.github.io/', 'cad', ['Mechanical CAD in FreeCAD', 'Mechanische Konstruktion in FreeCAD'], ['screen, mouse, keyboard', 'Bildschirm, Maus, Tastatur'], ['200 tasks', '200 Aufgaben'], 'dong'],
  ['CUA-bench Work', 'https://www.vals.ai/benchmarks/cua_work', 'gen', ['Work orders in 8 desktop programs, including FreeCAD and Blender', 'Arbeitsaufträge in 8 Programmen, darunter FreeCAD und Blender'], ['screen, mouse, keyboard', 'Bildschirm, Maus, Tastatur'], ['40 tasks', '40 Aufgaben'], 'vals'],
  ['HarnessTax', 'https://harnesstax.github.io/', 'gen', ['Effect of the harness on success and cost', 'Einfluss des Harness auf Erfolg und Kosten'], ['coding agents', 'Coding-Agenten'], ['193 tasks', '193 Aufgaben'], 'pan'],
  ['Flutter Bench', 'https://flutter.dev/flutterbench', 'gen', ['Building and repairing Flutter apps', 'Flutter-Apps bauen und reparieren'], ['coding agents', 'Coding-Agenten'], ['14 tasks', '14 Aufgaben'], 'hasnany'],
  ['GiraffeBench 1.0', 'https://giraffebench.net/', 'gen', ['One walking giraffe in Three.js', 'Eine laufende Giraffe in Three.js'], ['coding agents', 'Coding-Agenten'], ['1 prompt', '1 Prompt'], 'ct'],
];
// Sources in APA style: key → [short form, authors, year, title, where, link]
const REFS = {
  benchcad: ['BenchCAD-org, 2026', 'BenchCAD-org.', '2026', 'BenchCAD 2.1: Benchmarking programmatic CAD on real engineering work', '[Benchmark].', 'https://benchcad.com'],
  ct: ['c’t 3003, 2026', 'c’t 3003.', '2026', 'GiraffeBench 1.0', '[Benchmark]. Heise Medien.', 'https://giraffebench.net/'],
  deng: ['Deng et al., 2027', 'Deng, Z., Fuchs, S., Du, C., & Borrmann, A.', '2027', 'BIMArena: Benchmarking domain-specialized computer-use in professional building modeling', 'International Conference on Learning Representations (ICLR).', 'https://tumcms.github.io/BIMArena.github.io/'],
  dong: ['Dong et al., 2026', 'Dong, Z., Liu, Y., Ma, Z., Zhan, Q., Kong, D., Li, G., & Li, K.', '2026', 'CADWorld: Computer-use benchmark for long-horizon computer-aided design', '(arXiv:2609.16251). arXiv.', 'https://arxiv.org/abs/2609.16251'],
  du: ['Du et al., 2026', 'Du, C., Nousias, S., Ahmed, S. S., Dietmair, K., Alrabab’h, M., & Borrmann, A.', '2026', 'From point clouds to engineering models: Benchmarking agentic 3D reconstruction in the built environment', '(arXiv:2611.28197). arXiv.', 'https://arxiv.org/abs/2611.28197'],
  gao: ['Gao et al., 2026', 'Gao, H., Qu, H., Lei, Y., Sun, H., Li, H., Wei, Y., Xue, N., Yu, X., Tao, Z., Zang, Y., Wang, Y., Tang, J., Li, Y., Zhou, J., Luo, J., Zeng, B., Shen, C., Jiang, H., Chen, C., … Wang, Z.', '2026', 'EngiWorld: What can frontier agents deliver in professional engineering environments?', '(arXiv:2609.37686). arXiv.', 'https://arxiv.org/abs/2609.37686'],
  hasnany: ['Hasnany et al., 2026', 'Hasnany, M., Davisson, K., & Windmill, E.', ['2026, December 10', '10. Dezember 2026'], 'Introducing Flutter Bench', 'Flutter Blog.', 'https://flutter.dev/blog/introducing-flutter-bench'],
  kujat: ['Kujat et al., 2026', 'Kujat, C., Nithyanantham, B. K., Telgmann, S., Sesterhenn, T., Plönnigs, J., Lüdtke, S., & Bartelt, C.', '2026', 'BIBIMBAP: A benchmark for instructional BIM-based automated programming', 'Proceedings of the 2026 European Conference on Computing in Construction (EC3).', 'https://doi.org/10.35490/EC3.2026.271'],
  pan: ['Pan et al., 2026', 'Pan, M. Z., Yang, S., Arabzadeh, N., Chiang, W.-L., Stoica, I., & Zaharia, M.', '2026', 'HarnessTax: How much does the harness matter for coding agents?', '(arXiv:2612.05657). arXiv.', 'https://arxiv.org/abs/2612.05657'],
  vals: ['Vals AI, 2026', 'Vals AI.', '2026', 'CUA-bench Work: Can an AI agent do a professional’s job in a real desktop application?', '[Benchmark].', 'https://www.vals.ai/benchmarks/cua_work'],
};
function related(main) {
  const row = r => `<tr><td><strong><a href="${r[1]}">${r[0]}</a></strong></td>${[3, 4, 5].map(i => `<td>${L(...r[i])}</td>`).join('')}<td><a class="cite" href="${REFS[r[6]][5]}">(${REFS[r[6]][0]})</a></td></tr>`;
  const head = `<thead><tr><th scope="col">Benchmark</th><th scope="col">${L('Subject', 'Gegenstand')}</th><th scope="col">${L('Agent works through', 'Agent arbeitet über')}</th><th scope="col">${L('Size', 'Umfang')}</th><th scope="col">${L('Source', 'Quelle')}</th></tr></thead>`;
  const own = `<tr><td><strong>VibeBIMBench</strong></td><td>${L(`Building models in ${TOOLS.length - 1} BIM programs`, `Gebäudemodelle in ${TOOLS.length - 1} BIM-Programmen`)}</td><td>${L('MCP server', 'MCP-Server')}</td><td>${L(`${TASKS.length} tasks`, `${TASKS.length} Aufgaben`)}</td><td>${L('this site', 'diese Seite')}</td></tr>`;
  main.innerHTML = `<section class="page"><div class="wrap">
    <h1 tabindex="-1">${L('Related benchmarks', 'Verwandte Benchmarks')}</h1>
    <p class="sub">${L(`${REL.length} benchmarks with agents in BIM, CAD and software. As of 28 December 2026.`, `${REL.length} Benchmarks mit Agenten in BIM, CAD und Software. Stand 28. Dezember 2026.`)}</p>
    <h2 style="margin-top:24px">BIM, CAD</h2>
    <div class="scroll"><table class="stack">${head}<tbody>${own}${REL.filter(r => r[2] === 'cad').map(row).join('')}</tbody></table></div>
    <h2 style="margin-top:28px">${L('General', 'Allgemein')}</h2>
    <div class="scroll"><table class="stack">${head}<tbody>${REL.filter(r => r[2] === 'gen').map(row).join('')}</tbody></table></div>
    <p class="small" style="margin-top:12px"><a href="https://atlas.vibebim.org/">${L('All benchmarks in the VibeBIMAtlas', 'Alle Benchmarks im VibeBIMAtlas')}</a></p>
    <h2 style="margin-top:32px">${L('Sources', 'Quellen')}</h2>
    <ul class="refs">${REL.map(r => REFS[r[6]]).sort((a, b) => a[1].localeCompare(b[1], 'en')).map(([, who, year, name, where, url]) => `<li>${who} (${Array.isArray(year) ? L(...year) : year}). <a href="${url}"><i>${name}</i></a>${/[?!]$/.test(name) || /^[([]/.test(where) ? '' : '.'} ${where} <span class="url">${url}</span></li>`).join('')}</ul>
  </div></section>`;
  labelCells();
}

/* ---------- shell ---------- */
const labelCells = () => $$('.stack').forEach(t => { const h = $$('thead th', t).map(x => x.textContent); $$('tbody tr', t).forEach(r => [...r.children].forEach((c, i) => { c.dataset.l = h[i] || ''; })); });
const NAV = () => [['results', L('Results', 'Ergebnisse')], ['tasks', L('Tasks', 'Aufgaben')], ['gallery', L('Gallery', 'Galerie')], ['method', L('Method', 'Methode')], ['related', L('Related', 'Verwandtes')]];
const PAGES = { home, results, tasks, gallery, method, related };
const ROOT = document.documentElement;
let visit = 0, goal = 0, moved = false, here = '', linked = false;
const places = {}; // scroll position of each page, for the way back
history.scrollRestoration = 'manual';
function route(keep = false) {
  const first = !visit++;
  const [h, query] = (location.hash.slice(1) || 'home').split('?'), [, k, id] = h.match(/^(run|task|tool)-(.+)$/) || [];
  const top = { run: 'results', tool: 'results', task: 'tasks' }[k] || (PAGES[h] ? h : 'home'), y = scrollY;
  const view = keep ? null : query?.match(/^view=([^;]+);(\w+);(\w+)$/);
  if (view && GROUPS.includes(view[1].replace(/,/g, '|'))) { state.group = view[1].replace(/,/g, '|'); if (['pass', 'score', 'usd', 'sec'].includes(view[2])) state.measure = view[2]; state.cols = view[3] === 'all' ? 'all' : 'core'; }
  // A link opens a page at its top, the back button where the reader left it.
  goal = keep ? y : linked || first ? 0 : places[h] || 0; moved = !keep && !first; here = h; linked = false;
  views.forEach(v => v.dispose()); views = [];
  $('#tip').hidden = true;
  if (ROOT.lang !== lang) ROOT.lang = lang;
  $('#nav').innerHTML = NAV().map(([a, n]) => `<a href="#${a}" ${a === top ? 'aria-current="page"' : ''}>${n}</a>`).join('');
  const at = $('#nav [aria-current]'), nav = $('#nav'); if (at && at.offsetLeft - nav.offsetLeft + at.offsetWidth > nav.clientWidth) nav.scrollLeft = nav.scrollWidth;
  const dates = RUNS.map(r => r.date).sort();
  $('#foot').innerHTML = `<span>${L('Pretest', 'Vortest')}, ${span(dates[0], dates.at(-1))}. ${L('Not a ranking.', 'Keine Rangliste.')}</span><a href="${report()}">${REPORT()}</a><a href="data/runs.csv" download>${L('All runs as CSV', 'Alle Läufe als CSV')}</a><span>${L('Code MIT, data and texts CC BY 4.0', 'Code MIT, Daten und Texte CC BY 4.0')}</span><a href="imprint/">${L('Imprint and privacy', 'Impressum und Datenschutz')}</a>`;
  $$('[data-lang]').forEach(b => b.setAttribute('aria-pressed', b.dataset.lang === lang));
  $('.skip').textContent = L('Skip to content', 'Zum Inhalt springen');
  const main = $('#main');
  ({ run: runPage, task: taskPage, tool: toolPage }[k] || PAGES[top])(main, id);
  const name = k === 'tool' ? tool(id)?.name : k === 'task' ? task(id) && title(task(id)) : k === 'run' ? RUNS.filter(r => r.id === id).map(r => `${brief(tool(r.tool))}, ${short(r.task)}, ${L('run', 'Lauf')} ${r.run}`)[0] : top === 'home' ? '' : top === 'related' ? L('Related benchmarks', 'Verwandte Benchmarks') : NAV().find(n => n[0] === top)[1];
  document.title = name ? `${name} · VibeBIMBench` : L('VibeBIMBench: AI agents in BIM programs, measured', 'VibeBIMBench: KI-Agenten in BIM-Programmen, gemessen');
  ROOT.classList.remove('wait');
  scrollTo(0, goal);
  if (moved) $('h1', main)?.focus({ preventScroll: true });
}
addEventListener('scroll', () => { if (here) places[here] = scrollY; }, { passive: true });
document.addEventListener('click', e => { const a = e.target.closest?.('a[href^="#"]'); if (a) linked = a.hash !== location.hash; });
$$('[data-lang]').forEach(b => b.addEventListener('click', () => { lang = b.dataset.lang; try { localStorage.setItem('vbb-lang', lang); } catch (_) { /* storage blocked */ } route(true); }));
const tip = $('#tip');
const hint = (el, x, y) => {
  const t = el.closest?.('[data-tip]'); if (!t) { tip.hidden = true; return; }
  tip.textContent = t.dataset.tip; tip.hidden = false;
  tip.style.left = Math.max(6, Math.min(x + 14, innerWidth - tip.offsetWidth - 6)) + 'px';
  tip.style.top = (y + 18 + tip.offsetHeight > innerHeight ? y - tip.offsetHeight - 10 : y + 18) + 'px';
};
document.addEventListener('pointermove', e => hint(e.target, e.clientX, e.clientY));
document.addEventListener('focusin', e => { if (!e.target.matches(':focus-visible')) return; const b = e.target.getBoundingClientRect(); hint(e.target, b.left, b.bottom - 8); });
addEventListener('hashchange', () => route());
// A link to another page than the start page: put the film aside before it starts to load.
if (!/^(#home)?$/.test(location.hash)) { film = $('.film'); film?.remove(); }

const get = f => fetch(f).then(r => { if (!r.ok) throw new Error(f); return r.json(); });
Promise.all(['data/runs.json', 'data/tasks.json', 'data/models.json', 'data/tools.json', 'suite.json', 'text.json'].map(get)).then(([runs, tasks_, models, tools, suite, text]) => {
  RUNS = runs; TASKS = tasks_; TOOLS = tools; TOOLS.filter(t => t.name_de).forEach(t => { const en = t.name; Object.defineProperty(t, 'name', { get: () => L(en, t.name_de) }); }); SUITE = suite; TEXT = text; HAS3D = new Set(models);
  RUNS.forEach(r => { r.group = groupOf(r); r.model3d = HAS3D.has(r.id); });
  const n = g => RUNS.filter(r => r.group === g).length;
  const at = g => ORDER.includes(g) ? ORDER.indexOf(g) : ORDER.length;
  GROUPS = [...new Set(RUNS.map(r => r.group))].sort((a, b) => at(a) - at(b) || n(b) - n(a));
  route();
}).catch(e => { console.error(e); ROOT.classList.remove('wait'); $('#main').innerHTML = `<section><div class="wrap"><p>${L('The run data could not be loaded. Reload the page.', 'Die Daten konnten nicht geladen werden. Lade die Seite neu.')}</p></div></section>`; });
