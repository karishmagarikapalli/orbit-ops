import { createScenario, evaluate, optimize, greedy } from './engine.js';

const $ = id => document.getElementById(id);
let mode = 'balanced', seed = 1, schedule = [], selected = null, start = 0;
let history = [], scenario, exact, baseline;
const storageKey = 'orbit-ops-v1';
try {
  const saved = JSON.parse(localStorage.getItem(storageKey));
  if (saved && ['balanced', 'power', 'storage'].includes(saved.mode) &&
      Number.isSafeInteger(saved.seed) && saved.seed > 0 && Array.isArray(saved.schedule) &&
      saved.schedule.length <= 7 && saved.schedule.every(e =>
        e && typeof e.id === 'string' && Number.isInteger(e.start))) {
    mode = saved.mode; seed = saved.seed; schedule = saved.schedule;
  }
} catch { /* Storage is optional, including in private browsing. */ }

function save() {
  try { localStorage.setItem(storageKey, JSON.stringify({ mode, seed, schedule })); } catch { /* Play still works without persistence. */ }
}
function setup() {
  scenario = createScenario(mode, seed);
  schedule = schedule.filter(e => scenario.missions.some(m => m.id === e.id));
  exact = optimize(scenario);
  baseline = greedy(scenario);
  $('scenario').value = mode;
  $('seed-label').textContent = `VARIANT ${String(seed).padStart(2, '0')}`;
  $('greedy-score').textContent = baseline.score;
  $('optimal-score').textContent = exact.score;
  $('solver-explanation').textContent = `This scenario has ${scenario.missions.length} missions and ${scenario.slots} slots. The exact enumerator visited ${exact.explored.toLocaleString()} search states, considering feasible missions and idle slots. Its proven best for this model is ${exact.score} points using ${exact.energy} energy. Equal scores prefer less energy, then the lexicographically smallest chronological “start:mission-ID” key.`;
  render();
}
function commit(next) {
  history.push(schedule.map(e => ({ ...e })));
  if (history.length > 50) history.shift();
  schedule = next;
  save(); render();
}
function missionCard(m) {
  const button = document.createElement('button');
  button.className = `mission-card ${m.kind}${m.id === selected ? ' selected' : ''}${schedule.some(e => e.id === m.id) ? ' assigned' : ''}`;
  button.setAttribute('aria-pressed', String(m.id === selected));
  button.dataset.mission = m.id;
  button.innerHTML = `<span class="mission-top"><span class="mission-name"><i class="mission-kind"></i>${m.name}</span><span class="mission-value">${m.value} <small>PT</small></span></span><span class="mission-target">${m.target}</span><span class="mission-bottom"><span>ϟ ${m.energy} energy</span><span class="data">${m.data > 0 ? '+' : ''}${m.data} data</span><span class="duration">${m.duration} slot${m.duration > 1 ? 's' : ''}</span></span>`;
  button.addEventListener('click', () => {
    selected = m.id; start = m.windows[0];
    render();
    document.querySelector(`[data-mission="${m.id}"]`).focus({ preventScroll: true });
  });
  return button;
}
function render() {
  const result = evaluate(scenario, schedule);
  const m = scenario.missions.find(m => m.id === selected);
  $('mission-list').replaceChildren(...scenario.missions.map(missionCard));
  $('timeline').replaceChildren(...Array.from({ length: scenario.slots }, (_, t) => {
    const slot = document.createElement('div');
    const available = m?.windows.includes(t);
    slot.className = `slot${available ? ' available' : ''}${m && start === t ? ' chosen' : ''}`;
    const picker = document.createElement('button');
    picker.className = 'slot-picker';
    picker.type = 'button';
    picker.disabled = !m;
    picker.setAttribute('aria-label', `Start ${m?.name || 'mission'} at slot ${t + 1}${available ? ', allowed start' : ', outside start window'}`);
    picker.setAttribute('aria-pressed', String(Boolean(m && start === t)));
    picker.innerHTML = `<span>SLOT</span><strong>${String(t + 1).padStart(2, '0')}</strong><span>${available ? 'WINDOW' : '···'}</span>`;
    picker.addEventListener('click', () => {
      start = t; render();
      $('timeline').children[t].querySelector('button').focus({ preventScroll: true });
    });
    slot.append(picker);
    const active = schedule.filter(e => {
      const task = scenario.missions.find(m => m.id === e.id);
      return t >= e.start && t < e.start + task.duration;
    });
    if (!active.length) {
      const empty = document.createElement('div');
      empty.className = 'slot-empty'; empty.textContent = '·';
      slot.append(empty);
    }
    for (const e of active) {
      const task = scenario.missions.find(m => m.id === e.id);
      const event = document.createElement('div');
      event.className = `event${task.kind === 'downlink' ? ' link' : ''}`;
      const name = document.createElement('span');
      name.textContent = task.name;
      const detail = document.createElement('small');
      detail.textContent = e.start === t ? `+${task.value} PT` : 'CONTINUED';
      event.append(name, detail);
      if (e.start === t) {
        const remove = document.createElement('button');
        remove.className = 'remove-event';
        remove.textContent = 'Remove ×';
        remove.setAttribute('aria-label', `Remove ${task.name}`);
        remove.addEventListener('click', () => {
          commit(schedule.filter(item => item.id !== e.id));
          $('undo').focus({ preventScroll: true });
        });
        event.append(remove);
      }
      slot.append(event);
    }
    return slot;
  }));
  $('selection-label').textContent = m ? `${m.name}${schedule.some(e => e.id === m.id) ? ' / reschedule' : ' / ready to assign'}` : 'Select a mission to begin';
  $('selection-detail').textContent = m ? `Allowed starts: ${m.windows.map(t => t + 1).join(', ')} · ${m.duration} slot${m.duration > 1 ? 's' : ''} · ${m.data > 0 ? 'records' : 'requires'} ${Math.abs(m.data)} data` : 'Available start windows will light up above.';
  $('start-slot').disabled = !m;
  $('assign').disabled = !m;
  $('start-slot').replaceChildren(...Array.from({ length: 8 }, (_, t) => {
    const option = document.createElement('option');
    option.value = t; option.textContent = `Slot ${t + 1}${m && !m.windows.includes(t) ? ' !' : ''}`;
    return option;
  }));
  $('start-slot').value = start;
  $('undo').disabled = !history.length;
  $('clear').disabled = !schedule.length;
  $('energy-count').innerHTML = `${result.energy} <small>/ ${scenario.energy} units</small>`;
  const peak = Math.max(0, ...result.timeline.map(t => t.data));
  $('storage-count').innerHTML = `${peak} <small>/ ${scenario.storage} units</small>`;
  for (const [id, value, max] of [['energy-bar', result.energy, scenario.energy], ['storage-bar', peak, scenario.storage]]) {
    $(id).style.width = `${Math.min(100, value / max * 100)}%`;
    $(id).classList.toggle('over', value > max);
  }
  $('player-score').textContent = result.score;
  $('player-caption').textContent = result.valid ? 'science points' : 'invalid plan / no score';
  $('plan-state').textContent = !schedule.length ? 'AWAITING ASSIGNMENTS' : result.valid ? `${schedule.length} MISSIONS / PLAN VALID` : 'CONSTRAINT CHECK FAILED';
  const validation = $('validation');
  validation.classList.toggle('invalid', !result.valid);
  validation.replaceChildren();
  const message = document.createElement('strong');
  message.textContent = !result.valid ? 'Plan needs attention.' : !schedule.length ? 'All systems ready. Make your first assignment.' : result.score === exact.score ? 'Best score reached. Beautifully planned.' : 'Flight plan valid. Every constraint checks out.';
  validation.append(message);
  if (!result.valid) {
    const list = document.createElement('ul');
    for (const issue of result.issues) {
      const item = document.createElement('li'); item.textContent = issue; list.append(item);
    }
    validation.append(list);
  } else {
    const hint = document.createElement('span'); hint.className = 'hint';
    hint.textContent = schedule.length ? `${result.data} data remaining onboard. ${scenario.energy - result.energy} energy still available.` : 'Try an observation first. Downlinks need recorded data.';
    validation.append(hint);
  }
  $('comparison-bar').style.width = `${exact.score ? result.score / exact.score * 100 : 100}%`;
  $('comparison-copy').textContent = !result.valid ? 'Repair the highlighted constraints to earn points. Invalid schedules are not ranked.' :
    result.score === exact.score ? `You match the exact best score. ${result.energy > exact.energy ? `The solver uses ${result.energy - exact.energy} less energy at this score.` : 'No higher-scoring feasible plan exists in this finite scenario.'}` :
    `${exact.score - result.score} points of opportunity remain. ${result.score < baseline.score ? `Greedy currently leads by ${baseline.score - result.score}.` : result.score === baseline.score ? 'You match the greedy baseline.' : `You beat greedy by ${result.score - baseline.score}.`}`;
}

$('assignment-form').addEventListener('submit', event => {
  event.preventDefault();
  if (!selected) return;
  commit([...schedule.filter(e => e.id !== selected), { id: selected, start }]);
  $('assign').focus({ preventScroll: true });
});
$('start-slot').addEventListener('change', event => {
  start = Number(event.target.value); render();
  $('start-slot').focus({ preventScroll: true });
});
$('clear').addEventListener('click', () => { commit([]); $('undo').focus({ preventScroll: true }); });
$('undo').addEventListener('click', () => {
  if (!history.length) return;
  schedule = history.pop(); save(); render();
  (history.length ? $('undo') : $('rules-open')).focus({ preventScroll: true });
});
$('load-greedy').addEventListener('click', () => commit(baseline.schedule.map(e => ({ ...e }))));
$('load-optimal').addEventListener('click', () => commit(exact.schedule.map(e => ({ ...e }))));
$('scenario').addEventListener('change', event => {
  mode = event.target.value; seed = 1; schedule = []; history = []; selected = null; start = 0;
  setup(); save();
});
$('remix').addEventListener('click', () => {
  seed = seed >= Number.MAX_SAFE_INTEGER ? 1 : seed + 1;
  schedule = []; history = []; selected = null; start = 0; setup(); save();
});
$('rules-open').addEventListener('click', () => {
  const open = $('rules').hidden;
  $('rules').hidden = !open;
  $('rules-open').setAttribute('aria-expanded', String(open));
  if (open) $('rules').scrollIntoView({ block: 'nearest' });
});
setup();
