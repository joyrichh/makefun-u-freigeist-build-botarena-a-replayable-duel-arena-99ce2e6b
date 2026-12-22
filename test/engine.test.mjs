import assert from 'node:assert/strict';
import test from 'node:test';
import { BOTS } from '../game/src/bots.js';
import {
  compareVersions, generateOrders, hashDuelLog, roundRobin, runDuel, validateBid,
} from '../game/src/engine.js';
import { exportDuelLog, importDuelLog } from '../game/src/replay.js';

const fake = (id, bid) => ({ id, name: id, tagline: '', color: '#fff', bid });

test('determinism: same seed+bots -> identical log and hash', () => {
  const a = runDuel('taktik-v2', 'marge', 2026);
  const b = runDuel('taktik-v2', 'marge', 2026);
  assert.equal(a.hash, b.hash);
  assert.deepEqual(a.log, b.log);
  assert.notEqual(runDuel('taktik-v2', 'marge', 2027).hash, a.hash);
  assert.equal(hashDuelLog(a.log), a.hash);
});

test('structure: 30 orders, 2 legs, same orders, seats swapped, ranges', () => {
  const d = runDuel('sprint', 'sniper', 42);
  assert.equal(d.orders.length, 30);
  assert.equal(d.legs.length, 2);
  for (const leg of d.legs) assert.equal(leg.rows.length, 30);
  assert.equal(d.legs[0].seatA, 'sprint'); assert.equal(d.legs[0].seatB, 'sniper');
  assert.equal(d.legs[1].seatA, 'sniper'); assert.equal(d.legs[1].seatB, 'sprint');
  d.legs[0].rows.forEach((r, i) => {
    assert.equal(r.size, d.legs[1].rows[i].size);
    assert.equal(r.ceiling, d.legs[1].rows[i].ceiling);
  });
  for (const o of generateOrders(9)) {
    assert.ok(o.size >= 1 && o.size <= 5);
    assert.ok(o.ceiling >= 8 && o.ceiling <= 28);
  }
});

test('rules: capacity, profit, totals across many duels', () => {
  for (const seed of [1, 7, 42, 97, 2026]) {
    const d = runDuel('zufall-fix', 'wall', seed);
    for (const leg of d.legs) {
      let capA = 24; let capB = 24; let sA = 0; let sB = 0;
      for (const r of leg.rows) {
        assert.ok(r.capacityA >= 0 && r.capacityB >= 0);
        if (r.winnerSeat === 'A') { capA -= r.size; sA += r.bidA - 3 * r.size; assert.equal(r.profit, r.bidA - r.cost); }
        if (r.winnerSeat === 'B') { capB -= r.size; sB += r.bidB - 3 * r.size; assert.equal(r.profit, r.bidB - r.cost); }
        if (!r.winnerSeat) assert.equal(r.profit, 0);
        assert.equal(r.capacityA, capA); assert.equal(r.capacityB, capB);
        assert.equal(r.scoreA, sA); assert.equal(r.scoreB, sB);
      }
      assert.equal(leg.scores.A, sA); assert.equal(leg.scores.B, sB);
    }
    assert.equal(d.totals[d.botA], d.legs[0].scores.A + d.legs[1].scores.B);
    assert.equal(d.totals[d.botB], d.legs[0].scores.B + d.legs[1].scores.A);
  }
});

test('tie goes to Seat A; equal totals draw', () => {
  const always = (s) => (s.capacityLeft >= s.size && s.cost + 2 <= s.ceiling ? s.cost + 2 : null);
  const d = runDuel(fake('x', always), fake('y', always), 42);
  const ties = d.legs.flatMap((l) => l.rows).filter((r) => r.validA && r.validB && r.bidA === r.bidB);
  assert.ok(ties.length > 0);
  for (const r of ties) { assert.equal(r.winnerSeat, 'A'); assert.match(r.why, /Seat A wins/); }
  const pass = runDuel(fake('x', () => null), fake('y', () => null), 42);
  assert.equal(pass.winner, null);
  assert.deepEqual(pass.totals, { x: 0, y: 0 });
});

test('invalid bids rejected with reasons', () => {
  const order = { index: 1, size: 3, ceiling: 20 }; // cost 9
  assert.match(validateBid(9, order, 24).reason, /≤ cost/);
  assert.match(validateBid(21, order, 24).reason, /> ceiling/);
  assert.match(validateBid(12.5, order, 24).reason, /not an integer/);
  assert.match(validateBid(12, order, 2).reason, /capacity 2 < size 3/);
  assert.equal(validateBid(null, order, 24).reason, 'pass');
  assert.equal(validateBid(12, order, 24).valid, true);
  const d = runDuel(fake('bad', () => 999), fake('ok', (s) => s.cost + 1), 42);
  for (const r of d.legs[0].rows) assert.equal(r.validA, false);
});

test('leaderboard consistency', () => {
  const lb = roundRobin();
  assert.equal(lb.duels, 90);
  for (const r of lb.ranking) {
    assert.equal(r.w + r.d + r.l, r.played);
    assert.equal(r.pts, 3 * r.w + r.d);
    assert.ok(Math.abs(r.avgScore - r.totalScore / r.played) < 1e-9);
  }
  for (const a of Object.keys(lb.matrix)) {
    for (const b of Object.keys(lb.matrix[a])) {
      assert.equal(lb.matrix[a][b].w, lb.matrix[b][a].l);
      assert.equal(lb.matrix[a][b].diff, -lb.matrix[b][a].diff);
    }
  }
});

test('export/import round-trip and tamper refusal', () => {
  const d = runDuel('marge', 'sniper', 97);
  const back = importDuelLog(exportDuelLog(d));
  assert.equal(back.hash, d.hash);
  assert.deepEqual(back.log, d.log);
  const tampered = JSON.parse(exportDuelLog(d));
  tampered.log.totals.marge += 1;
  assert.throws(() => importDuelLog(JSON.stringify(tampered)), /hash mismatch/);
  assert.throws(() => importDuelLog('nope'), /not valid JSON/);
});

test('all six bots deterministic, valid-or-pass', () => {
  assert.equal(BOTS.length, 6);
  for (const bot of BOTS) {
    for (const seed of [3, 42, 2026]) {
      const d1 = runDuel(bot.id, 'marge', seed);
      const d2 = runDuel(bot.id, 'marge', seed);
      assert.equal(d1.hash, d2.hash);
      for (const leg of d1.legs) for (const r of leg.rows) {
        const mine = leg.seatA === bot.id
          ? { bid: r.bidA, valid: r.validA } : { bid: r.bidB, valid: r.validB };
        assert.ok(mine.bid === null || mine.valid, `${bot.id} invalid bid ${mine.bid}`);
      }
    }
  }
});

test('version compare: same opponents/seeds, changed orders listed', () => {
  const c = compareVersions('taktik-v1', 'taktik-v2', ['sprint', 'marge', 'sniper']);
  assert.equal(c.rows.length, 9);
  assert.equal(c.delta, c.yTotal - c.xTotal);
  assert.ok(c.changedOrders.length > 0);
  for (const ch of c.changedOrders) {
    assert.ok(ch.leg === 1 || ch.leg === 2);
    assert.ok(ch.index >= 1 && ch.index <= 30);
  }
});
