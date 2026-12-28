import { View, Rig, loadModel, CLASSES, classOf } from './viewer.js';

/* ---------- helpers ---------- */
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
let lang = 'en';
try { lang = localStorage.getItem('vbb-lang') || 'en'; } catch (_) { /* storage blocked */ }
const L = (en, de) => lang === 'de' ? de : en;
const nf = (v, d) => v.toLocaleString(lang === 'de' ? 'de-DE' : 'en-GB', { minimumFractionDigits: d, maximumFractionDigits: d });
const usd = v => v == null ? '–' : nf(v, v < 0.1 ? 3 : 2) + ' USD';
const mins = s => s == null ? '–' : s < 90 ? nf(s, 0) + ' s' : nf(s / 60, 1) + ' min';
const mean = all => { const a = all.filter(x => x != null); return a.length ? a.reduce((x, y) => x + y, 0) / a.length : null; };

let TOOLS = [], TASKS = [], RUNS = [], GROUPS = [], SUITE = {}, HAS3D = new Set();
const tool = id => TOOLS.find(t => t.id === id);
const MODEL_NAMES = { 'claude-sonnet-5-6': 'Claude Sonnet 5.6', 'claude-opus-5-6': 'Claude Opus 5.6', 'hy4-flash': 'Hy4 Flash', 'hy4-flash-fireworks': 'Hy4 Flash via Fireworks', 'mistral-5-flash': 'Mistral 5 Flash' };
const HARNESS = { pi: 'Pi 1.11.0', 'claude-code': 'Claude Code 2.1' };
const EFFORT = { off: ['no thinking', 'ohne Denken'] };
// A group is one model at one reasoning effort in one harness; another model provider is another group. Groups are never mixed.
const groupOf = r => [r.model, r.effort, r.harness].join('|');
const groupName = g => { const [m, e, h] = g.split('|'); return `${MODEL_NAMES[m] || m}, ${EFFORT[e] ? L(...EFFORT[e]) : e} (${HARNESS[h].replace(/ [\d.]+$/, '')})`; };
const MAIN = 'claude-sonnet-5-6|low|claude-code'; // the only group that has run the core set in every program
const ORDER = [MAIN, 'claude-opus-5-6|low|claude-code', 'claude-sonnet-5-6|low|pi', 'claude-sonnet-5-6|medium|pi', 'claude-sonnet-5-6|high|pi', 'claude-opus-5-6|medium|claude-code', 'claude-opus-5-6|xhigh|claude-code', 'mistral-5-flash|low|pi', 'hy4-flash|high|pi', 'hy4-flash-fireworks|high|pi', 'hy4-flash|off|pi', 'hy4-flash|low|pi'];
const BY_CODE = 'freecad-ifc-code'; // FreeCAD runs whose parts were made by IfcOpenShell code, set apart in the export
const IFC4_ONLY = ['openarch', 'arch3d', 'creabim', 'constructcraft'];
const CORE4 = ['REL-T01', 'SPC-T01', 'SPC-T02', 'WF-T01'];
const SHORT = {
  'GEO-T04': ['Boolean cut', 'Boolescher Schnitt'], 'OBJ-T05': ['Type change', 'Typ ändern'], 'OBJ-T09': ['Straight stair', 'Gerade Treppe'],
  'OBJ-T10': ['Curved wall', 'Runde Wand'], 'REL-T01': ['Wall joint', 'Wandanschluss'], 'REL-T03': ['Wall thickness', 'Wanddicke'],
  'SPC-T01': ['Storeys', 'Geschosse'], 'SPC-T02': ['Rooms', 'Räume'], 'SPC-T03': ['Rooms follow', 'Räume folgen'],
  'SPC-T06': ['Grid', 'Raster'], 'WF-T01': ['House', 'Haus'], 'WF-T02': ['Vibiennale pavilion', 'Vibiennale-Pavillon'], 'WF-T03': ['Small house', 'Kleines Haus'],
  'WF-T04': ['Museum', 'Museum'], 'WF-T05': ['Pavilion, own design', 'Pavillon, eigener Entwurf'], 'WF-T06': ['Museum, spiral', 'Museum, Spirale'],
  'WF-T07': ['Museum, sails', 'Museum, Segel'], 'WF-T08': ['Museum, flow', 'Museum, Fluss'],
  'WF-T09': ['Apartment building', 'Wohnhaus mit Läden'], 'WF-T10': ['Timber daycare', 'Kita aus Holz'], 'WF-T11': ['Twisted tower', 'Gedrehter Turm'],
};
// Runs before 25 December 2026 had an older sentence on the IFC version in the brief; the free designs always had the current one.
const oldBrief = r => r.round < '2026-12-25' && !DESIGN.includes(r.task);
const mostRuns = () => { const n = {}; RUNS.forEach(r => { const k = [r.tool, r.task, r.group]; n[k] = (n[k] || 0) + 1; }); return Math.max(...Object.values(n)); };
const short = t => SHORT[t] ? L(...SHORT[t]) : t; // a task without a short name shows its id
// Verifier versions of the runs on the page, counted from the data.
const verifiers = () => { const n = {}; RUNS.forEach(r => { n[r.verifier] = (n[r.verifier] || 0) + 1; }); return Object.keys(n).sort((a, b) => a.split('.')[1] - b.split('.')[1]).map(v => `${v} (${n[v]})`).join(', '); };
const DOMAINS = {
  A: ['Geometry kernel', 'Geometrie-Kern'], B: ['Building elements', 'Bauteilobjekte'], C: ['Relations and parametrics', 'Beziehungen und Parametrik'],
  D: ['Editing', 'Bearbeiten'], E: ['Rooms and structure', 'Raum und Struktur'], F: ['Data and quantities', 'Daten und Mengen'], G: ['Drawings', 'Darstellung'],
  H: ['Exchange', 'Austausch'], I: ['Analysis', 'Analyse'], J: ['Automation and agents', 'Automatisierung und Agenten'], K: ['Collaboration', 'Zusammenarbeit'],
};
const ST = {
  PASS: ['Passed', 'Bestanden'], PARTIAL: ['Partly met', 'Teilweise erfüllt'], FAIL: ['Failed', 'Nicht bestanden'],
  BUDGET: ['Cost limit reached', 'Kostenlimit erreicht'], TIMEOUT: ['Time limit reached', 'Zeitlimit erreicht'],
};
const stat = s => ST[s] ? L(...ST[s]) : s;
const pipClass = s => s === 'BUDGET' || s === 'TIMEOUT' ? 'LIMIT' : s;
const pip = r => `<a class="pip ${pipClass(r.status)}" href="#run-${r.id}" data-tip="${esc(`${tool(r.tool).name}, ${short(r.task)}, ${L('run', 'Lauf')} ${r.run}: ${stat(r.status)}, ${L('score', 'Punkte')} ${nf(r.score, 2)}, ${usd(r.usd)}, ${mins(r.sec)}`)}" aria-label="${esc(`${tool(r.tool).name} ${r.task} ${L('run', 'Lauf')} ${r.run}: ${stat(r.status)}`)}"></a>`;
const pips = rs => `<span class="pips">${rs.map(pip).join('')}</span>`;
const legend = () => `<div class="key">${[['PASS', L('passed all checks', 'alle Prüfungen bestanden')], ['PARTIAL', L('partly met', 'teilweise erfüllt')], ['FAIL', L('failed', 'nicht bestanden')], ['LIMIT', L('stopped at the cost or time limit', 'am Kosten- oder Zeitlimit beendet')]].map(([c, t]) => `<span><i class="pip ${c}"></i>${t}</span>`).join('')}<span>${L('One square is one run. Click it to open the run.', 'Ein Quadrat ist ein Lauf. Ein Klick öffnet ihn.')}</span></div>`;

/* ---------- state and data ---------- */
const state = { group: MAIN, measure: 'pass', sort: 'house', only: 'all' };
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
function show(cv, id, rig, opt = {}) {
  const v = track(new View(cv, rig, opt));
  v.ready = loadModel(id).then(m => { v.setModel(m); return m; }).catch(() => { cv.replaceWith(Object.assign(document.createElement('div'), { className: 'ph', textContent: lost() })); });
  return v;
}
document.addEventListener('nowebgl', e => e.target.replaceWith(Object.assign(document.createElement('div'), { className: 'ph', textContent: L('3D needs WebGL, which this browser does not offer.', '3D braucht WebGL, das dieser Browser nicht anbietet.') })));

const seg = (name, opts, cur, label) => `<div class="f"><span id="l-${name}">${label}</span><div class="seg" role="group" aria-labelledby="l-${name}" data-seg="${name}">${opts.map(([v, t]) => `<button type="button" data-v="${v}" aria-pressed="${v === cur}">${t}</button>`).join('')}</div></div>`;
const modelSeg = (groups = GROUPS) => `<label for="group">${L('Model that operates the program', 'Modell, das das Programm bedient')}<select id="group" data-pick="group">${groups.map(g => `<option value="${g}" ${g === state.group ? 'selected' : ''}>${esc(groupName(g))}</option>`).join('')}</select></label>`;
function wireSegs(root, redraw) {
  $$('[data-seg]', root).forEach(s => s.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    state[s.dataset.seg] = b.dataset.v; redraw();
  }));
  $$('[data-pick]', root).forEach(s => s.addEventListener('change', () => { state[s.dataset.pick] = s.value; redraw(); $('#' + s.id)?.focus(); }));
}

/* ---------- home ---------- */
function home(main) {
  if (!RUNS.some(r => r.group === state.group && r.task === 'WF-T01' && r.model3d)) state.group = MAIN;
  const house = m => TOOLS.map(t => [t, find({ tool: t.id, task: 'WF-T01', group: m })]).filter(([, r]) => r[0]?.model3d);
  const full = TOOLS.filter(t => { const r = find({ tool: t.id, task: 'WF-T01', group: MAIN }); return r.length === 3 && passes(r) === 3; });
  const costs = TOOLS.map(t => [t, core(t.id, MAIN)]).filter(([, r]) => r.length === 12 && passes(r)).map(([t, r]) => [t, perPass(r)]).sort((a, b) => a[1] - b[1]);
  main.innerHTML = `
  <div class="stage"><div class="wrap">
    <div class="head"><div>
      <h1>${L('Which BIM program can an AI agent build with?', 'Mit welchem BIM-Programm kann ein KI-Agent bauen?')}</h1>
      <p class="sub" style="margin-top:8px">${L('The same written brief for one house, given to the same model in different programs. Drag any house and all of them turn.', 'Derselbe Auftrag für ein Haus, vom selben Modell in verschiedenen Programmen gebaut. Ziehe an einem Haus, dann drehen sich alle.')}</p>
    </div>${modelSeg(GROUPS.filter(g => house(g).length))}</div>
    <div class="houses" id="houses"></div>
  </div></div>
  <section><div class="wrap">
    <h2>${L('What the pretest shows so far', 'Was der Vortest bisher zeigt')}</h2>
    <div class="facts">
      <p><strong>${full.map(t => t.name).join(', ')}</strong>${full.length === 1 ? L('is the only program in which Sonnet 5.6 (low) passed the house in all three runs.', 'ist das einzige Programm, in dem Sonnet 5.6 (low) das Haus in allen drei Läufen bestanden hat.') : L('passed the house in all three runs with Sonnet 5.6 (low).', 'haben mit Sonnet 5.6 (low) das Haus in allen drei Läufen bestanden.')}</p>
      <p><strong class="num">${usd(costs[0][1])}</strong>${L(`per passed run is the lowest cost over the four core tasks with Sonnet 5.6 (low), at list prices (${costs[0][0].name}). The highest is ${usd(costs.at(-1)[1])} (${costs.at(-1)[0].name}).`, `je bestandenem Lauf ist der niedrigste Preis über die vier Kernaufgaben mit Sonnet 5.6 (low), nach Listenpreis (${costs[0][0].name}). Der höchste ist ${usd(costs.at(-1)[1])} (${costs.at(-1)[0].name}).`)}</p>
      <p><strong class="num">${RUNS.length}</strong>${L(`runs on ${new Set(RUNS.map(r => r.task)).size} tasks. At most ${mostRuns()} per cell, so read differences of one run as noise.`, `Läufe zu ${new Set(RUNS.map(r => r.task)).size} Aufgaben. Höchstens ${mostRuns()} je Zelle, ein Lauf Unterschied kann also Zufall sein.`)}</p>
    </div>
    <div class="ways">${[
      ['results', L('Compare programs', 'Programme vergleichen'), L('Every run by program and task, with score, cost and time.', 'Jeder Lauf nach Programm und Aufgabe, mit Punkten, Kosten und Zeit.')],
      ['run-blender-bonsai-WF-T01-claude-sonnet-5-6-low-cc-1', L('Follow one run', 'Einen Lauf nachvollziehen'), L('The model in 3D, each check on it, and what the agent did step by step.', 'Das Modell in 3D, jede Prüfung daran und die Schritte des Agenten.')],
      ['tasks', L('Read the tasks', 'Aufgaben lesen'), L('The full brief, the reference model and what is measured.', 'Der volle Auftrag, das Referenzmodell und was gemessen wird.')],
      ['method', L('Check the method', 'Methode prüfen'), L('Harness, scoring, how programs are selected, known limits.', 'Harness, Bewertung, Auswahl der Programme, bekannte Grenzen.')],
    ].map(([h, a, b]) => `<a href="#${h}"><strong>${a}</strong><span class="small">${b}</span></a>`).join('')}</div>
  </div></section>`;
  const rig = new Rig(0.6, 0.42, 1.06), box = $('#houses');
  box.innerHTML = `<div class="house"><canvas data-id="reference-WF-T01" tabindex="0" role="img" aria-label="${L('Reference house', 'Referenzhaus')}"></canvas><a href="#task-WF-T01"><strong>${L('Reference', 'Referenz')}</strong><span class="small muted">${L('What the brief asks for', 'Was der Auftrag verlangt')}</span></a></div>` + house(state.group).map(([t, rs]) => `<div class="house"><canvas data-id="${rs[0].id}" tabindex="0" role="img" aria-label="${esc(t.name)}: ${L('house from run', 'Haus aus Lauf')} 1"></canvas>
    <a href="#run-${rs[0].id}"><span class="row"><strong>${esc(t.name)}</strong><span class="pips">${rs.map(r => `<i class="pip ${pipClass(r.status)}"></i>`).join('')}</span></span><span class="small muted num" data-note>${passes(rs)} ${L('of', 'von')} ${rs.length} ${L(rs.length > 1 ? 'runs passed' : 'run passed', rs.length > 1 ? 'Läufen bestanden' : 'Lauf bestanden')}</span></a></div>`).join('');
  loadModel('reference-WF-T01').then(ref => $$('canvas', box).forEach(cv => {
    const v = show(cv, cv.dataset.id, rig);
    v.ready.then(m => {
      if (!m) return;
      v.setModel(m, ref);
      if (m.size[0] < 0.1) $('[data-note]', cv.parentNode).textContent = L(`Same scale: this house is ${nf(m.size[0] * 1000, 0)} mm long`, `Gleicher Maßstab: Dieses Haus ist ${nf(m.size[0] * 1000, 0)} mm lang`);
    });
  }));
  wireSegs(main, () => route(true));
}

/* ---------- results ---------- */
function results(main) {
  const cols = TASKS.map(t => t.id).filter(id => RUNS.some(r => r.task === id && r.group === state.group)).sort((a, b) => CORE4.includes(b) - CORE4.includes(a) || a.localeCompare(b));
  const rows = TOOLS.filter(t => RUNS.some(r => r.tool === t.id && r.group === state.group));
  const h = t => mean(find({ tool: t.id, task: 'WF-T01', group: state.group }).map(r => r.score)) ?? -1;
  const cp = t => perPass(core(t.id, state.group)) ?? 1e9;
  if (state.sort === 'house') rows.sort((a, b) => h(b) - h(a)); else if (state.sort === 'cost') rows.sort((a, b) => cp(a) - cp(b)); else rows.sort((a, b) => a.name.localeCompare(b.name));
  const val = rs => state.measure === 'pass' ? `${passes(rs)}/${rs.length}` : state.measure === 'score' ? nf(mean(rs.map(r => r.score)), 2) : state.measure === 'usd' ? usd(mean(rs.map(r => r.usd))) : mins(mean(rs.map(r => r.sec)));
  main.innerHTML = `<section><div class="wrap">
    <h1>${L('Results by program and task', 'Ergebnisse nach Programm und Aufgabe')}</h1>
    <p class="sub" style="margin-top:8px">${L('Rows are BIM programs, because the program is what this benchmark varies. The model and the harness stay fixed within one view.', 'Die Zeilen sind BIM-Programme, denn das Programm ist das, was dieser Benchmark variiert. Modell und Harness bleiben in einer Ansicht fest.')}</p>
    <div class="bar">${modelSeg()}
      ${seg('measure', [['pass', L('Passed', 'Bestanden')], ['score', L('Score', 'Punkte')], ['usd', L('Cost', 'Kosten')], ['sec', L('Time', 'Zeit')]], state.measure, L('Number in the cells', 'Zahl in den Zellen'))}
      <label for="sort">${L('Sort programs by', 'Programme sortieren nach')}<select id="sort"><option value="house">${L('House score', 'Punkte im Haus')}</option><option value="cost">${L('Cost per passed run', 'Kosten je bestandenem Lauf')}</option><option value="name">Name</option></select></label>
    </div>${legend()}
    <div class="scroll"><table class="matrix"><thead><tr><th>${L('Program', 'Programm')}</th>${cols.map(c => `<th><a href="#task-${c}" class="id">${c}</a><small>${short(c)}</small></th>`).join('')}</tr></thead><tbody>
    ${rows.map(t => `<tr><th><a href="#tool-${t.id}">${esc(t.name)}</a><small>${esc(t.version)}</small></th>${cols.map(c => { const rs = find({ tool: t.id, task: c, group: state.group }); return rs.length ? `<td>${pips(rs)}<small class="num">${val(rs)}</small></td>` : `<td class="none small">${t.id === 'freecad' && find({ tool: BY_CODE, task: c, group: state.group }).length ? L('all by IFC code', 'alle per IFC-Code') : L('not run', 'kein Lauf')}</td>`; }).join('')}</tr>`).join('')}
    </tbody></table></div>
    <p class="small muted" style="margin-top:10px">${L(`Harness ${HARNESS[state.group.split('|')[2]]}. Verifier version with the number of runs: ${verifiers()}. The first four tasks are the core set. Each model, reasoning effort and harness is a separate group.`, `Harness ${HARNESS[state.group.split('|')[2]]}. Prüferversion mit Zahl der Läufe: ${verifiers()}. Die ersten vier Aufgaben sind der Kernsatz. Jedes Modell, jede Denkstufe und jeder Harness ist eine eigene Gruppe.`)} ${state.group.endsWith('claude-code') ? L('These runs used a Claude subscription, so their cost is the list price, not money spent.', 'Diese Läufe liefen über ein Claude-Abo. Ihre Kosten sind deshalb Listenpreise und kein ausgegebenes Geld.') + ' ' : ''}${rows.some(t => t.id === BY_CODE) ? L('FreeCAD has two rows, because some agents made the building parts with IfcOpenShell code instead of FreeCAD’s own tools. Read them together when you compare FreeCAD with other programs: each row holds only part of the runs.', 'FreeCAD hat zwei Zeilen, weil einige Agenten die Bauteile mit IfcOpenShell-Code statt mit den Werkzeugen von FreeCAD erzeugt haben. Lies beide zusammen, wenn du FreeCAD mit anderen Programmen vergleichst: Jede Zeile enthält nur einen Teil der Läufe.') + ' ' : ''}${rows.some(t => IFC4_ONLY.includes(t.id) && RUNS.some(r => r.tool === t.id && r.group === state.group)) ? L('OpenArch, Arch3D, CreaBIM and ConstructCraft write only IFC4, so they cannot pass and reach at most 0.90. Compare them by score.', 'OpenArch, Arch3D, CreaBIM und ConstructCraft schreiben nur IFC4. Sie können deshalb nicht bestehen und erreichen höchstens 0,90. Vergleiche sie nach Punkten.') + ' ' : ''}${L('Autodesk Revit was tested too; its results follow after the licence terms are checked.', 'Autodesk Revit wurde auch getestet; die Ergebnisse folgen nach der Prüfung der Lizenzbedingungen.')}</p>
  </div></section>
  <section style="padding-top:0"><div class="wrap">
    <h2>${L('Passed runs against cost', 'Bestandene Läufe und Kosten')}</h2>
    <p class="sub">${L('Core set only, one to three runs per task. Lines show the 95 % interval (Wilson), read as if the runs were independent. Neighbours overlap, so read this as groups, not as places.', 'Nur Kernsatz, ein bis drei Läufe je Aufgabe. Die Linien zeigen das 95-%-Intervall (Wilson), gerechnet wie bei unabhängigen Läufen. Benachbarte überlappen, lies das also als Gruppen, nicht als Plätze.')}</p>
    <div class="panel" style="margin-top:12px"><svg id="plot" role="img" aria-label="${L('Scatter plot of passed runs and mean cost', 'Streudiagramm bestandener Läufe und mittlerer Kosten')}"></svg></div>
    <details style="margin-top:10px"><summary>${L('Show as table', 'Als Tabelle zeigen')}</summary><div class="scroll" id="plottable" style="margin-top:8px"></div></details>
  </div></section>`;
  $('#sort').value = state.sort;
  $('#sort').addEventListener('change', e => { state.sort = e.target.value; route(true); $('#sort').focus(); });
  wireSegs(main, () => route(true));
  scatter();
}
const wilson = (k, n) => { const z = 1.96, p = k / n, d = 1 + z * z / n, c = p + z * z / (2 * n), w = z * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)); return [(c - w) / d, (c + w) / d]; };
let plotWatch = null;
function scatter() {
  const pts = TOOLS.map(t => { const rs = core(t.id, state.group); return { t, n: rs.length, k: passes(rs), x: mean(rs.map(r => r.usd)), pp: perPass(rs), sec: mean(rs.map(r => r.sec)) }; }).filter(p => p.n >= 4).sort((a, b) => b.k / b.n - a.k / a.n || a.x - b.x);
  $('#plottable').innerHTML = `<table class="stack"><thead><tr>${[L('Program', 'Programm'), L('Passed', 'Bestanden'), L('Cost per run', 'Kosten je Lauf'), L('Cost per passed run', 'Kosten je bestandenem Lauf'), L('Time per run', 'Zeit je Lauf')].map(x => `<th>${x}</th>`).join('')}</tr></thead><tbody>${pts.map(p => `<tr class="num"><td>${esc(p.t.name)}</td><td>${p.k} / ${p.n}</td><td>${usd(p.x)}</td><td>${usd(p.pp)}</td><td>${mins(p.sec)}</td></tr>`).join('')}</tbody></table>`;
  labelCells();
  const svg = $('#plot');
  // One row per program: position is the share of passed runs, the figure at the end is the cost.
  const draw = () => {
    const W = svg.clientWidth; if (!W) return;
    const narrow = W < 560, left = narrow ? 8 : 190, right = narrow ? 88 : 130, rowH = narrow ? 50 : 36, H = pts.length * rowH + 34, x = v => left + v * (W - left - right);
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`); svg.style.height = H + 'px';
    svg.innerHTML = [0, .25, .5, .75, 1].map(v => `<line class="grid" x1="${x(v)}" x2="${x(v)}" y1="0" y2="${H - 26}"/><text x="${x(v)}" y="${H - 8}" text-anchor="${v === 0 && narrow ? 'start' : 'middle'}">${v * 100} %</text>`).join('') +
      `<text x="${W}" y="${H - 8}" text-anchor="end">${L('per run', 'je Lauf')}</text>` +
      pts.map((p, i) => { const y = i * rowH + (narrow ? 34 : 18), [a, b] = wilson(p.k, p.n); return `<g data-tip="${esc(`${p.t.name}: ${p.k} ${L('of', 'von')} ${p.n} ${L('runs passed', 'Läufen bestanden')}. ${L('Interval', 'Intervall')} ${nf(a * 100, 0)}–${nf(b * 100, 0)} %. ${usd(p.x)} ${L('per run', 'je Lauf')}, ${usd(p.pp)} ${L('per passed run', 'je bestandenem Lauf')}.`)}"><rect x="0" y="${y - 18}" width="${W}" height="${rowH}" fill="transparent"/><text class="n" x="${narrow ? left : 0}" y="${narrow ? y - 14 : y + 5}">${esc(p.t.name)}</text><line x1="${x(a)}" x2="${x(b)}" y1="${y}" y2="${y}" stroke="var(--s1)" stroke-width="2" opacity=".5"/><circle cx="${x(p.k / p.n)}" cy="${y}" r="6" fill="var(--s1)"/><text class="n num" x="${W}" y="${y + 5}" text-anchor="end">${usd(p.x)}</text></g>`; }).join('');
  };
  plotWatch?.disconnect(); plotWatch = new ResizeObserver(draw); plotWatch.observe(svg);
}

/* ---------- program page ---------- */
function toolPage(main, id) {
  const t = tool(id); if (!t) return home(main);
  const all = RUNS.filter(r => r.tool === id), shownGroup = GROUPS.find(g => all.some(r => r.model3d && r.group === g)), meshes = TASKS.map(k => find({ tool: id, task: k.id, group: shownGroup }).find(r => r.model3d)).filter(Boolean);
  const rule = { a: L('Open source with its own MCP server', 'Open Source mit eigenem MCP-Server'), b: L('Open source, MCP server from the community', 'Open Source, MCP-Server aus der Community'), c: L('Closed source, reachable over MCP', 'Closed Source, über MCP erreichbar'), d: L('Open source without an MCP server, we built an adapter', 'Open Source ohne MCP-Server, wir haben einen Adapter gebaut') }[t.rule] || L('Baseline: IFC library without an authoring program', 'Vergleichswert: IFC-Bibliothek ohne Autorenprogramm');
  main.innerHTML = `<section><div class="wrap">
    <p class="crumb"><a href="#results">${L('Results', 'Ergebnisse')}</a></p>
    <h1>${esc(t.name)}</h1>
    <dl class="meta">${[[L('Version tested', 'Geprüfte Version'), t.version], ['MCP server', t.mcp], [L('Why it is in the core', 'Warum im Kern'), rule]].map(([a, b]) => `<div><dt>${a}</dt><dd>${esc(b)}</dd></div>`).join('')}</dl>
    ${id === BY_CODE ? `<p class="panel small" style="margin-top:12px">${L('In these runs the agent worked inside FreeCAD, but made the building parts with IfcOpenShell code instead of FreeCAD’s own BIM tools. They say little about those tools, so they are kept apart from', 'In diesen Läufen arbeitete der Agent in FreeCAD, erzeugte die Bauteile aber mit IfcOpenShell-Code statt mit den BIM-Werkzeugen von FreeCAD. Über diese Werkzeuge sagen sie wenig aus, deshalb stehen sie getrennt von')} <a href="#tool-freecad">FreeCAD</a>.</p>` : ''}
    ${GROUPS.map(m => { const rs = all.filter(r => r.group === m); if (!rs.length) return ''; return `<h2 style="margin-top:28px">${groupName(m)}</h2>${m === MAIN ? legend() : ''}<div class="scroll" style="margin-top:8px"><table class="stack"><thead><tr><th>${L('Task', 'Aufgabe')}</th><th>${L('Runs', 'Läufe')}</th><th>${L('Mean score', 'Punkte im Mittel')}</th><th>${L('Cost per run', 'Kosten je Lauf')}</th><th>${L('What was missed most', 'Was am häufigsten fehlte')}</th></tr></thead><tbody>${TASKS.filter(k => rs.some(r => r.task === k.id)).map(k => { const x = rs.filter(r => r.task === k.id).sort((a, b) => a.run - b.run), miss = {}; x.forEach(r => r.checks.forEach(([c, p]) => { if (p < 1 && c[0] !== 'I') miss[c] = (miss[c] || 0) + 1; })); const top = Object.entries(miss).sort((a, b) => b[1] - a[1])[0]; return `<tr><td><a href="#task-${k.id}">${short(k.id)}</a> <span class="id muted">${k.id}</span></td><td>${pips(x)}</td><td class="num">${nf(mean(x.map(r => r.score)), 2)}</td><td class="num">${usd(mean(x.map(r => r.usd)))}</td><td>${top ? esc(k.checks.find(c => c[0] === top[0])?.[1] || top[0]) : '–'}</td></tr>`; }).join('')}</tbody></table></div>`; }).join('')}
    ${meshes.length ? `<h2 style="margin-top:28px">${L('Models it produced', 'Erzeugte Modelle')}</h2><div class="cards" id="cards"></div>` : ''}
  </div></section>`;
  if (meshes.length) cards($('#cards'), meshes.map(r => ({ id: r.id, href: '#run-' + r.id, t: short(r.task), s: `${stat(r.status)}, ${L('score', 'Punkte')} ${nf(r.score, 2)}`, m: groupName(r.group) })));
  labelCells();
}

function cards(box, list) {
  const rig = new Rig(0.6, 0.45, 1.05);
  box.innerHTML = list.map(c => `<div class="card">${c.id ? `<canvas data-id="${c.id}" tabindex="0" role="img" aria-label="${esc(c.t)}"></canvas>` : `<div class="ph">${esc(c.ph)}</div>`}<a href="${c.href}"><strong>${esc(c.t)}</strong><span class="small muted">${esc(c.s)}</span>${c.m ? `<span class="small muted">${esc(c.m)}</span>` : ''}</a></div>`).join('');
  $$('canvas', box).forEach(cv => { const v = show(cv, cv.dataset.id, rig); if (/SPC/.test(cv.dataset.id)) v.hidden.clear(); });
}

/* ---------- tasks ---------- */
const hasRef = id => HAS3D.has('reference-' + id);
function tasks(main) {
  const built = new Set(TASKS.map(t => t.id));
  main.innerHTML = `<section><div class="wrap">
    <h1>${L('Tasks', 'Aufgaben')}</h1>
    <p class="sub" style="margin-top:8px">${L(`${TASKS.length} tasks can be run today. Each has a written brief, a reference model that passes every check, and a verifier that measures the delivered IFC file. ${TASKS.filter(k => DESIGN.includes(k.id)).length} of them ask for an own design; there the checks cover only minimum requirements.`, `${TASKS.length} Aufgaben sind heute lauffähig. Jede hat einen schriftlichen Auftrag, ein Referenzmodell, das alle Prüfungen besteht, und einen Prüfer, der die abgegebene IFC-Datei misst. ${TASKS.filter(k => DESIGN.includes(k.id)).length} davon verlangen einen eigenen Entwurf; dort decken die Prüfungen nur Mindestanforderungen ab.`)}</p>
    <div class="cards" id="cards"></div>
  </div></section>
  <section style="padding-top:0"><div class="wrap">
    <h2>${L('What is planned', 'Was geplant ist')}</h2>
    <p class="sub">${L('The draft suite holds 77 tasks in eleven domains. Filled squares are built, empty ones are specified.', 'Der Entwurf umfasst 77 Aufgaben in elf Bereichen. Gefüllte Quadrate sind gebaut, leere sind beschrieben.')}</p>
    <div class="dom">${Object.entries(SUITE).map(([d, ids]) => `<span>${L(...DOMAINS[d])}</span><span class="b">${ids.map(i => `<i class="${built.has(i) ? 'on' : ''}" data-tip="${i}${built.has(i) ? ', ' + L('built', 'gebaut') : ', ' + L('specified', 'beschrieben')}"></i>`).join('')}</span><span class="num muted">${ids.filter(i => built.has(i)).length} ${L('of', 'von')} ${ids.length}</span>`).join('')}</div>
    <div class="ways">${[
      [L('Hidden change step', 'Verdeckter Änderungsschritt'), L('After the model is delivered, a second brief asks for a change. Proposed for the next version of the house.', 'Nach der Abgabe verlangt ein zweiter Auftrag eine Änderung. Vorschlag für die nächste Fassung des Hauses.')],
      [L('2D plans to a 3D model', 'Aus 2D-Plänen ein 3D-Modell'), L('The brief is a PDF drawing instead of text. On the roadmap.', 'Der Auftrag ist eine PDF-Zeichnung statt Text. Auf der Roadmap.')],
      [L('Hidden subset', 'Verdeckter Teilsatz'), L('A few variants per stage stay private. Only score and status are shown, never the file.', 'Einige Varianten je Etappe bleiben unter Verschluss. Gezeigt werden nur Punkte und Status, nie die Datei.')],
    ].map(([a, b]) => `<div class="panel"><h3>${a}</h3><p class="small" style="margin-top:4px">${b}</p></div>`).join('')}</div>
  </div></section>`;
  const order = ['WF-T01', 'WF-T02', 'WF-T04', 'WF-T05', 'WF-T06', 'WF-T07', 'WF-T08', 'WF-T09', 'WF-T10', 'WF-T11', 'WF-T03'];
  cards($('#cards'), [...TASKS].sort((a, b) => (order.indexOf(b.id) >= 0) - (order.indexOf(a.id) >= 0) || order.indexOf(a.id) - order.indexOf(b.id) || a.id.localeCompare(b.id)).map(t => {
    const n = RUNS.filter(r => r.task === t.id).length;
    return { id: hasRef(t.id) ? 'reference-' + t.id : null, ph: L('Grid lines only, no solid geometry', 'Nur Rasterlinien, keine Körper'), href: '#task-' + t.id, t: L(t.en.title, t.de.title), s: `${t.id}, ${L('level', 'Stufe')} ${t.level.slice(1)}, ${t.checks.filter(c => c[2] !== 'info').length} ${L('checks', 'Prüfungen')}, ${n ? n + ' ' + L('runs', 'Läufe') : L('no runs yet', 'noch keine Läufe')}` };
  }));
}

function taskPage(main, id) {
  const t = task(id); if (!t) return tasks(main);
  const rs = RUNS.filter(r => r.task === id);
  const rate = c => { const x = rs.map(r => r.checks.find(k => k[0] === c)).filter(Boolean); return x.length ? `${x.filter(k => k[1] === 1).length}/${x.length}` : '–'; };
  main.innerHTML = `<section><div class="wrap">
    <p class="crumb"><a href="#tasks">${L('Tasks', 'Aufgaben')}</a> / <span class="id">${id}</span></p>
    <h1>${esc(L(t.en.title, t.de.title))}</h1>
    <dl class="meta">${[[L('Domain', 'Bereich'), DOMAINS[t.domain] ? L(...DOMAINS[t.domain]) : L('Workflow', 'Workflow')], [L('Level', 'Stufe'), t.level.slice(1) + ' / 5'], [L('Time limit', 'Zeitlimit'), mins(t.limit)], [L('Form counts', 'Form zählt'), nf(t.weights.form * 100, 0) + ' %'], [L('Objects count', 'Objekte zählen'), nf(t.weights.object * 100, 0) + ' %']].map(([a, b]) => `<div><dt>${a}</dt><dd>${b}</dd></div>`).join('')}</dl>
    <div class="two" style="margin-top:18px">
      <div><h2>${L('Reference model', 'Referenzmodell')}</h2><div class="view" style="margin-top:8px">${hasRef(id) ? '<div class="views"><canvas id="ref" tabindex="0" role="img" aria-label="Reference"></canvas></div>' : `<div class="ph">${L('Grid lines only, no solid geometry', 'Nur Rasterlinien, keine Körper')}</div>`}</div><p class="small muted" style="margin-top:6px">${L('Passes every check with score 1.00. Agents never see it.', 'Besteht alle Prüfungen mit 1,00 Punkten. Agenten sehen es nie.')}${DESIGN.includes(id) ? ' ' + L('It is one valid design of many, not the model answer.', 'Es ist ein gültiger Entwurf von vielen, keine Musterlösung.') : ''}</p></div>
      <div><h2>${L('Brief given to the agent', 'Auftrag an den Agenten')}</h2><div class="panel brief" style="margin-top:8px" tabindex="0">${esc(L(t.en.brief, t.de.brief)).replace(/^\|[-| :]+\|\n/gm, '').replace(/^\| (.*) \|$/gm, (_, r) => '– ' + r.replace(/ \| /g, ': ')).replace(/^#+ (.*)$/gm, '<strong>$1</strong>').replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>').replace(/`([^`]+)`/g, '<code>$1</code>')}</div></div>
    </div>
    ${DESIGN.includes(id) ? '' : `<p class="small muted" style="margin-top:10px">${L(`Changed on 23 December 2026: the sentence on the IFC version. ${rs.filter(oldBrief).length} of the ${rs.length} runs shown here had the older wording, which said that an IFC4 or IFC2X3 file scores 0.`, `Geändert am 23. Dezember 2026: der Satz zur IFC-Version. ${rs.filter(oldBrief).length} der ${rs.length} hier gezeigten Läufe hatten noch die ältere Fassung, nach der eine IFC4- oder IFC2X3-Datei 0 Punkte bekommt.`)}</p>`}
    <h2 style="margin-top:28px">${L('Results on this task', 'Ergebnisse zu dieser Aufgabe')}</h2>
    ${rs.length ? legend() + `<div class="scroll"><table><thead><tr><th>${L('Program', 'Programm')}</th>${GROUPS.filter(m => rs.some(r => r.group === m)).map(m => `<th>${groupName(m)}</th>`).join('')}</tr></thead><tbody>${TOOLS.filter(x => rs.some(r => r.tool === x.id)).map(x => `<tr><td><a href="#tool-${x.id}">${esc(x.name)}</a></td>${GROUPS.filter(m => rs.some(r => r.group === m)).map(m => `<td>${pips(find({ tool: x.id, task: id, group: m })) || '–'}</td>`).join('')}</tr>`).join('')}</tbody></table></div>` : `<p class="panel">${L('No runs yet.', 'Noch keine Läufe.')}</p>`}
    <h2 style="margin-top:28px">${L('What the verifier measures', 'Was der Prüfer misst')}</h2>
    <div class="scroll" style="margin-top:8px"><table class="stack"><thead><tr><th>${L('Check', 'Prüfung')}</th><th>${L('Part', 'Teil')}</th><th>${L('Weight', 'Gewicht')}</th><th>${L('Runs that met it', 'Läufe, die sie erfüllen')}</th></tr></thead><tbody>${t.checks.filter(c => c[2] !== 'info').map(c => `<tr><td>${esc(c[1])}</td><td>${group(c[2])}</td><td class="num">${c[2] === 'gate' ? L('must pass', 'Pflicht') : c[3]}</td><td class="num">${rate(c[0])}</td></tr>`).join('')}</tbody></table></div>
  </div></section>`;
  if (hasRef(id)) { const v = show($('#ref'), 'reference-' + id, new Rig()); if (/SPC|WF-T03/.test(id)) v.hidden.clear(); }
  labelCells();
}
const group = g => ({ gate: L('Gate', 'Tor'), form: 'Form', object: L('Objects', 'Objekte'), info: 'Info' }[g] || g);

/* ---------- run page ---------- */
// Which element classes a check talks about, read from its text. The real site would store this in checks.json.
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
  if (typeof v === 'number' || typeof v === 'string') return n(v);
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
  const r = RUNS.find(x => x.id === id); if (!r) return results(main);
  main.innerHTML = `<section><div class="wrap"><p>${L('Loading run …', 'Lauf wird geladen …')}</p></div></section>`;
  const token = visit, detail = r.detail ? await get(`data/runs/${r.id}.json`).catch(() => ({})) : {};
  if (token !== visit) return;
  const t = task(r.task), tl = tool(r.tool), sib = find({ tool: r.tool, task: r.task, group: r.group }), others = TOOLS.filter(x => find({ tool: x.id, task: r.task, group: r.group }).length);
  const ref = hasRef(r.task) ? 'reference-' + r.task : null, obs = detail.measured || {}, steps = detail.steps?.length ? detail.steps : null;
  const row = ([cid, pt]) => { const c = t.checks.find(k => k[0] === cid) || [cid, cid, '', 1], o = obs[cid], a = o && measured(o[0]), b = o && measured(o[1]);
    return `<li><button type="button" data-c="${cid}" aria-pressed="false"><i class="pip ${pt >= 1 ? 'PASS' : pt > 0 ? 'PARTIAL' : 'FAIL'}"></i><span>${esc(c[1])}${a && (pt < 1 || b) ? `<small>${L('measured', 'gemessen')} ${esc(a)}${b && b !== a ? `, ${L('expected', 'gefordert')} ${esc(b)}` : ''}</small>` : ''}</span><span class="num muted">${c[2] === 'gate' ? (pt >= 1 ? 'ok' : L('no', 'nein')) : nf(pt, 2)}</span></button></li>`; };
  const groups = ['gate', 'form', 'object'].map(g => [g, (r.checks || []).filter(([cid]) => t.checks.find(k => k[0] === cid)?.[2] === g)]).filter(g => g[1].length);
  main.innerHTML = `<section style="padding-bottom:14px"><div class="wrap">
    <p class="crumb"><a href="#results">${L('Results', 'Ergebnisse')}</a> / <a href="#tool-${r.tool}">${esc(tl.name)}</a> / <a href="#task-${r.task}">${r.task}</a></p>
    <div class="runhead"><h1>${esc(tl.name)}: ${short(r.task)}</h1><span class="badge"><i class="pip ${pipClass(r.status)}"></i>${stat(r.status)}, ${nf(r.score, 2)}</span></div>
    <div class="bar">
      <label for="other">${L('Program', 'Programm')}<select id="other">${others.map(x => `<option value="${find({ tool: x.id, task: r.task, group: r.group })[0].id}" ${x.id === r.tool ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select></label>
      <label for="what">${L('Task', 'Aufgabe')}<select id="what">${TASKS.filter(k => find({ tool: r.tool, task: k.id, group: r.group }).length).map(k => `<option value="${find({ tool: r.tool, task: k.id, group: r.group })[0].id}" ${k.id === r.task ? 'selected' : ''}>${short(k.id)}</option>`).join('')}</select></label>
      <div class="f"><span>${L('Run', 'Lauf')}</span><div class="seg">${sib.map(x => `<button type="button" data-go="${x.id}" aria-pressed="${x === r}">${x.run}</button>`).join('')}</div></div>
    </div>
    ${r.note ? `<p class="panel small" style="margin-bottom:12px">${L('Note on this run: ', 'Hinweis zu diesem Lauf (englisch): ')}${esc(r.note)}</p>` : ''}
    <div class="runmain"><div>
      <div class="view"><div class="views" id="views"></div></div>
      <div class="tools" id="vt"></div>
      <p class="small muted" id="pick" aria-live="polite"></p>
      ${detail.ifc?.offered === false ? `<p class="small muted">${L(`The IFC file has ${nf(detail.ifc.bytes / 1e6, 0)} MB and is not offered here.`, `Die IFC-Datei hat ${nf(detail.ifc.bytes / 1e6, 0)} MB und wird hier nicht angeboten.`)}</p>` : detail.ifc ? `<p class="small"><a href="data/ifc/${r.id}.ifc" download>${L('Download the IFC file', 'IFC-Datei herunterladen')}</a> (${nf(detail.ifc.bytes / 1024, 0)} KB)</p>` : ''}
    </div>
    <div class="panel"><p class="small muted">${L('Select a check to see the elements it is about.', 'Wähle eine Prüfung, um die betroffenen Bauteile zu sehen.')}</p>
      <ul class="checks">${groups.map(([g, cs]) => `<li><h3>${group(g)} <span class="muted small num">${g === 'gate' ? '' : nf(g === 'form' ? r.form ?? 0 : r.object ?? 0, 2)}</span></h3></li>${cs.map(row).join('')}`).join('')}</ul></div>
    </div>
    <dl class="meta">${[[L('Model', 'Modell'), groupName(r.group)], ['Harness', HARNESS[r.harness]], [L('Program version', 'Programmversion'), tl.version], [r.harness === 'pi' ? L('Cost', 'Kosten') : L('Cost at list price', 'Kosten nach Listenpreis'), usd(r.usd)], [L('Time', 'Zeit'), mins(r.sec)], [L('Turns / tool calls', 'Runden / Aufrufe'), `${r.turns} / ${r.calls}`], [L('Tokens in / out', 'Tokens ein / aus'), `${nf(r.tok_in, 0)} / ${nf(r.tok_out, 0)}`], [L('Mode', 'Modus'), r.mode === 'code' ? L('writes code', 'schreibt Code') : L('named tools', 'benannte Werkzeuge')], [L('Brief', 'Auftrag'), oldBrief(r) ? L('older sentence on IFC version', 'ältere Fassung zur IFC-Version') : L('current wording', 'aktuelle Fassung')], [L('Verifier', 'Prüfer'), r.verifier]].map(([a, b]) => `<div><dt>${a}</dt><dd class="num">${esc(b)}</dd></div>`).join('')}</dl>
  </div></section>
  <section><div class="wrap"><h2>${L('What the agent did', 'Was der Agent getan hat')}</h2>
    ${steps ? `<p class="sub">${steps[0][0] == null ? L('Tool calls so far over time. Each dot is one turn; select it to read its calls. Claude Code reports the cost only for the whole run.', 'Bisherige Aufrufe über die Zeit. Jeder Punkt ist eine Runde; wähle ihn, um die Aufrufe zu lesen. Claude Code meldet die Kosten nur für den ganzen Lauf.') : L('Cost so far over time. Each dot is one turn; select it to read its calls.', 'Bisherige Kosten über die Zeit. Jeder Punkt ist eine Runde; wähle ihn, um die Aufrufe zu lesen.')}</p>
    <div class="panel" style="margin-top:12px"><svg id="trace" role="img" aria-label="${steps[0][0] == null ? L('Tool calls so far over time', 'Bisherige Aufrufe über die Zeit') : L('Cost so far over time', 'Bisherige Kosten über die Zeit')}"></svg><div class="bar" style="margin:12px 0 0;align-items:center"><button class="btn" type="button" id="prev">${L('Previous', 'Zurück')}</button><button class="btn" type="button" id="next">${L('Next', 'Weiter')}</button><p id="turn" aria-live="polite" style="flex:1 1 260px"></p></div></div>` : `<p class="panel" style="margin-top:10px">${L('No step list for this run.', 'Für diesen Lauf gibt es keine Schrittliste.')}</p>`}
  </div></section>`;
  const go = e => { location.hash = 'run-' + (e.target.dataset.go || e.target.value); };
  $('#other').addEventListener('change', go); $('#what').addEventListener('change', go);
  $$('[data-go]').forEach(b => b.addEventListener('click', go));
  viewer(r, ref, t);
  if (steps) trace(steps);
}

function viewer(r, ref, t) {
  const rig = new Rig(0.62, 0.45, 1), box = $('#views'), bar = $('#vt');
  if (!r.model3d) { box.innerHTML = `<div class="ph" style="height:300px">${r.status === 'BUDGET' || r.status === 'TIMEOUT' ? L('The run stopped at its limit.', 'Der Lauf endete am Limit.') + ' ' : ''}${r.task === 'SPC-T06' ? L('This task asks for grid lines and levels only, so there is no solid to show.', 'Diese Aufgabe verlangt nur Raster und Ebenen, deshalb gibt es keinen Körper zu zeigen.') : L('No model with solid geometry was delivered.', 'Es wurde kein Modell mit Körpern abgegeben.')}</div>`; return; }
  let mode = 'result', hot = null, hidden = new Set(/SPC/.test(r.task) ? [] : ['SPACE']), vs = [];
  const loaded = Promise.all([loadModel(r.id), ref ? loadModel(ref).catch(() => null) : null]);
  const info = p => { $('#pick').textContent = p ? `${p.name || L('no name', 'ohne Namen')} (Ifc${p.ifc.charAt(0) + p.ifc.slice(1).toLowerCase()}), GlobalId ${p.guid || '–'}` : ''; };
  const build = () => {
    vs.forEach(v => { v.dispose(); views = views.filter(x => x !== v); });
    const list = mode === 'both' ? ['result', 'ref'] : [mode];
    loaded.then(([m, q]) => {
      if (!box.isConnected) return;
      const size = x => x.size.map(v => nf(v, x.size[0] < 0.1 ? 3 : 2)); // y is up in the viewer
      box.innerHTML = list.map(k => { const x = k === 'ref' ? q : m, [a, h, b] = size(x); return `<figure><canvas tabindex="0" role="img" aria-label="${k === 'ref' ? L('Reference', 'Referenz') : L('Result', 'Ergebnis')}"></canvas><figcaption>${k === 'ref' ? L('Reference', 'Referenz') : L('Result of this run', 'Ergebnis dieses Laufs')}<small class="num">${a} × ${b} × ${h} m</small></figcaption></figure>`; }).join('');
      vs = $$('canvas', box).map((cv, i) => { const v = track(new View(cv, rig, { onPick: info })); v.hidden = hidden; v.hot = hot; v.setModel(list[i] === 'ref' ? q : m, list[i] === 'ref' ? m : q); return v; });
    }).catch(() => { box.innerHTML = `<div class="ph" style="height:300px">${lost()}</div>`; });
  };
  loaded.then(([m, q]) => {
    const present = CLASSES.filter(k => [...m.parts, ...(q?.parts || [])].some(p => p.cls === k.id)), tiny = q && m.size[0] * 20 < q.size[0];
    bar.innerHTML = `${q ? `<div class="seg">${[['result', L('Result', 'Ergebnis')], ['ref', L('Reference', 'Referenz')], ['both', L('Side by side', 'Nebeneinander')]].map(([k, n]) => `<button type="button" data-mode="${k}" aria-pressed="${k === mode}">${n}</button>`).join('')}</div>` : ''}<div class="seg"><button type="button" data-z="0.8" aria-label="${L('Zoom out', 'Verkleinern')}">−</button><button type="button" data-z="1.25" aria-label="${L('Zoom in', 'Vergrößern')}">+</button></div>${tiny ? `<button type="button" class="btn" id="tiny">${L('Zoom to the tiny model', 'Zum winzigen Modell zoomen')}</button>` : ''}${present.map(k => `<button type="button" class="chip" data-cls="${k.id}" aria-pressed="${!hidden.has(k.id)}"><i style="background:#${k.c.toString(16).padStart(6, '0')}"></i>${L(k.en, k.de)}</button>`).join('')}`;
    if (tiny) { $('#pick').textContent = L(`This model is ${nf(q.size[0] / m.size[0], 0)} times too small, probably a wrong unit. At the scale of the reference nothing is visible.`, `Dieses Modell ist ${nf(q.size[0] / m.size[0], 0)}-mal zu klein, vermutlich wegen einer falschen Einheit. Im Maßstab der Referenz ist nichts zu sehen.`); $('#tiny').addEventListener('click', () => { rig.zoom = q.size[0] / m.size[0]; rig.draw(); }); }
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
    $('#pick').textContent = on && !hot ? L('This check is about the whole file, not about single elements.', 'Diese Prüfung betrifft die ganze Datei, nicht einzelne Bauteile.') : '';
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
    const l = 46, b = 28, end = steps.at(-1), last = level.at(-1), step = priced ? (last > 1.2 ? 0.5 : 0.25) : [1, 2, 5, 10, 20, 50, 100, 200, 500].find(x => last / x <= 6) || 1000, top = Math.ceil(last / step) * step || step, minute = [1, 2, 5, 10].find(m => end[1] / 60 / m <= W / 60) || 20, x = s => l + s / (end[1] || 1) * (W - l - 12), y = c => H - b - c / top * (H - b - 12);
    let d = `M${x(0)} ${y(0)}`; steps.forEach(([, s], i) => { d += `H${x(s)}V${y(level[i])}`; });
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`); svg.style.height = H + 'px';
    const ticks = []; for (let v = 0; v <= top + 1e-9; v += step) ticks.push(v);
    svg.innerHTML = ticks.map(v => `<line class="grid" x1="${l}" x2="${W}" y1="${y(v)}" y2="${y(v)}"/><text x="${l - 8}" y="${y(v) + 4}" text-anchor="end">${nf(v, priced ? 2 : 0)}</text>`).join('') +
      Array.from({ length: Math.floor(end[1] / 60 / minute) + 1 }, (_, k) => k * minute).map(m => `<text x="${x(m * 60)}" y="${H - 6}" text-anchor="middle">${m}${m ? ' min' : ''}</text>`).join('') +
      `<path d="${d}" fill="none" stroke="var(--s1)" stroke-width="2"/>` +
      steps.map(([, s, calls], i) => { const c = level[i], bad = calls.some(k => k[2]); return `<g data-i="${i}" data-tip="${esc(`${L('Turn', 'Runde')} ${i + 1}: ${calls.map(k => k[0]).join(', ') || L('final answer', 'Schlussantwort')}${bad ? ' (' + L('error', 'Fehler') + ')' : ''}`)}" style="cursor:pointer"><circle cx="${x(s)}" cy="${y(c)}" r="11" fill="transparent"/>${bad ? `<rect x="${x(s) - 5}" y="${y(c) - 5}" width="10" height="10" transform="rotate(45 ${x(s)} ${y(c)})" fill="var(--s2)" stroke="var(--surface)" stroke-width="2"/>` : `<circle cx="${x(s)}" cy="${y(c)}" r="5" fill="var(--s1)" stroke="var(--surface)" stroke-width="2"/>`}${i === cur ? `<circle cx="${x(s)}" cy="${y(c)}" r="10" fill="none" stroke="var(--ink)" stroke-width="2"/>` : ''}</g>`; }).join('') +
      `<text x="${l + 6}" y="14">${priced ? 'USD' : L('calls', 'Aufrufe')}</text><g transform="translate(${l + 62} 10)"><rect x="-4" y="-4" width="8" height="8" transform="rotate(45)" fill="var(--s2)"/><text x="11" y="4">${L('turn with an error', 'Runde mit Fehler')}</text></g>`;
  };
  const set = i => { cur = Math.max(0, Math.min(steps.length - 1, i)); $('#turn').innerHTML = label(cur); draw(); };
  svg.addEventListener('click', e => { const g = e.target.closest('[data-i]'); if (g) set(+g.dataset.i); });
  $('#prev').addEventListener('click', () => set(cur - 1)); $('#next').addEventListener('click', () => set(cur + 1));
  plotWatch2?.disconnect(); plotWatch2 = new ResizeObserver(draw); plotWatch2.observe(svg);
  set(0);
}

/* ---------- gallery ---------- */
const gal = { task: 'WF-T01', group: MAIN };
function gallery(main) {
  const has = TASKS.filter(t => RUNS.some(r => r.model3d && r.task === t.id));
  main.innerHTML = `<section><div class="wrap">
    <h1>${L('Gallery', 'Galerie')}</h1>
    <p class="sub" style="margin-top:8px">${L('Every open run leaves a model. Drag one and all turn together.', 'Jeder offene Lauf hinterlässt ein Modell. Ziehe an einem, dann drehen sich alle.')}</p>
    <div class="bar"><label for="gt">${L('Task', 'Aufgabe')}<select id="gt">${has.map(t => `<option value="${t.id}" ${t.id === gal.task ? 'selected' : ''}>${short(t.id)}</option>`).join('')}</select></label>
    <label for="gm">${L('Model', 'Modell')}<select id="gm"><option value="all">${L('All', 'Alle')}</option>${GROUPS.map(k => [k, groupName(k)]).map(([k, n]) => `<option value="${k}" ${k === gal.group ? 'selected' : ''}>${n}</option>`).join('')}</select></label></div>
    <div class="cards" id="cards"></div>
    <div class="panel" style="margin-top:22px"><h3>Vibiennale</h3><p class="small" style="margin-top:4px">${L('Later, people could submit their own pavilion with prompt and run data. Those entries stay apart from the measured results. A 3D map of the island is planned here.', 'Später könnten Leute eigene Pavillons mit Prompt und Laufdaten einreichen. Diese Beiträge bleiben von den gemessenen Ergebnissen getrennt. Eine 3D-Karte der Insel ist hier geplant.')}</p></div>
  </div></section>`;
  $('#gm').value = gal.group;
  const list = RUNS.filter(r => r.model3d && r.task === gal.task && (gal.group === 'all' || r.group === gal.group)).sort((a, b) => b.score - a.score);
  if (list.length) cards($('#cards'), [{ id: 'reference-' + gal.task, href: '#task-' + gal.task, t: L('Reference', 'Referenz'), s: L('the target, built by script', 'das Ziel, per Skript gebaut') }, ...list.map(r => ({ id: r.id, href: '#run-' + r.id, t: tool(r.tool).name, s: `${stat(r.status)}, ${L('score', 'Punkte')} ${nf(r.score, 2)}`, m: groupName(r.group) }))]);
  else $('#cards').innerHTML = `<p>${L('No model for this combination.', 'Für diese Kombination gibt es kein Modell.')}</p>`;
  $('#gt').addEventListener('change', e => { gal.task = e.target.value; route(true); $('#gt').focus(); });
  $('#gm').addEventListener('change', e => { gal.group = e.target.value; route(true); $('#gm').focus(); });
}

/* ---------- method ---------- */
function method(main) {
  const flow = [
    [L('Brief', 'Auftrag'), L('Text with sizes, names, data', 'Text mit Maßen, Namen, Daten'), L('The agent gets one written brief in English and an empty folder. It never sees the checks or the reference model.', 'Der Agent bekommt einen schriftlichen Auftrag auf Englisch und einen leeren Ordner. Prüfungen und Referenzmodell sieht er nie.')],
    ['Harness', L('Pi or Claude Code', 'Pi oder Claude Code'), L('The harness starts the model, hands over the tools and counts tokens, cost and time. It stops a run at the time or cost limit. Within one round nothing here changes. Hy4 and Mistral ran in Pi, Opus in Claude Code. Sonnet ran in both; each is its own group.', 'Der Harness startet das Modell, übergibt die Werkzeuge und zählt Tokens, Kosten und Zeit. Am Zeit- oder Kostenlimit beendet er den Lauf. Innerhalb einer Runde ändert sich hier nichts. Hy4 und Mistral liefen in Pi, Opus in Claude Code. Sonnet lief in beiden, jeweils als eigene Gruppe.')],
    [L('MCP server', 'MCP-Server'), L('The only way in', 'Der einzige Zugang'), L('The agent reaches the program only through its MCP server. File and shell tools of the harness are off. Servers that accept free code are marked as code mode and form their own group.', 'Der Agent erreicht das Programm nur über dessen MCP-Server. Datei- und Shell-Werkzeuge des Harness sind aus. Server, die freien Code annehmen, sind als Code-Modus markiert und bilden eine eigene Gruppe.')],
    [L('BIM program', 'BIM-Programm'), L('What we vary', 'Was wir variieren'), L('One pinned version per round, starting from a fresh project. This is the row in the result table.', 'Eine feste Version je Runde, jeweils mit frischem Projekt. Das ist die Zeile in der Ergebnistabelle.')],
    ['model.ifc', L('The delivery', 'Die Abgabe'), L('Only the exported IFC file counts, plus plans where the brief asks for them. IFC 4.3 gets full points, IFC4 loses 10 %, IFC2X3 20 %. What the agent claims in its answer does not count, and a file changed without the program scores 0.', 'Nur die exportierte IFC-Datei zählt, dazu Pläne, wo der Auftrag sie verlangt. IFC 4.3 bekommt volle Punkte, IFC4 verliert 10 %, IFC2X3 20 %. Was der Agent in seiner Antwort behauptet, zählt nicht, und eine am Programm vorbei geänderte Datei bekommt 0 Punkte.')],
    [L('Verifier', 'Prüfer'), L('Measures, no AI judge', 'Misst, kein KI-Richter'), L('A script rebuilds the geometry and measures volumes, sizes, counts, relations and property sets. The reference solution of every task scores 1.00 with the newest version, 0.12. Each run shows the version that scored it.', 'Ein Skript baut die Geometrie nach und misst Volumen, Maße, Anzahlen, Beziehungen und Property Sets. Die Referenzlösung jeder Aufgabe erreicht mit der neuesten Version 0.12 die volle Punktzahl. Jeder Lauf zeigt die Version, die ihn bewertet hat.')],
  ];
  main.innerHTML = `<section><div class="wrap">
    <h1>${L('How a run becomes a number', 'Wie aus einem Lauf eine Zahl wird')}</h1>
    <div class="flow" id="flow">${flow.map((f, i) => `<button type="button" data-i="${i}" aria-pressed="${i === 0}"><strong>${f[0]}</strong><small>${f[1]}</small></button>`).join('')}</div>
    <p class="flowtext" id="flowtext" aria-live="polite">${flow[0][2]}</p>
  </div></section>
  <section style="padding-top:0"><div class="wrap two">
    <div class="panel calc"><h2>${L('Try the scoring', 'Bewertung ausprobieren')}</h2>
      <p class="small muted" style="margin-top:6px">${L('House task: form counts 40 %, objects count 60 %. A run passes only with full points, IFC 4.3 and geometry that can be built.', 'Hausaufgabe: Form zählt 40 %, Objekte zählen 60 %. Bestanden ist ein Lauf nur mit voller Punktzahl, IFC 4.3 und baubarer Geometrie.')}</p>
      <label for="c-ifc">${L('Delivered file', 'Abgegebene Datei')}<select id="c-ifc"><option value="1">IFC 4.3</option><option value="0.9">IFC4</option><option value="0.8">IFC2X3</option><option value="0">${L('no readable model', 'kein lesbares Modell')}</option></select></label>
      <label class="tick" for="c-gate"><input type="checkbox" id="c-gate" checked> ${L('All geometry can be built', 'Die ganze Geometrie ist baubar')}</label>
      <label for="c-form">${L('Form: shapes and sizes', 'Form: Körper und Maße')}<input type="range" id="c-form" min="0" max="1" step="0.01" value="0.9"></label>
      <label for="c-obj">${L('Objects: classes, relations, data', 'Objekte: Klassen, Beziehungen, Daten')}<input type="range" id="c-obj" min="0" max="1" step="0.01" value="0.8"></label>
      <p><output id="c-out" for="c-gate c-form c-obj"></output> <span id="c-why" class="muted"></span></p></div>
    <div class="panel"><h2>${L('Does a program get in?', 'Kommt ein Programm hinein?')}</h2>
      <p class="small muted" style="margin-top:6px">${L('The rule for the core set. Everything else belongs in the VibeBIMAtlas.', 'Die Regel für den Kern. Alles andere gehört in den VibeBIMAtlas.')}</p>
      ${[['s-bim', L('It creates building models', 'Es erzeugt Gebäudemodelle'), true], ['s-oss', L('It is open source', 'Es ist Open Source'), true], ['s-mcp', L('It has an MCP server, own or from the community', 'Es hat einen MCP-Server, eigen oder aus der Community'), false], ['s-add', L('An MCP server can be added', 'Ein MCP-Server lässt sich anbauen'), true]].map(([i, n, c]) => `<label class="tick" for="${i}"><input type="checkbox" id="${i}" ${c ? 'checked' : ''}> ${n}</label>`).join('')}
      <p style="margin-top:8px" id="s-out" aria-live="polite"></p></div>
  </div></section>
  <section style="padding-top:0"><div class="wrap">
    <h2>${L('45 core programs in five groups', '45 Kernprogramme in fünf Gruppen')}</h2>
    <p class="sub">${L('Groups are tested in order. IFC 4.3 with MCP comes first, because the verifier can measure it directly.', 'Die Gruppen werden der Reihe nach getestet. IFC 4.3 mit MCP kommt zuerst, weil der Prüfer das direkt messen kann.')}</p>
    <div class="scroll" style="margin-top:12px"><table class="stack"><thead><tr><th>${L('Group', 'Gruppe')}</th><th>${L('Why it belongs here', 'Warum hier')}</th><th>${L('Programs', 'Programme')}</th></tr></thead><tbody>${[
      ['1', L('Writes IFC 4.3 and has MCP', 'Schreibt IFC 4.3 und hat MCP'), 'Bonsai, FreeCAD, Lapin, MutinyBIM, OpenConstructionDesign, Revit, BIMCraft (IPedrax), IngeTrazo, Open BIM Studio, Open BIM Suite'],
      ['2', L('IFC 4.3 and MCP, but the way in is limited', 'IFC 4.3 und MCP, der Zugang ist aber eingeschränkt'), 'IFClite, IfcSheet, BIMCraft, Archicad, Tekla, Dataregium, Massing, Open Infra Studio, Forma'],
      ['3', L('IFC 4 and MCP', 'IFC 4 und MCP'), 'Pascal, CreaBIM, ConstructCraft, Hestia, SketchUp, Syntopy, Qonic, WebCAD, Open Frame Studio'],
      ['4', L('Needs an own MCP server, or access is unclear', 'Braucht einen eigenen MCP-Server oder der Zugang ist ungeklärt'), 'OpenArch, Floorkit, DreamBIM, Arch3D, BIMopen, TWB, UNION, AIBIMTool, MicroStation'],
      ['5', L('MCP but no IFC, needs its own tasks', 'MCP, aber kein IFC, braucht eigene Aufgaben'), L('8 programs', '8 Programme')],
    ].map(r => `<tr>${r.map(c => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
  </div></section>
  <section style="padding-top:0"><div class="wrap two">
    <div><h2>${L('Known limits', 'Bekannte Grenzen')}</h2><ul class="plain">${[
      L('One to four runs per cell. That is a diagnosis, not a ranking.', 'Ein bis vier Läufe je Zelle. Das ist eine Diagnose, keine Rangliste.'),
      L('The program and its MCP server are measured together. A weak server can hide a strong program.', 'Programm und MCP-Server werden zusammen gemessen. Ein schwacher Server kann ein starkes Programm verdecken.'),
      L('Programs that only write IFC4 lose 10 % on every run and cannot pass. That measures the format, not the building.', 'Programme, die nur IFC4 schreiben, verlieren in jedem Lauf 10 % und können nicht bestehen. Das misst das Format, nicht das Gebäude.'),
      L('The runs were done in two harnesses, Pi and Claude Code. A gap between groups in different harnesses is not the model alone.', 'Die Läufe fanden in zwei Harnesses statt, Pi und Claude Code. Ein Abstand zwischen Gruppen aus verschiedenen Harnesses liegt also nicht nur am Modell.'),
      L('CreaBIM cannot change a saved model through its server. That costs it points in the three tasks that ask for a change.', 'CreaBIM kann über seinen Server kein gespeichertes Modell ändern. Das kostet Punkte in den drei Aufgaben, die eine Änderung verlangen.'),
      L('BIMCraft, Open BIM Studio, CadCraft and ConstructCraft ran through adapters that show the agent only part of the tools. They have run only the four core tasks so far.', 'BIMCraft, Open BIM Studio, CadCraft und ConstructCraft liefen über Adapter, die dem Agenten nur einen Teil der Werkzeuge zeigen. Bisher haben sie nur die vier Kernaufgaben bearbeitet.'),
      L('The sentence on the IFC version in the brief changed on 23 December 2026. In the Hy4 group via Fireworks and in the Sonnet group in Claude Code, some runs had the older wording and some the current one. Each run says which.', 'Der Satz zur IFC-Version im Auftrag wurde am 23. Dezember 2026 geändert. In der Hy4-Gruppe über Fireworks und in der Sonnet-Gruppe in Claude Code hatten einige Läufe die ältere und einige die aktuelle Fassung. Jeder Lauf nennt seine Fassung.'),
      L('Hy4 Flash ran through two providers, Tencent and Fireworks. They are separate groups and never averaged.', 'Hy4 Flash lief über zwei Anbieter, Tencent und Fireworks. Das sind getrennte Gruppen, die nie gemittelt werden.'),
      L('The FreeCAD server can run code that reads the whole test computer. Two runs looked at the verifier or at other results that way; both carry a note.', 'Über den FreeCAD-Server kann Code den ganzen Testrechner lesen. Zwei Läufe haben sich so den Prüfer oder andere Ergebnisse angesehen; beide tragen einen Hinweis.'),
      L('The stair task checks the volume of the stair, but the brief does not state the thickness of the waist. Some runs fail only because of that.', 'Die Treppenaufgabe prüft das Volumen der Treppe, der Auftrag nennt aber die Dicke der Laufplatte nicht. Einige Läufe scheitern nur daran.'),
      L('For the free designs the checks cover only minimum requirements.', 'Bei den freien Entwürfen decken die Prüfungen nur Mindestanforderungen ab.'),
      L('Architectural quality is not judged.', 'Architektonische Qualität wird nicht bewertet.'),
    ].map(x => `<li>${x}</li>`).join('')}</ul></div>
    <div><h2>${L('Corrections', 'Korrekturen')}</h2><ul class="plain">${[
      L('22 December 2026: verifier 0.7 replaces 0.6. A failed gate check no longer sets the whole score to 0, it only rules out a pass.', '22. Dezember 2026: Prüfer 0.7 ersetzt 0.6. Eine nicht bestandene Tor-Prüfung setzt nicht mehr alles auf 0, sie schließt nur ein Bestehen aus.'),
      L('22 December 2026: IFC4 loses 10 %, IFC2X3 20 % (verifier 0.8 and 0.9). Before, both scored 0. The brief of these runs still said so, and a few agents delivered nothing for that reason.', '22. Dezember 2026: IFC4 verliert 10 %, IFC2X3 20 % (Prüfer 0.8 und 0.9). Vorher bekamen beide 0 Punkte. Im Auftrag dieser Läufe stand das noch so, und einige Agenten haben deshalb nichts abgegeben.'),
      L('23 December 2026: 56 FreeCAD runs were repeated, because a leftover recovery dialog had slowed the first ones down. The repeats replace them here.', '23. Dezember 2026: 56 FreeCAD-Läufe wurden wiederholt, weil ein offener Wiederherstellungsdialog die ersten gebremst hatte. Die Wiederholungen ersetzen sie hier.'),
      L('24 December 2026: FreeCAD runs whose building parts were made by IfcOpenShell code inside FreeCAD, not by its own BIM tools, keep their score but have their own row, “FreeCAD, by IFC code”. Runs that used both stay with FreeCAD.', '24. Dezember 2026: FreeCAD-Läufe, deren Bauteile durch IfcOpenShell-Code in FreeCAD entstanden sind und nicht mit dessen BIM-Werkzeugen, behalten ihre Punkte, haben aber eine eigene Zeile „FreeCAD, per IFC-Code“. Läufe, die beides nutzten, bleiben bei FreeCAD.'),
      L('25 December 2026: all runs from 21 December on were scored again with verifier 0.12, from the stored files.', '25. Dezember 2026: Alle Läufe ab dem 21. Dezember wurden aus den gespeicherten Dateien mit Prüfer 0.12 neu bewertet.'),
      L('27 December 2026: runs of 25 and 26 December added, with CreaBIM as a new program. The first CreaBIM run of the house is left out for both models, because our adapter had no tool for floor plans yet.', '27. Dezember 2026: Läufe vom 25. und 26. Dezember ergänzt, mit CreaBIM als neuem Programm. Der erste CreaBIM-Lauf zum Haus fehlt bei beiden Modellen, weil unser Adapter noch kein Werkzeug für Grundrisse hatte.'),
      L('28 December 2026: runs of 27 and 28 December added. BIMCraft, Open BIM Studio, CadCraft and ConstructCraft are new. Sonnet 5.6 (low) in Claude Code has now run the core tasks in every program and is the default view.', '28. Dezember 2026: Läufe vom 27. und 28. Dezember ergänzt. BIMCraft, Open BIM Studio, CadCraft und ConstructCraft sind neu. Sonnet 5.6 (low) in Claude Code hat jetzt die Kernaufgaben in jedem Programm bearbeitet und ist die Standardansicht.'),
      L('Runs whose agent changed the file without the program score 0 and carry a note.', 'Läufe, in denen der Agent die Datei am Programm vorbei geändert hat, bekommen 0 Punkte und tragen einen Hinweis.'),
      L('Some runs in this data carry a note, for example that the test PC restarted during verification. They stay visible.', 'Einige Läufe in diesen Daten tragen einen Hinweis, zum Beispiel dass der Test-PC während der Prüfung neu startete. Sie bleiben sichtbar.'),
      L('When the verifier changes, stored files are scored again. Each run shows the version that scored it.', 'Ändert sich der Prüfer, werden gespeicherte Dateien neu bewertet. Jeder Lauf zeigt die Version, die ihn bewertet hat.'),
      L('Anyone can report a mistake as an issue on GitHub. Every correction gets a date and a reason.', 'Fehler kann jeder als Issue auf GitHub melden. Jede Korrektur bekommt Datum und Grund.'),
    ].map(x => `<li>${x}</li>`).join('')}</ul></div>
  </div></section>`;
  $('#flow').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; $$('#flow button').forEach(x => x.setAttribute('aria-pressed', x === b)); $('#flowtext').textContent = flow[b.dataset.i][2]; });
  const calc = () => { const g = $('#c-gate').checked, w = +$('#c-ifc').value, f = +$('#c-form').value, o = +$('#c-obj').value, s = w * (0.4 * f + 0.6 * o); $('#c-out').textContent = nf(s, 2); $('#c-why').textContent = `${nf(w, 1)} × (${nf(0.4, 1)} × ${nf(f, 2)} + ${nf(0.6, 1)} × ${nf(o, 2)}), ${!w ? stat('FAIL') : g && w === 1 && s >= 0.9995 ? stat('PASS') : stat('PARTIAL')}`; };
  ['c-ifc', 'c-gate', 'c-form', 'c-obj'].forEach(i => $('#' + i).addEventListener('input', calc)); calc();
  const sel = () => { const [b, o, m, a] = ['s-bim', 's-oss', 's-mcp', 's-add'].map(i => $('#' + i).checked);
    $('#s-out').innerHTML = !b ? `<strong>${L('Atlas only.', 'Nur Atlas.')}</strong> ${L('The benchmark measures building models.', 'Der Benchmark misst Gebäudemodelle.')}` : m ? `<strong>${L('Core.', 'Kern.')}</strong> ${o ? L('Open source with MCP.', 'Open Source mit MCP.') : L('Closed source with MCP.', 'Closed Source mit MCP.')}` : o && a ? `<strong>${L('Core, after we add a server.', 'Kern, sobald ein Server angebaut ist.')}</strong> ${L('Open source where MCP can be added.', 'Open Source, an die sich MCP anbauen lässt.')}` : `<strong>${L('Atlas only.', 'Nur Atlas.')}</strong> ${L('An agent has no way in.', 'Ein Agent kommt nicht hinein.')}`; };
  ['s-bim', 's-oss', 's-mcp', 's-add'].forEach(i => $('#' + i).addEventListener('input', sel)); sel();
  labelCells();
}

/* ---------- related work ---------- */
const REL = [
  ['BenchCAD', 'https://benchcad.com', 'cad', ['Models writing CadQuery code', 'Modelle, die CadQuery-Code schreiben'], ['Score against cost per task, version tabs', 'Punkte gegen Kosten je Aufgabe, Versionsreiter'], ['Version tabs, cost next to score', 'Versionsreiter, Kosten neben Punkten']],
  ['S2Bench (TUM)', 'https://arxiv.org/abs/2611.28197', 'cad', ['Scan to BIM in Rhino 8', 'Scan-to-BIM in Rhino 8'], ['Timeline of the build, slider to compare', 'Zeitleiste des Aufbaus, Schieber zum Vergleichen'], ['Result beside reference, steps over time', 'Ergebnis neben Referenz, Schritte über die Zeit']],
  ['EngiWorld', 'https://arxiv.org/abs/2609.37686', 'cad', ['Agents in engineering programs, some BIM', 'Agenten in Ingenieurprogrammen, teils BIM'], ['Sortable table, reasons for failure, CSV', 'Sortierbare Tabelle, Fehlergründe, CSV'], ['Failure reasons, CSV for every table', 'Fehlergründe, CSV zu jeder Tabelle']],
  ['BIBIMBAP', null, 'cad', ['Models creating and editing IFC', 'Modelle, die IFC erzeugen und ändern'], ['Static page', 'Statische Seite'], ['Object checks', 'Objektprüfungen']],
  ['CADWorld', null, 'cad', ['Agents operating CAD', 'Agenten, die CAD bedienen'], ['Task gallery, results by task group', 'Aufgabengalerie, Ergebnisse nach Aufgabengruppe'], ['Tasks as pictures', 'Aufgaben als Bilder']],
  ['HarnessTax', 'https://arxiv.org/abs/2612.05657', 'gen', ['Harness overhead in tokens', 'Mehrverbrauch durch den Harness'], ['Trace explorer with cost so far', 'Verlaufsansicht mit laufenden Kosten'], ['Turn by turn cost curve', 'Kostenkurve Runde für Runde']],
  ['GiraffeBench 2.0', null, 'gen', ['Models building a 3D scene', 'Modelle, die eine 3D-Szene bauen'], ['Run cards that open live 3D', 'Laufkarten, die live in 3D öffnen'], ['Gallery of runs in 3D', 'Galerie der Läufe in 3D']],
  ['Flutter Bench', null, 'gen', ['Agents writing Flutter apps', 'Agenten, die Flutter-Apps schreiben'], ['Intervals, pass in one or in all runs', 'Intervalle, bestanden in einem oder allen Läufen'], ['Intervals, all runs shown', 'Intervalle, alle Läufe sichtbar']],
  ['CUA-bench Work', null, 'gen', ['Agents using desktop programs by mouse', 'Agenten, die Programme per Maus bedienen'], ['What a run looks like, heatmap by program', 'So sieht ein Lauf aus, Heatmap nach Programm'], ['Method on the same site, matrix by program', 'Methode auf derselben Seite, Matrix nach Programm']],
  ['Terminal-Bench', null, 'gen', ['Agents in a terminal', 'Agenten im Terminal'], ['Intervals, open tasks', 'Intervalle, offene Aufgaben'], ['Marker text against training leaks', 'Markertext gegen Trainingslecks']],
  ['ARC Prize', 'https://arcprize.org', 'gen', ['Models on puzzles', 'Modelle an Rätseln'], ['Score against cost, dots joined by reasoning level', 'Punkte gegen Kosten, Denkstufen verbunden'], ['Joined reasoning levels, verification policy', 'Verbundene Denkstufen, Regeln zur Verifikation']],
];
function related(main) {
  const rows = REL.filter(r => state.only === 'all' || r[2] === state.only);
  main.innerHTML = `<section><div class="wrap">
    <h1>${L('Others vary the model. We vary the program.', 'Andere variieren das Modell. Wir variieren das Programm.')}</h1>
    <p class="sub" style="margin-top:8px">${L('None of the sites reviewed on 22 December 2026 shows the 3D result of each run together with its measured checks and its steps. This site does.', 'Keine der am 22. Dezember 2026 geprüften Seiten zeigt zu jedem Lauf das 3D-Ergebnis zusammen mit den gemessenen Prüfungen und den Schritten. Diese Seite tut es.')}</p>
    <div class="bar">${seg('only', [['all', L('All', 'Alle')], ['cad', 'BIM, CAD'], ['gen', L('General', 'Allgemein')]], state.only, L('Field', 'Gebiet'))}</div>
    <div class="scroll"><table class="stack"><thead><tr><th>Benchmark</th><th>${L('What it tests', 'Was er testet')}</th><th>${L('What its site does well', 'Was die Seite gut macht')}</th><th>${L('What we take over', 'Was wir übernehmen')}</th></tr></thead><tbody>${rows.map(r => `<tr><td><strong>${r[1] ? `<a href="${r[1]}">${r[0]}</a>` : r[0]}</strong></td>${[3, 4, 5].map(i => `<td>${L(...r[i])}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
  </div></section>`;
  wireSegs(main, () => route(true)); labelCells();
}

/* ---------- shell ---------- */
const labelCells = () => $$('.stack').forEach(t => { const h = $$('thead th', t).map(x => x.textContent); $$('tbody tr', t).forEach(r => [...r.children].forEach((c, i) => { c.dataset.l = h[i] || ''; })); });
const NAV = () => [['home', 'Start'], ['results', L('Results', 'Ergebnisse')], ['tasks', L('Tasks', 'Aufgaben')], ['gallery', L('Gallery', 'Galerie')], ['method', L('Method', 'Methode')], ['related', L('Related work', 'Verwandte Benchmarks')]];
const PAGES = { home, results, tasks, gallery, method, related };
let visit = 0;
function route(keep = false) {
  visit++;
  const h = location.hash.slice(1) || 'home', [, k, id] = h.match(/^(run|task|tool)-(.+)$/) || [];
  const top = { run: 'results', tool: 'results', task: 'tasks' }[k] || (PAGES[h] ? h : 'home'), y = scrollY;
  views.forEach(v => v.dispose()); views = [];
  $('#tip').hidden = true;
  document.documentElement.lang = lang;
  $('#nav').innerHTML = NAV().map(([a, n]) => `<a href="#${a}" ${a === top ? 'aria-current="page"' : ''}>${n}</a>`).join('');
  const at = $('#nav [aria-current]'); if (at) $('#nav').scrollLeft = at.offsetLeft - 40;
  $('#draft').textContent = L('Pretest, December 2026. Few runs per cell, not a ranking.', 'Vortest, Dezember 2026. Wenige Läufe je Zelle, keine Rangliste.');
  $('#foot').innerHTML = `${L('Data as of', 'Datenstand')} ${RUNS.map(r => r.date).sort().at(-1)}. <a href="data/runs.csv" download>${L('All runs as CSV', 'Alle Läufe als CSV')}</a>. ${L('Code under MIT, data and texts under CC BY 4.0.', 'Code unter MIT, Daten und Texte unter CC BY 4.0.')} <a href="https://github.com/max-sternal/bench.vibebim/issues">${L('Report a mistake on GitHub', 'Fehler auf GitHub melden')}</a>. ${L('The programs and their sources are described in the', 'Die Programme und ihre Quellen beschreibt der')} <a href="https://atlas.vibebim.org/">VibeBIMAtlas</a>. ${L('This site sets no cookies and does no tracking.', 'Diese Seite setzt keine Cookies und misst keine Besuche.')}`;
  $$('[data-lang]').forEach(b => b.setAttribute('aria-pressed', b.dataset.lang === lang));
  const main = $('#main');
  ({ run: runPage, task: taskPage, tool: toolPage }[k] || PAGES[top])(main, id);
  scrollTo(0, keep ? y : 0);
}
$$('[data-lang]').forEach(b => b.addEventListener('click', () => { lang = b.dataset.lang; try { localStorage.setItem('vbb-lang', lang); } catch (_) { /* storage blocked */ } route(true); }));
const tip = $('#tip');
document.addEventListener('pointermove', e => {
  const t = e.target.closest?.('[data-tip]'); if (!t) { tip.hidden = true; return; }
  tip.textContent = t.dataset.tip; tip.hidden = false;
  tip.style.left = Math.max(6, Math.min(e.clientX + 14, innerWidth - tip.offsetWidth - 6)) + 'px';
  tip.style.top = (e.clientY + 18 + tip.offsetHeight > innerHeight ? e.clientY - tip.offsetHeight - 10 : e.clientY + 18) + 'px';
});
addEventListener('hashchange', () => route());

const get = f => fetch(f).then(r => { if (!r.ok) throw new Error(f); return r.json(); });
Promise.all(['data/runs.json', 'data/tasks.json', 'data/models.json', 'data/tools.json', 'suite.json'].map(get)).then(([runs, tasks_, models, tools, suite]) => {
  RUNS = runs; TASKS = tasks_; TOOLS = tools; TOOLS.filter(t => t.name_de).forEach(t => { const en = t.name; Object.defineProperty(t, 'name', { get: () => L(en, t.name_de) }); }); SUITE = suite; HAS3D = new Set(models);
  RUNS.forEach(r => { r.group = groupOf(r); r.model3d = HAS3D.has(r.id); });
  const n = g => RUNS.filter(r => r.group === g).length;
  const at = g => ORDER.includes(g) ? ORDER.indexOf(g) : ORDER.length;
  GROUPS = [...new Set(RUNS.map(r => r.group))].sort((a, b) => at(a) - at(b) || n(b) - n(a));
  route();
}).catch(() => { $('#main').innerHTML = '<section><div class="wrap"><p>The run data could not be loaded. Reload the page.</p></div></section>'; });
