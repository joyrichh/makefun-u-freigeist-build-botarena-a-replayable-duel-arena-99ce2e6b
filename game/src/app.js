// BotArena UI — five screens over one deterministic engine (engine.js).
// URL presets for screenshots: ?shot=arena|replay|leaderboard|compare&seed=N&step=K
import { ALL_BOTS, BOTS, getBot } from './bots.js';
import { LEADERBOARD_SEEDS, compareVersions, roundRobin, runDuel } from './engine.js';
import { duelSteps, exportDuelLog, importDuelLog, replayFromSeed } from './replay.js';

const $ = (sel, el = document) => el.querySelector(sel);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const params = new URLSearchParams(location.search);

const state = {
  screen: 'arena',
  arena: { a: 'taktik-v2', b: 'marge', seed: 2026, step: 13, playing: false, timer: null, duel: null },
  replay: { a: 'taktik-v2', b: 'marge', seed: 2026, step: 37, duel: null, imported: null },
  compare: { x: 'taktik-v1', y: 'taktik-v2' },
};
state.arena.duel = runDuel(state.arena.a, state.arena.b, state.arena.seed);
state.replay.duel = replayFromSeed(state.replay.a, state.replay.b, state.replay.seed);

function botOptions(selected, includeV1 = false) {
  return (includeV1 ? ALL_BOTS : BOTS)
    .map((b) => `<option value="${b.id}"${b.id === selected ? ' selected' : ''}>${esc(b.name)}</option>`).join('');
}

function seedHashBanner(duel, progress) {
  return `<div class="seedhash">
    <span><span class="lab">SEED</span> <span class="val">${duel.seed}</span></span>
    <span><span class="lab">LOG HASH</span> <span class="val">${duel.hash}</span></span>
    <span class="progress">${esc(progress)}</span></div>`;
}

function botCard(duel, leg, row, seat) {
  const bot = getBot(seat === 'A' ? leg.seatA : leg.seatB);
  const cap = seat === 'A' ? row.capacityA : row.capacityB;
  const legScore = seat === 'A' ? row.scoreA : row.scoreB;
  const otherLeg = duel.legs[leg.leg === 1 ? 1 : 0];
  const otherScore = otherLeg.seatA === bot.id ? otherLeg.scores.A : otherLeg.scores.B;
  const totalSoFar = leg.leg === 1 ? legScore : otherScore + legScore;
  return `<div class="botcard${row.winnerSeat === seat ? ' winner' : ''}" style="--c:${bot.color}">
    <div class="seat">SEAT ${seat}${seat === 'A' ? ' · WINS TIES' : ''}</div>
    <div class="name">${esc(bot.name)}</div><div class="tag">${esc(bot.tagline)}</div>
    <div class="nums"><span>capacity left<b>${cap} / 24</b></span>
    <span>leg score<b>${legScore}</b></span><span>total so far<b>${totalSoFar}</b></span></div>
    <div class="capbar"><i style="width:${(cap / 24) * 100}%"></i></div></div>`;
}

function orderCard(leg, row) {
  const chip = (seat) => {
    const bot = getBot(seat === 'A' ? leg.seatA : leg.seatB);
    const bid = seat === 'A' ? row.bidA : row.bidB;
    const valid = seat === 'A' ? row.validA : row.validB;
    const reason = seat === 'A' ? row.reasonA : row.reasonB;
    const cls = row.winnerSeat === seat ? 'win' : (row.winnerSeat ? 'lose' : '');
    return `<div class="bidchip ${cls}"><div class="who">SEAT ${seat} · ${esc(bot.name)}</div>
      <div class="amt">${bid === null ? 'PASS' : bid}</div>
      <div class="reason">${valid ? (row.winnerSeat === seat ? `✓ wins · profit +${row.profit}` : 'valid bid') : esc(reason)}</div></div>`;
  };
  return `<div class="ordercard">
    <div class="otitle">LEG ${leg.leg} · ORDER ${row.index} / 30 — SEALED BIDS REVEALED</div>
    <div class="ofacts"><div>size<b>${row.size} units</b></div>
      <div>price ceiling<b>${row.ceiling} pts</b></div>
      <div>cost floor (3×${row.size})<b>${row.cost} pts</b></div></div>
    <div class="bids">${chip('A')}<div class="vs">VS</div>${chip('B')}</div>
    <div class="why">${esc(row.why)}</div></div>`;
}

function legPanels(duel, currentLeg, stepInLeg) {
  return `<div class="legs">${duel.legs.map((leg) => {
    const done = leg.leg < currentLeg;
    const live = leg.leg === currentLeg;
    const row = leg.rows[Math.min(stepInLeg, 30) - 1];
    const a = done || live ? (done ? leg.scores.A : row.scoreA) : 0;
    const b = done || live ? (done ? leg.scores.B : row.scoreB) : 0;
    return `<div class="legpanel"><span><b>Leg ${leg.leg}</b>
      ${leg.leg === 2 ? '<span class="swap">SEATS SWAPPED</span>' : '<span class="swap">SAME 30 ORDERS</span>'}<br>
      Seat A ${esc(leg.seatAName)} · Seat B ${esc(leg.seatBName)}</span>
      <span><b>${a} — ${b}</b>${done ? ' final' : live ? ' live' : ' pending'}</span></div>`;
  }).join('')}</div>`;
}

function rowsTable(duel, uptoStep, legFilter = null, windowRows = 7) {
  const steps = duelSteps(duel);
  let list = steps.map((s, i) => ({ ...s, step: i + 1 }));
  if (legFilter) list = list.filter((s) => s.leg.leg === legFilter);
  else list = list.filter((s) => s.step <= uptoStep).slice(-windowRows);
  const body = list.map(({ leg, row, step }) => `<tr class="${step === uptoStep ? 'current' : step > uptoStep ? 'future' : ''}">
    <td>L${leg.leg} #${row.index}</td><td>${row.size}u · ceil ${row.ceiling} · cost ${row.cost}</td>
    <td>${esc(leg.seatAName)}: <b>${row.bidA ?? 'pass'}</b></td>
    <td>${esc(leg.seatBName)}: <b>${row.bidB ?? 'pass'}</b></td>
    <td class="win-cell">${row.winnerBot ? `${esc(getBot(row.winnerBot).name)} +${row.profit}` : 'unfilled'}</td>
    <td>cap ${row.capacityA}/${row.capacityB}</td><td>${esc(row.why)}</td></tr>`).join('');
  return `<table><thead><tr><th>order</th><th>size · ceiling · cost</th><th>Seat A bid</th><th>Seat B bid</th>
    <th>winner</th><th>capacity A/B</th><th>why</th></tr></thead><tbody>${body}</tbody></table>`;
}

function duelView(duel, step) {
  const steps = duelSteps(duel);
  const clamped = Math.max(1, Math.min(60, step));
  const { leg, row } = steps[clamped - 1];
  return { leg, row, step: clamped };
}

/* ---------------- Arena ---------------- */
function renderArena() {
  const s = state.arena;
  const { leg, row, step } = duelView(s.duel, s.step);
  $('#app').innerHTML = `
  <div class="controls">
    <label>Bot A <select id="a-bot">${botOptions(s.a, true)}</select></label>
    <label>Bot B <select id="b-bot">${botOptions(s.b, true)}</select></label>
    <label>Seed <input id="a-seed" type="number" value="${s.seed}" style="width:110px"></label>
    <button class="btn primary" id="a-new">New duel</button>
    <button class="btn" id="a-back">◀ Step</button>
    <button class="btn primary" id="a-play">${s.playing ? '❚❚ Pause' : '▶ Play'}</button>
    <button class="btn" id="a-fwd">Step ▶</button>
    <button class="btn" id="a-reset">Reset</button>
    ${step >= 60 ? `<span class="pill">Final: ${esc(s.duel.botAName)} ${s.duel.totals[s.duel.botA]} — ${s.duel.totals[s.duel.botB]} ${esc(s.duel.botBName)}${s.duel.winner ? ` · ${esc(getBot(s.duel.winner).name)} wins` : ' · draw'}</span>` : ''}
  </div>
  ${seedHashBanner(s.duel, `Leg ${leg.leg} · Order ${row.index}/30 · step ${step}/60`)}
  <div class="duelgrid">${botCard(s.duel, leg, row, 'A')}${orderCard(leg, row)}${botCard(s.duel, leg, row, 'B')}</div>
  ${legPanels(s.duel, leg.leg, row.index)}
  ${rowsTable(s.duel, step)}`;
  const stop = () => { s.playing = false; clearInterval(s.timer); };
  $('#a-new').onclick = () => {
    stop();
    s.a = $('#a-bot').value; s.b = $('#b-bot').value; s.seed = Number($('#a-seed').value) || 0;
    s.duel = runDuel(s.a, s.b, s.seed); s.step = 1; renderArena();
  };
  $('#a-back').onclick = () => { stop(); s.step = Math.max(1, s.step - 1); renderArena(); };
  $('#a-fwd').onclick = () => { stop(); s.step = Math.min(60, s.step + 1); renderArena(); };
  $('#a-reset').onclick = () => { stop(); s.step = 1; renderArena(); };
  $('#a-play').onclick = () => {
    if (s.playing) { stop(); renderArena(); return; }
    if (s.step >= 60) s.step = 1;
    s.playing = true; renderArena();
    s.timer = setInterval(() => {
      if (s.step >= 60) { stop(); renderArena(); return; }
      s.step++; renderArena();
    }, 750);
  };
}

/* ---------------- Replay ---------------- */
function renderReplay(msg = '') {
  const s = state.replay;
  const { leg, row, step } = duelView(s.duel, s.step);
  $('#app').innerHTML = `
  <div class="controls">
    <label>Bot A <select id="r-a">${botOptions(s.a, true)}</select></label>
    <label>Bot B <select id="r-b">${botOptions(s.b, true)}</select></label>
    <label>Seed <input id="r-seed" type="number" value="${s.seed}" style="width:110px"></label>
    <button class="btn primary" id="r-open">Open replay from seed</button>
    <button class="btn" id="r-prev">◀ Prev order</button>
    <input type="range" id="r-range" min="1" max="60" value="${step}" aria-label="Order step">
    <button class="btn" id="r-next">Next order ▶</button>
    <span class="pill">${msg || `Final: ${esc(s.duel.botAName)} ${s.duel.totals[s.duel.botA]} — ${s.duel.totals[s.duel.botB]} ${esc(s.duel.botBName)}${s.duel.winner ? ` · ${esc(getBot(s.duel.winner).name)} wins` : ' · draw'}`}</span>
  </div>
  ${seedHashBanner(s.duel, `Replay · Leg ${leg.leg} · Order ${row.index}/30`)}
  <div class="duelgrid">${botCard(s.duel, leg, row, 'A')}${orderCard(leg, row)}${botCard(s.duel, leg, row, 'B')}</div>
  ${legPanels(s.duel, leg.leg, row.index)}
  <div class="scrollbox">${rowsTable(s.duel, step, leg.leg)}</div>`;
  $('#r-open').onclick = () => {
    s.a = $('#r-a').value; s.b = $('#r-b').value; s.seed = Number($('#r-seed').value) || 0;
    s.duel = replayFromSeed(s.a, s.b, s.seed); s.step = 1;
    renderReplay(`Replay rebuilt from seed ${s.duel.seed} — hash ${s.duel.hash} recomputed live`);
  };
  $('#r-prev').onclick = () => { s.step = Math.max(1, s.step - 1); renderReplay(); };
  $('#r-next').onclick = () => { s.step = Math.min(60, s.step + 1); renderReplay(); };
  $('#r-range').oninput = (e) => { s.step = Number(e.target.value); renderReplay(); };
  const box = $('.scrollbox'); const cur = $('.scrollbox tr.current');
  if (box && cur) box.scrollTop = Math.max(0, cur.offsetTop - box.clientHeight / 2);
}

/* ---------------- Leaderboard ---------------- */
function renderLeaderboard() {
  const lb = roundRobin();
  const ids = lb.ranking.map((r) => r.id);
  const table = `<table><thead><tr><th>#</th><th>bot</th><th>played</th><th>W</th><th>D</th><th>L</th>
    <th>league pts (3/1/0)</th><th>avg score</th><th>total score</th></tr></thead><tbody>
    ${lb.ranking.map((r, i) => `<tr><td>${i + 1}</td>
      <td><b style="color:${getBot(r.id).color}">${esc(r.name)}</b><br><small>${esc(getBot(r.id).tagline)}</small></td>
      <td>${r.played}</td><td>${r.w}</td><td>${r.d}</td><td>${r.l}</td>
      <td><b>${r.pts}</b></td><td>${r.avgScore.toFixed(1)}</td><td>${r.totalScore}</td></tr>`).join('')}
    </tbody></table>`;
  const matrix = `<table class="matrix"><thead><tr><th>vs →</th>${ids.map((id) => `<th>${esc(getBot(id).name)}</th>`).join('')}</tr></thead>
    <tbody>${ids.map((a) => `<tr><th>${esc(getBot(a).name)}</th>${ids.map((b) => {
      if (a === b) return '<td class="zero">—</td>';
      const c = lb.matrix[a][b];
      return `<td class="${c.diff > 0 ? 'pos' : c.diff < 0 ? 'neg' : 'zero'}">${c.w}W ${c.d}D ${c.l}L<br>${c.diff > 0 ? '+' : ''}${c.diff}</td>`;
    }).join('')}</tr>`).join('')}</tbody></table>`;
  $('#app').innerHTML = `<div class="bigtitle">Leaderboard — round-robin, both seat orders</div>
    <p class="sub">Every pair plays both seat orders on seeds ${LEADERBOARD_SEEDS.join(', ')} — ${lb.duels} duels,
    all from the real engine. Matrix cell = W/D/L and total score difference vs that opponent.</p>
    <div class="grid2"><div>${table}</div><div>${matrix}</div></div>`;
}

/* ---------------- Compare ---------------- */
function renderCompare() {
  const s = state.compare;
  const cmp = compareVersions(s.x, s.y, ['sprint', 'marge', 'sniper']);
  const verdict = (r) => r.delta > 0 ? `${esc(cmp.yName)} +${r.delta}` : r.delta < 0 ? `${esc(cmp.xName)} +${-r.delta}` : 'even';
  const shown = cmp.changedOrders.slice(0, 12);
  $('#app').innerHTML = `
  <div class="controls">
    <label>Version X <select id="c-x">${botOptions(s.x, true)}</select></label>
    <label>Version Y <select id="c-y">${botOptions(s.y, true)}</select></label>
    <button class="btn primary" id="c-run">Run comparison</button>
    <span class="pill">same 3 opponents (Sprint, Marge, Sniper) · same seeds ${LEADERBOARD_SEEDS.join(', ')}</span>
  </div>
  <div class="bigtitle">${esc(cmp.xName)} vs ${esc(cmp.yName)} — identical tasks, measured difference</div>
  <p class="sub">Totals over ${cmp.rows.length} duels: ${esc(cmp.xName)} <b>${cmp.xTotal}</b> ·
    ${esc(cmp.yName)} <b>${cmp.yTotal}</b></p>
  <div class="delta ${cmp.delta >= 0 ? 'pos' : 'neg'}">${cmp.delta >= 0 ? '+' : ''}${cmp.delta} pts for ${esc(cmp.yName)}</div>
  <div class="grid2">
    <table><thead><tr><th>opponent</th><th>seed</th><th>${esc(cmp.xName)}</th><th>${esc(cmp.yName)}</th><th>delta</th></tr></thead>
    <tbody>${cmp.rows.map((r) => `<tr><td>${esc(r.opponentName)}</td><td>${r.seed}</td>
      <td>${r.xScore}–${r.xOpponentScore} ${r.xWon ? 'W' : r.xDraw ? 'D' : 'L'}</td>
      <td>${r.yScore}–${r.yOpponentScore} ${r.yWon ? 'W' : r.yDraw ? 'D' : 'L'}</td>
      <td class="win-cell">${verdict(r)}</td></tr>`).join('')}</tbody></table>
    <div><div class="bigtitle" style="font-size:20px">Changed orders (${cmp.changedOrders.length} of ${cmp.rows.length * 60})</div>
    <table><thead><tr><th>vs</th><th>seed</th><th>order</th><th>${esc(cmp.xName)}</th><th>${esc(cmp.yName)}</th></tr></thead>
    <tbody>${shown.map((c) => `<tr><td>${esc(c.opponentName)}</td><td>${c.seed}</td>
      <td>L${c.leg} #${c.index} (${c.size}u, ceil ${c.ceiling})</td><td>${esc(c.xResult)}</td>
      <td class="win-cell">${esc(c.yResult)}</td></tr>`).join('')}</tbody></table>
    <p class="sub">First ${shown.length} shown — every order where the version's win/profit changed is counted above.</p></div>
  </div>`;
  $('#c-run').onclick = () => { s.x = $('#c-x').value; s.y = $('#c-y').value; renderCompare(); };
}

/* ---------------- Developer ---------------- */
function renderDeveloper(msg = '') {
  const duel = state.arena.duel;
  $('#app').innerHTML = `<div class="bigtitle">Developer — write your own bot</div>
  <p class="sub">A bot is a JavaScript function that receives the visible state and returns an integer bid, or <b>null</b> to pass.
  It must be deterministic: derive any randomness from <b>state.seed</b>.</p>
  <div class="grid2">
    <div><pre>// game/src/bots.js — add yours to BOTS
export const myBot = {
  id: 'my-bot', name: 'MyBot',
  tagline: 'Prices at cost + 3',
  color: '#ffffff',
  bid(state) {
    // state: { order:{index,size,ceiling},
    //   size, ceiling, cost, capacityLeft,
    //   opponentCapacityLeft, ordersLeft,
    //   leg, seat, seed, orderIndex, history }
    if (state.capacityLeft &lt; state.size) return null;
    const bid = state.cost + 3;
    return bid &lt;= state.ceiling ? bid : null;
  },
};</pre>
    <table><thead><tr><th>state field</th><th>meaning</th></tr></thead><tbody>
      <tr><td>size / ceiling / cost</td><td>order units, max price, 3×size floor</td></tr>
      <tr><td>capacityLeft</td><td>your remaining capacity this leg (starts 24)</td></tr>
      <tr><td>opponentCapacityLeft</td><td>opponent remaining capacity</td></tr>
      <tr><td>ordersLeft / leg / seat</td><td>orders incl. current, leg 1–2, your seat A/B</td></tr>
      <tr><td>seed / orderIndex / history</td><td>duel seed, 0-based order, past rows this leg</td></tr>
    </tbody></table>
    <p class="sub">Valid bid: integer, &gt; cost, ≤ ceiling, capacity ≥ size. Lowest valid wins, tie → Seat A.</p></div>
    <div>
      <div class="controls"><button class="btn primary" id="d-export">Export arena duel log (JSON)</button>
      <button class="btn" id="d-download">Download</button>
      <button class="btn" id="d-import">Import + verify hash</button></div>
      <textarea id="d-json" placeholder="Exported duel log JSON appears here — or paste one and import it. Import replays seed+bots and refuses altered logs."></textarea>
      <p class="sub" id="d-msg">${esc(msg)}</p>
    </div>
  </div>`;
  $('#d-export').onclick = () => {
    $('#d-json').value = exportDuelLog(duel);
    $('#d-msg').textContent = `Exported ${duel.botAName} vs ${duel.botBName}, seed ${duel.seed}, hash ${duel.hash}.`;
  };
  $('#d-download').onclick = () => {
    const blob = new Blob([exportDuelLog(duel)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `botarena-seed${duel.seed}-${duel.hash}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  };
  $('#d-import').onclick = () => {
    try {
      const imported = importDuelLog($('#d-json').value);
      state.replay.duel = imported;
      state.replay.a = imported.botA; state.replay.b = imported.botB;
      state.replay.seed = imported.seed; state.replay.step = 1;
      renderDeveloper(`✓ Hash verified: ${imported.hash} — imported duel loaded into Replay.`);
    } catch (err) {
      $('#d-msg').textContent = `✗ ${err.message}`;
    }
  };
}

/* ---------------- shell + presets ---------------- */
const renderers = {
  arena: renderArena, replay: renderReplay, leaderboard: renderLeaderboard,
  compare: renderCompare, developer: renderDeveloper,
};
function show(screen) {
  state.screen = screen;
  document.querySelectorAll('#nav button').forEach((b) =>
    b.classList.toggle('active', b.dataset.screen === screen));
  renderers[screen]();
}
document.querySelectorAll('#nav button').forEach((b) => { b.onclick = () => show(b.dataset.screen); });

const shot = params.get('shot') || params.get('screen');
if (shot && renderers[shot]) {
  const seed = params.get('seed');
  const step = params.get('step');
  if (seed !== null) {
    state.arena.seed = Number(seed); state.replay.seed = Number(seed);
    state.arena.duel = runDuel(state.arena.a, state.arena.b, state.arena.seed);
    state.replay.duel = replayFromSeed(state.replay.a, state.replay.b, state.replay.seed);
  }
  if (step !== null) { state.arena.step = Number(step); state.replay.step = Number(step); }
  show(shot);
} else {
  show('arena');
}
