// BotArena engine — one deterministic core behind every screen.
// Rules: 30 orders per leg, size 1-5, ceiling 8-28 pts, 24 capacity per bot per
// leg, cost 3 pts/unit. A bid is valid iff it is an integer above cost, at or
// below the ceiling, and the bot has capacity for the order. Lowest valid bid
// wins; ties go to Seat A (fixed seat priority). Winner spends capacity and
// earns bid - cost. The same 30 orders are played twice with seats swapped.
import { BOTS, getBot, mulberry32, resolveBot } from './bots.js';

export const ORDERS_PER_LEG = 30;
export const START_CAPACITY = 24;
export const COST_PER_UNIT = 3;
export const LEADERBOARD_SEEDS = [11, 42, 97];

// runDuel(botA, botB, seed): play both legs and return the full duel log.
// Leg 1 seats botA in Seat A; leg 2 swaps seats over the identical orders.
export function runDuel(botAInput, botBInput, seedInput) {
  const botA = resolveBot(botAInput);
  const botB = resolveBot(botBInput);
  const seed = normalizeSeed(seedInput);
  const orders = generateOrders(seed);
  const legs = [
    playLeg(botA, botB, orders, seed, 1),
    playLeg(botB, botA, orders, seed, 2),
  ];
  const totals = {
    [botA.id]: legs[0].scores.A + legs[1].scores.B,
    [botB.id]: legs[0].scores.B + legs[1].scores.A,
  };
  const winner = totals[botA.id] === totals[botB.id] ? null
    : (totals[botA.id] > totals[botB.id] ? botA.id : botB.id);
  const log = {
    seed, botA: botA.id, botB: botB.id, orders,
    legs: legs.map((l) => ({ leg: l.leg, seatA: l.seatA, seatB: l.seatB, scores: l.scores, rows: l.rows })),
    totals, winner,
  };
  return {
    seed, botA: botA.id, botB: botB.id,
    botAName: botA.name, botBName: botB.name,
    orders, legs, totals, winner, log, hash: hashDuelLog(log),
  };
}

// validateBid(bid, order, capacityLeft): { valid, reason } — every rejection
// carries the exact reason the UI shows next to the bid chip.
export function validateBid(bid, order, capacityLeft) {
  const cost = COST_PER_UNIT * order.size;
  if (bid === null || bid === undefined) return { valid: false, reason: 'pass' };
  if (!Number.isInteger(bid)) return { valid: false, reason: `invalid: bid ${bid} is not an integer` };
  if (capacityLeft < order.size) return { valid: false, reason: `invalid: capacity ${capacityLeft} < size ${order.size}` };
  if (bid <= cost) return { valid: false, reason: `invalid: bid ${bid} ≤ cost ${cost}` };
  if (bid > order.ceiling) return { valid: false, reason: `invalid: bid ${bid} > ceiling ${order.ceiling}` };
  return { valid: true, reason: 'valid' };
}

// hashDuelLog(log): FNV-1a over the canonical JSON of the log, 8 hex chars.
// Recomputed live in the UI; the replay screen shows it next to the seed.
export function hashDuelLog(log) {
  const text = canonical(log);
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).toUpperCase().padStart(8, '0');
}

// explainOrder(row, nameA, nameB): the one-line "why" under every order.
export function explainOrder(row, nameA, nameB) {
  const names = { A: nameA, B: nameB };
  const bids = { A: row.bidA, B: row.bidB };
  if (!row.winnerSeat) {
    return `Unfilled — no valid bid (Seat A: ${row.reasonA}; Seat B: ${row.reasonB}). Nobody scores.`;
  }
  const w = row.winnerSeat;
  const l = w === 'A' ? 'B' : 'A';
  const profit = `${bids[w]}−${row.cost}=${row.profit}`;
  if (row.validA && row.validB && row.bidA === row.bidB) {
    return `Tie ${row.bidA}=${row.bidB} → Seat A wins (fixed seat priority). ${names[w]} profit ${profit}, capacity −${row.size}.`;
  }
  if (!row[`valid${l}`]) {
    return `${names[w]} won unopposed: bid ${bids[w]} valid, ${names[l]} ${row[`reason${l}`]}. Profit ${profit}.`;
  }
  return `${names[w]} won: ${bids[w]} < ${bids[l]} (lowest valid bid), profit ${profit}, capacity −${row.size}.`;
}

export function normalizeSeed(seed) {
  const n = Math.trunc(Number(seed));
  return Number.isFinite(n) ? ((n % 1000000000) + 1000000000) % 1000000000 : 42;
}

// generateOrders(seed): 30 orders, size 1-5, ceiling 8-28. Ceiling is cost plus
// 1-13 pts of headroom (clamped to 8-28), so most orders are biddable and a
// few are tight enough that margin bots pass.
export function generateOrders(seedInput) {
  const rng = mulberry32(normalizeSeed(seedInput) ^ 0xB07A);
  const orders = [];
  for (let i = 0; i < ORDERS_PER_LEG; i++) {
    const size = 1 + Math.floor(rng() * 5);
    const cost = COST_PER_UNIT * size;
    const headroom = 1 + Math.floor(rng() * 13);
    const ceiling = Math.max(8, Math.min(28, cost + headroom));
    orders.push({ index: i + 1, size, ceiling });
  }
  return orders;
}

function playLeg(seatABot, seatBBot, orders, seed, leg) {
  let capA = START_CAPACITY;
  let capB = START_CAPACITY;
  let scoreA = 0;
  let scoreB = 0;
  const rows = [];
  const history = [];
  for (let i = 0; i < orders.length; i++) {
    const order = orders[i];
    const cost = COST_PER_UNIT * order.size;
    const base = {
      order, size: order.size, ceiling: order.ceiling, cost,
      ordersLeft: orders.length - i, leg, seed, orderIndex: i, history,
    };
    const bidA = seatABot.bid({ ...base, seat: 'A', capacityLeft: capA, opponentCapacityLeft: capB });
    const bidB = seatBBot.bid({ ...base, seat: 'B', capacityLeft: capB, opponentCapacityLeft: capA });
    const vA = validateBid(bidA, order, capA);
    const vB = validateBid(bidB, order, capB);
    let winnerSeat = null;
    if (vA.valid && vB.valid) winnerSeat = bidA <= bidB ? 'A' : 'B'; // tie -> Seat A
    else if (vA.valid) winnerSeat = 'A';
    else if (vB.valid) winnerSeat = 'B';
    let profit = 0;
    if (winnerSeat === 'A') { profit = bidA - cost; capA -= order.size; scoreA += profit; }
    if (winnerSeat === 'B') { profit = bidB - cost; capB -= order.size; scoreB += profit; }
    const row = {
      leg, index: order.index, size: order.size, ceiling: order.ceiling, cost,
      seatA: seatABot.id, seatB: seatBBot.id,
      bidA: bidA ?? null, bidB: bidB ?? null,
      validA: vA.valid, validB: vB.valid, reasonA: vA.reason, reasonB: vB.reason,
      winnerSeat,
      winnerBot: winnerSeat === 'A' ? seatABot.id : winnerSeat === 'B' ? seatBBot.id : null,
      profit, capacityA: capA, capacityB: capB, scoreA, scoreB,
    };
    row.why = explainOrder(row, seatABot.name, seatBBot.name);
    rows.push(row);
    history.push(row);
  }
  return {
    leg, seatA: seatABot.id, seatB: seatBBot.id,
    seatAName: seatABot.name, seatBName: seatBBot.name,
    rows, scores: { A: scoreA, B: scoreB },
    capacityAfter: { A: capA, B: capB },
  };
}

function canonical(value) {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.keys(value).sort().map((k) => `${JSON.stringify(k)}:${canonical(value[k])}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

// roundRobin(botIds, seeds): every pair in both seat orders, per seed.
// League points 3/1/0, average duel score, and a head-to-head matrix.
export function roundRobin(botIds = BOTS.map((b) => b.id), seeds = LEADERBOARD_SEEDS) {
  const table = {};
  const matrix = {};
  for (const id of botIds) {
    table[id] = { id, name: getBot(id).name, played: 0, w: 0, d: 0, l: 0, pts: 0, totalScore: 0, avgScore: 0 };
    matrix[id] = {};
    for (const opp of botIds) if (opp !== id) matrix[id][opp] = { w: 0, d: 0, l: 0, diff: 0, played: 0 };
  }
  let duels = 0;
  for (const a of botIds) for (const b of botIds) {
    if (a === b) continue;
    for (const seed of seeds) {
      const duel = runDuel(a, b, seed);
      duels++;
      for (const [me, opp] of [[a, b], [b, a]]) {
        const t = table[me];
        t.played++;
        t.totalScore += duel.totals[me];
        const cell = matrix[me][opp];
        cell.played++;
        cell.diff += duel.totals[me] - duel.totals[opp];
        if (duel.winner === me) { t.w++; t.pts += 3; cell.w++; }
        else if (duel.winner === null) { t.d++; t.pts += 1; cell.d++; }
        else { t.l++; cell.l++; }
      }
    }
  }
  for (const id of botIds) table[id].avgScore = table[id].played ? table[id].totalScore / table[id].played : 0;
  const ranking = botIds.map((id) => table[id])
    .sort((x, y) => y.pts - x.pts || y.avgScore - x.avgScore || x.name.localeCompare(y.name));
  return { seeds, duels, ranking, table, matrix };
}

// compareVersions(xId, yId, opponentIds, seeds): X and Y face the same
// opponents on the same seeds; list every order whose winner/profit changed.
export function compareVersions(xId, yId, opponentIds, seeds = LEADERBOARD_SEEDS) {
  const rows = [];
  const changedOrders = [];
  let xTotal = 0;
  let yTotal = 0;
  for (const opp of opponentIds) {
    for (const seed of seeds) {
      const dx = runDuel(xId, opp, seed);
      const dy = runDuel(yId, opp, seed);
      xTotal += dx.totals[xId];
      yTotal += dy.totals[yId];
      rows.push({
        opponent: opp, opponentName: getBot(opp).name, seed,
        xScore: dx.totals[xId], xOpponentScore: dx.totals[opp], xWon: dx.winner === xId, xDraw: dx.winner === null,
        yScore: dy.totals[yId], yOpponentScore: dy.totals[opp], yWon: dy.winner === yId, yDraw: dy.winner === null,
        delta: dy.totals[yId] - dx.totals[xId],
      });
      for (let leg = 0; leg < 2; leg++) {
        for (let i = 0; i < ORDERS_PER_LEG; i++) {
          const rx = dx.legs[leg].rows[i];
          const ry = dy.legs[leg].rows[i];
          // Compare from the version's perspective: did "my bot" win, and profit?
          const xMine = rx.winnerBot === xId;
          const yMine = ry.winnerBot === yId;
          const xProfit = xMine ? rx.profit : 0;
          const yProfit = yMine ? ry.profit : 0;
          if (xMine !== yMine || xProfit !== yProfit) {
            changedOrders.push({
              opponent: opp, opponentName: getBot(opp).name, seed,
              leg: leg + 1, index: rx.index, size: rx.size, ceiling: rx.ceiling,
              xResult: xMine ? `won +${xProfit}` : (rx.winnerBot ? 'lost' : 'unfilled'),
              yResult: yMine ? `won +${yProfit}` : (ry.winnerBot ? 'lost' : 'unfilled'),
              profitDelta: yProfit - xProfit,
            });
          }
        }
      }
    }
  }
  return {
    xId, yId, xName: getBot(xId).name, yName: getBot(yId).name,
    opponentIds, seeds, rows, changedOrders,
    xTotal, yTotal, delta: yTotal - xTotal,
  };
}
