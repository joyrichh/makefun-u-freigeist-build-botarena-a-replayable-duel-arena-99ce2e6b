// Replay + JSON export/import of a full duel log. Import re-runs the duel from
// seed + bots and refuses the file unless the recomputed hash matches, so an
// imported log is proven identical to the duel it claims to be.
import { hashDuelLog, runDuel } from './engine.js';

export function replayFromSeed(botAId, botBId, seed) {
  return runDuel(botAId, botBId, seed);
}

export function exportDuelLog(duel) {
  return JSON.stringify({
    format: 'botarena-duel-log', version: 1,
    seed: duel.seed, botA: duel.botA, botB: duel.botB, hash: duel.hash,
    log: duel.log,
  }, null, 2);
}

export function importDuelLog(json) {
  let data;
  try { data = JSON.parse(json); } catch { throw new Error('import failed: not valid JSON'); }
  if (!data || data.format !== 'botarena-duel-log') throw new Error('import failed: not a BotArena duel log');
  if (!data.log || hashDuelLog(data.log) !== data.hash) {
    throw new Error('import failed: log hash mismatch — file was altered');
  }
  const duel = runDuel(data.botA, data.botB, data.seed);
  if (duel.hash !== data.hash) {
    throw new Error('import failed: replaying seed+bots does not reproduce this hash');
  }
  return duel;
}

// Flatten both legs into one 60-step timeline for arena playback / replay.
export function duelSteps(duel) {
  return duel.legs.flatMap((leg) => leg.rows.map((row) => ({ leg, row })));
}
