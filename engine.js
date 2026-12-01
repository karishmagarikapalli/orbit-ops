// This is a finite scheduling game, not an orbital mechanics model.
export function validateScenario(s) {
  if (!s || !Number.isInteger(s.slots) || s.slots < 1 || s.slots > 8 ||
      !Number.isSafeInteger(s.energy) || s.energy < 0 ||
      !Number.isSafeInteger(s.storage) || s.storage < 0 ||
      !Array.isArray(s.missions) || s.missions.length > 7) {
    throw new TypeError('Expected 1–8 slots, nonnegative integer resources, and at most 7 missions.');
  }
  const ids = new Set();
  for (const m of s.missions) {
    if (!m || typeof m.id !== 'string' || !m.id || ids.has(m.id) ||
        !Number.isInteger(m.duration) || m.duration < 1 || m.duration > s.slots ||
        !Number.isSafeInteger(m.energy) || m.energy < 0 ||
        !Number.isSafeInteger(m.data) || !Number.isSafeInteger(m.value) || m.value < 0 ||
        !Array.isArray(m.windows) || !m.windows.length ||
        new Set(m.windows).size !== m.windows.length ||
        m.windows.some(t => !Number.isInteger(t) || t < 0 || t + m.duration > s.slots)) {
      throw new TypeError('Invalid mission: IDs must be unique and windows must contain legal start slots.');
    }
    ids.add(m.id);
  }
  // Keep all possible aggregate arithmetic exact in JavaScript's number range.
  for (const field of ['energy', 'data', 'value']) {
    if (!Number.isSafeInteger(s.missions.reduce((sum, m) => sum + Math.abs(m[field]), 0))) {
      throw new TypeError('Mission resource and score totals must fit the safe integer range.');
    }
  }
  return s;
}

export function evaluate(s, schedule) {
  validateScenario(s);
  if (!Array.isArray(schedule)) throw new TypeError('Schedule must be an array.');
  const issues = [];
  const seen = new Set();
  const entries = [];
  for (const entry of schedule) {
    const m = s.missions.find(m => m.id === entry?.id);
    if (!m) { issues.push('Unknown mission in schedule.'); continue; }
    if (seen.has(m.id)) { issues.push(`${m.name || m.id}: scheduled more than once.`); continue; }
    seen.add(m.id);
    if (!Number.isInteger(entry.start) || entry.start < 0 || entry.start + m.duration > s.slots) {
      issues.push(`${m.name || m.id}: outside the planning horizon.`);
      continue;
    }
    if (!m.windows.includes(entry.start)) issues.push(`${m.name || m.id}: slot ${entry.start + 1} is outside its start window.`);
    entries.push({ ...m, start: entry.start });
  }
  entries.sort((a, b) => a.start - b.start || a.id.localeCompare(b.id));
  let energy = 0, data = 0, value = 0;
  const timeline = [];
  for (let t = 0; t < s.slots; t++) {
    const active = entries.filter(m => t >= m.start && t < m.start + m.duration);
    if (active.length > 1) issues.push(`Slot ${t + 1}: antenna conflict (${active.map(m => m.name || m.id).join(', ')}).`);
    for (const m of entries.filter(m => m.start === t)) energy += m.energy;
    for (const m of entries.filter(m => m.start + m.duration - 1 === t)) {
      data += m.data;
      value += m.value;
      if (data < 0) issues.push(`${m.name || m.id}: not enough recorded data to downlink.`);
      if (data > s.storage) issues.push(`${m.name || m.id}: recorder overflow (${data}/${s.storage} units).`);
    }
    timeline.push({ slot: t, energy, data, active: active.map(m => m.id) });
  }
  if (energy > s.energy) issues.push(`Energy budget exceeded by ${energy - s.energy} units.`);
  return { valid: issues.length === 0, issues, score: issues.length ? 0 : value, potential: value, energy, data, timeline };
}

function signature(schedule) {
  return schedule.map(e => `${e.start}:${e.id}`).join('|');
}

// Enumerates every chronological nonoverlapping schedule, including idle slots.
// Infeasible prefixes can never become feasible later, so they are pruned.
export function optimize(s) {
  validateScenario(s);
  let best = { schedule: [], score: 0, energy: 0 };
  let explored = 0;
  function visit(t, used, energy, data, score, schedule) {
    explored++;
    if (score > best.score ||
        (score === best.score && (energy < best.energy ||
          (energy === best.energy && signature(schedule) < signature(best.schedule))))) {
      best = { schedule: schedule.map(e => ({ ...e })), score, energy };
    }
    if (t >= s.slots) return;
    for (let i = 0; i < s.missions.length; i++) {
      const m = s.missions[i];
      if ((used & (1 << i)) || !m.windows.includes(t) ||
          energy + m.energy > s.energy || data + m.data < 0 || data + m.data > s.storage) continue;
      schedule.push({ id: m.id, start: t });
      visit(t + m.duration, used | (1 << i), energy + m.energy, data + m.data, score + m.value, schedule);
      schedule.pop();
    }
    visit(t + 1, used, energy, data, score, schedule);
  }
  visit(0, 0, 0, 0, 0, []);
  return { ...best, explored };
}

export function greedy(s) {
  validateScenario(s);
  const schedule = [];
  let t = 0, energy = 0, data = 0;
  while (t < s.slots) {
    const candidates = s.missions.filter(m => !schedule.some(e => e.id === m.id) &&
      m.windows.includes(t) && energy + m.energy <= s.energy &&
      data + m.data >= 0 && data + m.data <= s.storage);
    candidates.sort((a, b) => (b.value / Math.max(1, b.energy)) - (a.value / Math.max(1, a.energy)) ||
      a.id.localeCompare(b.id));
    const m = candidates[0];
    if (!m) { t++; continue; }
    schedule.push({ id: m.id, start: t });
    energy += m.energy;
    data += m.data;
    t += m.duration;
  }
  return { schedule, ...evaluate(s, schedule) };
}

const missions = [
  { id: 'reef', name: 'Coral atlas', target: 'PELAGIC / OCEAN', duration: 2, energy: 4, data: 3, value: 32, windows: [0, 1, 2], kind: 'observe' },
  { id: 'aurora', name: 'Aurora watch', target: 'POLAR / ATMOSPHERE', duration: 1, energy: 3, data: 2, value: 24, windows: [0, 1, 4], kind: 'observe' },
  { id: 'relay', name: 'Relay Alpha', target: 'GROUND / DOWNLINK', duration: 1, energy: 1, data: -3, value: 9, windows: [2, 3, 5], kind: 'downlink' },
  { id: 'storm', name: 'Storm chaser', target: 'EQUATOR / WEATHER', duration: 2, energy: 5, data: 4, value: 45, windows: [3, 4, 5], kind: 'observe' },
  { id: 'city', name: 'Night lights', target: 'URBAN / MAPPING', duration: 1, energy: 2, data: 2, value: 17, windows: [1, 5, 6], kind: 'observe' },
  { id: 'delta', name: 'Relay Delta', target: 'GROUND / DOWNLINK', duration: 1, energy: 1, data: -2, value: 7, windows: [4, 6, 7], kind: 'downlink' },
  { id: 'ice', name: 'Ice frontier', target: 'CRYOSPHERE / SURVEY', duration: 1, energy: 3, data: 3, value: 26, windows: [0, 6, 7], kind: 'observe' }
];

export function createScenario(mode = 'balanced', seed = 1) {
  if (!['balanced', 'power', 'storage'].includes(mode) || !Number.isSafeInteger(seed) || seed < 1) {
    throw new TypeError('Unknown scenario or invalid seed.');
  }
  let state = seed >>> 0;
  const random = () => { state = (Math.imul(state, 1664525) + 1013904223) >>> 0; return state / 4294967296; };
  return {
    slots: 8, energy: mode === 'power' ? 11 : 16, storage: mode === 'storage' ? 4 : 6,
    missions: missions.map(m => ({
      ...m, windows: [...m.windows],
      value: seed === 1 ? m.value : m.value + Math.floor(random() * 15) - 7
    }))
  };
}
