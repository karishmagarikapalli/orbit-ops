import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluate, optimize, greedy, createScenario, validateScenario } from '../engine.js';

const mission = (id, overrides = {}) => ({
  id, duration: 1, energy: 1, data: 1, value: 5, windows: [0, 1, 2], ...overrides
});
const fixture = missions => ({ slots: 3, energy: 3, storage: 2, missions });

// Independent oracle: Cartesian product of omitted/all starts for each mission.
// It uses its own slot occupancy and completion simulation, not evaluate().
function bruteScore(s) {
  let best = 0;
  function enumerate(i, plan) {
    if (i < s.missions.length) {
      enumerate(i + 1, plan);
      for (const t of s.missions[i].windows) enumerate(i + 1, [...plan, { m: s.missions[i], t }]);
      return;
    }
    if (plan.reduce((sum, e) => sum + e.m.energy, 0) > s.energy) return;
    const occupied = Array(s.slots).fill(false);
    for (const e of plan) {
      for (let t = e.t; t < e.t + e.m.duration; t++) {
        if (occupied[t]) return;
        occupied[t] = true;
      }
    }
    let data = 0;
    for (let t = 0; t < s.slots; t++) {
      for (const e of plan.filter(e => e.t + e.m.duration - 1 === t)) data += e.m.data;
      if (data < 0 || data > s.storage) return;
    }
    best = Math.max(best, plan.reduce((sum, e) => sum + e.m.value, 0));
  }
  enumerate(0, []);
  return best;
}

test('exact search independently matches exhaustive small fixtures', () => {
  for (let i = 0; i < 32; i++) {
    const s = {
      slots: 4, energy: 2 + i % 5, storage: 1 + i % 4,
      missions: [
        mission('a', { duration: 2, windows: [0, 1, 2], value: 4 + i % 7, data: 2 }),
        mission('b', { windows: [0, 2, 3], energy: 1 + i % 3, value: 3 + i % 5 }),
        mission('link', { windows: [1, 2, 3], data: -2, value: 2 }),
        mission('c', { windows: [1, 3], data: 2, value: 7 })
      ]
    };
    const result = optimize(s);
    assert.equal(result.score, bruteScore(s), `fixture ${i}`);
    const checked = evaluate(s, result.schedule);
    assert.ok(checked.valid);
    assert.equal(checked.score, result.score);
    assert.ok(result.score >= greedy(s).score);
  }
});

test('waiting for a window can outperform immediate greedy reward', () => {
  const s = fixture([
    mission('tempting', { energy: 1, value: 6, windows: [0] }),
    mission('valuable', { energy: 3, value: 17, windows: [1] })
  ]);
  assert.equal(greedy(s).score, 6);
  assert.deepEqual(optimize(s).schedule, [{ id: 'valuable', start: 1 }]);
  assert.equal(optimize(s).score, 17);
});

test('downlink unlocks recorder space; data changes at completion', () => {
  const s = {
    slots: 4, energy: 4, storage: 2,
    missions: [
      mission('a', { windows: [0], duration: 2, data: 2 }),
      mission('link', { windows: [2], data: -2, value: 2 }),
      mission('b', { windows: [3], data: 2 })
    ]
  };
  const result = evaluate(s, optimize(s).schedule);
  assert.equal(result.score, 12);
  assert.deepEqual(result.timeline.map(t => t.data), [0, 2, 0, 2]);
  assert.equal(result.data, 2, 'leftover data is allowed');
});

test('impossible individual constraints produce the feasible empty plan', () => {
  for (const s of [
    { ...fixture([mission('a')]), energy: 0 },
    { ...fixture([mission('a')]), storage: 0 },
    fixture([mission('link', { data: -1 })]),
    fixture([])
  ]) {
    assert.deepEqual(optimize(s).schedule, []);
    assert.equal(optimize(s).score, 0);
    assert.equal(greedy(s).score, 0);
    assert.ok(evaluate(s, []).valid);
  }
});

test('deterministic ties prefer lower energy then lexical schedule key', () => {
  const s = fixture([
    mission('z', { energy: 2, windows: [0], data: 0 }),
    mission('b', { energy: 1, windows: [0], data: 0 }),
    mission('a', { energy: 1, windows: [0], data: 0 })
  ]);
  assert.deepEqual(optimize(s).schedule, [{ id: 'a', start: 0 }]);
  assert.deepEqual(optimize({ ...s, missions: [...s.missions].reverse() }), optimize(s));
  const zero = fixture([mission('a', { value: 0, energy: 0 })]);
  assert.deepEqual(optimize(zero).schedule, []);
});

test('invalid plans explain overlap, windows, duplicates, unknown IDs and horizon', () => {
  const s = fixture([mission('a', { windows: [0] }), mission('b', { windows: [1] })]);
  const cases = [
    [[{ id: 'a', start: 1 }], /outside its start window/],
    [[{ id: 'a', start: 0 }, { id: 'b', start: 0 }], /antenna conflict/],
    [[{ id: 'a', start: 0 }, { id: 'a', start: 0 }], /more than once/],
    [[{ id: 'missing', start: 0 }], /Unknown mission/],
    [[null], /Unknown mission/],
    [[{ id: 'a', start: -1 }], /outside the planning horizon/],
    [[{ id: 'a', start: 0.5 }], /outside the planning horizon/],
    [[{ id: 'a', start: 3 }], /outside the planning horizon/]
  ];
  for (const [plan, reason] of cases) {
    const result = evaluate(s, plan);
    assert.equal(result.valid, false);
    assert.equal(result.score, 0);
    assert.match(result.issues.join(' '), reason);
  }
});

test('invalid resource order and budgets explain failures without awarding score', () => {
  const over = evaluate({ ...fixture([mission('a', { energy: 4, data: 3 })]) }, [{ id: 'a', start: 0 }]);
  assert.match(over.issues.join(' '), /Energy budget exceeded/);
  assert.match(over.issues.join(' '), /recorder overflow/);
  assert.equal(over.score, 0);
  const link = evaluate(fixture([mission('link', { data: -1 })]), [{ id: 'link', start: 0 }]);
  assert.match(link.issues[0], /not enough recorded data/);
});

test('malformed model inputs are rejected consistently', () => {
  const base = fixture([mission('a')]);
  for (const s of [
    null, {}, { ...base, slots: 9 }, { ...base, energy: -1 }, { ...base, storage: NaN },
    { ...base, missions: [...base.missions, ...base.missions] },
    fixture([mission('a', { windows: [3] })]),
    fixture([mission('a', { windows: [] })]),
    fixture([mission('a', { windows: [0, 0] })]),
    fixture([mission('a', { energy: 0.5 })]),
    fixture([mission('a', { duration: 0 })]),
    fixture([mission('a', { value: Infinity })]),
    fixture([mission('a', { data: '1' })]),
    { ...base, energy: Number.MAX_SAFE_INTEGER + 1 },
    fixture([mission('a', { value: Number.MAX_SAFE_INTEGER }), mission('b')]),
    fixture([mission('a', { data: Number.MIN_SAFE_INTEGER }), mission('b')])
  ]) {
    assert.throws(() => validateScenario(s), TypeError);
    assert.throws(() => optimize(s), TypeError);
    assert.throws(() => greedy(s), TypeError);
  }
  assert.throws(() => evaluate(base, null), TypeError);
  assert.throws(() => createScenario('unknown'), TypeError);
  assert.throws(() => createScenario('balanced', -1), TypeError);
});

test('scenario generation and all algorithms are deterministic and do not mutate inputs', () => {
  for (const mode of ['balanced', 'power', 'storage']) {
    for (const seed of [1, 2, 73]) {
      const s = createScenario(mode, seed);
      const before = JSON.stringify(s);
      assert.deepEqual(s, createScenario(mode, seed));
      const exact = optimize(s);
      assert.deepEqual(exact, optimize(s));
      assert.ok(evaluate(s, exact.schedule).valid);
      assert.ok(exact.score >= greedy(s).score);
      assert.equal(JSON.stringify(s), before);
    }
  }
  assert.notDeepEqual(createScenario('balanced', 1), createScenario('balanced', 2));
  assert.equal(optimize(createScenario()).score, 128);
  assert.equal(greedy(createScenario()).score, 104);
});
