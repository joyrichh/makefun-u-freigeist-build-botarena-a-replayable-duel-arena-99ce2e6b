// BotArena reference bots. A bot is a plain object { id, name, tagline, color, bid(state) }.
// bid(state) returns an integer bid in points, or null to pass. Visible state:
//   { order:{index,size,ceiling}, size, ceiling, cost, capacityLeft,
//     opponentCapacityLeft, ordersLeft, leg, seat, seed, orderIndex, history }
// Every bot here is deterministic: no unseeded randomness, no clock. Zufall-fix derives
// its pseudo-random bid from (seed, leg, orderIndex, seat) with mulberry32.

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function affordable(s) { return s.capacityLeft >= s.size && s.ceiling > s.cost; }
function clampBid(s, bid) {
  if (!affordable(s)) return null;
  const b = Math.round(bid);
  if (b <= s.cost) return s.cost + 1 <= s.ceiling ? s.cost + 1 : null;
  return Math.min(b, s.ceiling);
}

// Sprint: bids barely above cost to win volume; profit is thin but frequent.
const sprint = {
  id: 'sprint', name: 'Sprint', color: '#ffb02e',
  tagline: 'Bids cost+2 — wins volume, thin profit',
  bid(s) { return affordable(s) && s.size <= 3 ? clampBid(s, s.cost + 2) : null; },
};

// Marge: bids for margin — only plays when the ceiling leaves real headroom,
// and prices at cost + 65% of that headroom.
const marge = {
  id: 'marge', name: 'Marge', color: '#2ee6c8',
  tagline: 'Margin hunter — passes thin orders',
  bid(s) {
    const headroom = s.ceiling - s.cost;
    if (!affordable(s) || headroom < 5 || headroom / s.size < 1.4) return null;
    return clampBid(s, s.cost + Math.ceil(headroom * 0.78));
  },
};

// Taktik: adapts to capacity vs orders left. v1 keeps a big reserve and prices
// high; v2 spends earlier and prices lower to actually win the orders it wants.
function makeTaktik(version) {
  const p = version === 1
    ? { reserve: 6, share: 0.6, lateShare: 0.4, density: 1.3 }
    : { reserve: 7, share: 0.66, lateShare: 0.28, density: 1.5 };
  return {
    id: `taktik-v${version}`, name: `Taktik v${version}`, color: version === 1 ? '#8ab4ff' : '#4d7cff',
    tagline: version === 1 ? 'Eager: low prices, burns capacity early' : 'Selective: density-aware, reserves capacity',
    bid(s) {
      if (!affordable(s)) return null;
      const headroom = s.ceiling - s.cost;
      const late = s.ordersLeft <= 6;
      // Conserve capacity while plenty of orders remain, unless the order is rich.
      if (!late && s.capacityLeft - s.size < p.reserve && headroom < 7) return null;
      if (headroom < 2 || (!late && headroom / s.size < p.density)) return null;
      const share = late ? p.lateShare : p.share;
      return clampBid(s, s.cost + Math.max(1, Math.ceil(headroom * share)));
    },
  };
}
const taktikV1 = makeTaktik(1);
const taktikV2 = makeTaktik(2);

// Zufall-fix: seeded pseudo-random bid in (cost, ceiling]; same seed, same bids.
const zufallFix = {
  id: 'zufall-fix', name: 'Zufall-fix', color: '#ff6b9d',
  tagline: 'Seeded pseudo-random — chaotic but replayable',
  bid(s) {
    if (!affordable(s)) return null;
    const mix = (s.seed * 2654435761) ^ (s.leg * 40503) ^ (s.orderIndex * 65599) ^ (s.seat === 'A' ? 0x9e37 : 0x51f7);
    const r = mulberry32(mix >>> 0)();
    if ((s.ceiling - s.cost) / s.size < 1 && r < 0.6) return null;
    return clampBid(s, s.cost + Math.max(1, Math.ceil((s.ceiling - s.cost) * (0.35 + r * 0.6))));
  },
};

// Sniper: only fires on rich orders (high ceiling per capacity unit), priced mid.
const sniper = {
  id: 'sniper', name: 'Sniper', color: '#c792ff',
  tagline: 'Waits for rich orders, then strikes',
  bid(s) {
    if (!affordable(s)) return null;
    const perUnit = s.ceiling / s.size;
    if (perUnit < 7.0 && s.ordersLeft > 5) return null;
    return clampBid(s, s.cost + Math.ceil((s.ceiling - s.cost) * 0.72));
  },
};

// Wall: defensive — mostly passes while the opponent is flush, bids low once the
// opponent is capacity-poor or the leg is nearly over.
const wall = {
  id: 'wall', name: 'Wall', color: '#9ee86e',
  tagline: 'Defensive — strikes when you are spent',
  bid(s) {
    if (!affordable(s)) return null;
    const opponentSpent = s.opponentCapacityLeft < 8;
    const late = s.ordersLeft <= 8;
    if (!opponentSpent && !late) return null;
    return s.size <= 4 ? clampBid(s, s.cost + 3) : null;
  },
};

export const BOTS = [sprint, marge, taktikV2, zufallFix, sniper, wall];
export const ALL_BOTS = [...BOTS, taktikV1];
export function getBot(id) {
  const bot = ALL_BOTS.find((b) => b.id === id) || BOTS.find((b) => b.name === id);
  if (!bot) throw new Error(`unknown bot: ${id}`);
  return bot;
}
export function resolveBot(botOrId) {
  return typeof botOrId === 'string' ? getBot(botOrId) : botOrId;
}
