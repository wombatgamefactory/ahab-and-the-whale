// stats.js - Ahab and the Whale's stats spec: its record fields, CSV columns, summary sums and its own section on the
// stats screen. The kit's stats modules (src/kit/stats-store.js and stats-view.js) write everything else:
// the record head and tail, the seat columns, the common tables, the store and the exports.
// This file is imported by port.js; it may import src/kit/stats-fields.js and nothing else from the kit
// (that keeps the import graph free of cycles).
//
// One record is one whole game (a first-to-3 match, or a single hand):
//   { v, id, date, players, seed, rules, rules_code, seats,
//     hand_scores [[1 or 0 by seat] by hand: a hand is one point], hand_log [per hand, see handRecord],
//     totals [hands won by seat], ranking, winners, shared, tiebreak_used, tied_on_total, winning_score, margin,
//     mode ('tournament' | 'single'), level ('beginner' | 'regular' | 'advanced'; null or absent: the original rules),
//     hands, tricks, seconds }
// Records saved by the version before the kit (one record per hand, in { games, tournaments }) have no totals, so the
// kit leaves them out on load: those results are dropped, not migrated.

import { resultFields, RESULT_COLUMNS, scoresCell, joinCell, seatKind } from '../kit/stats-fields.js';
import { LEVELS, LEVEL_IDS, ORIGINAL_RULES } from './levels.js';

const ROLES = ['ahab', 'whale'];

/** One hand's record from a state.handLog entry (the engine's tournament history entry, its tricks and the Whale card). */
export function handRecord(h) {
  return {
    roles: [...h.roles],
    first_leader: h.firstLeader,
    winner_role: h.winnerRole,
    winner_seat: h.winnerSeat,
    reason: h.reason,
    whale: [h.whale.x, h.whale.y],
    path: h.tricks.map((t) => [t.to.x, t.to.y]),
    cards: h.tricks.flatMap((t) => [[t.lead, t.leader], [t.follow, t.follower]]),
    breach_trick: h.breachTrick === undefined ? null : h.breachTrick,
    breach_lead: h.breachLead === undefined ? null : h.breachLead,
  };
}

const pct = (n, d) => (d ? `${Math.round((100 * n) / d)}%` : '-');
const sample = (n) => (n > 0 && n < 10 ? ' <span class="st__small" title="Fewer than 10 hands: treat with care">(small sample)</span>' : '');
const KIND_NAME = { human: 'Human', easy: 'Easy', medium: 'Medium', hard: 'Hard' };
const kindName = (k) => KIND_NAME[k] || k;
const KINDS = ['human', 'easy', 'medium', 'hard'];
const GRID = 7;
/** The modes a record can belong to; 'original' holds every result saved with no mode, the ones from before the modes. */
const MODE_KEYS = ['original', ...LEVEL_IDS];
const modeInfo = (key) => LEVELS[key] || ORIGINAL_RULES;
const modeKey = (g) => (LEVEL_IDS.includes(g.level) ? g.level : 'original');
const MAX_TRICKS = Math.max(...MODE_KEYS.map((k) => modeInfo(k).tricks));

/** One game's counts for the section (summed per bucket by the kit as bucket.sums). */
function sumsOf(g) {
  const out = { hands: 0, ahabWins: 0, cardHands: 0, cardUsed: 0, cardLed: 0, cardFollowed: 0, cardWhaleWonUsed: 0, cardWhaleWonUnused: 0, tournaments: 0 };
  for (const role of ROLES) { out[`lead_${role}`] = 0; out[`leadWon_${role}`] = 0; }
  for (let t = 1; t <= MAX_TRICKS; t++) out[`cardTrick_${t}`] = 0;
  const mk = modeKey(g);
  for (const k of MODE_KEYS) { out[`lv_${k}_games`] = 0; out[`lv_${k}_hands`] = 0; out[`lv_${k}_ahab`] = 0; }
  for (let y = 0; y < GRID; y++) for (let x = 0; x < GRID; x++) out[`heat_${mk}_${x}_${y}`] = 0;
  out[`lv_${mk}_games`] = 1;
  for (const a of KINDS) for (const w of KINDS) { out[`mu_${a}_${w}_n`] = 0; out[`mu_${a}_${w}_a`] = 0; }
  for (const k of KINDS) out[`tw_${k}`] = 0;
  const log = Array.isArray(g.hand_log) ? g.hand_log : [];
  for (const h of log) {
    out.hands++;
    out[`lv_${mk}_hands`]++;
    const ahabSeat = h.roles.indexOf('ahab');
    const aKind = g.seats[ahabSeat] ? seatKind(g.seats[ahabSeat]) : 'human';
    const wKind = g.seats[1 - ahabSeat] ? seatKind(g.seats[1 - ahabSeat]) : 'human';
    const ahabWon = h.winner_role === 'ahab';
    if (ahabWon) { out.ahabWins++; out[`lv_${mk}_ahab`]++; }
    if (out[`mu_${aKind}_${wKind}_n`] !== undefined) { out[`mu_${aKind}_${wKind}_n`]++; if (ahabWon) out[`mu_${aKind}_${wKind}_a`]++; }
    const fl = h.roles[h.first_leader];
    out[`lead_${fl}`]++;
    if (h.winner_role === fl) out[`leadWon_${fl}`]++;
    const key = `heat_${mk}_${h.whale[0]}_${h.whale[1]}`;
    if (out[key] !== undefined) out[key]++;
    out.cardHands++;
    if (h.breach_trick === null) { if (h.winner_role === 'whale') out.cardWhaleWonUnused++; continue; }
    out.cardUsed++;
    if (h.breach_trick >= 1 && h.breach_trick <= MAX_TRICKS) out[`cardTrick_${h.breach_trick}`]++;
    if (h.breach_lead === true) out.cardLed++; else if (h.breach_lead === false) out.cardFollowed++;
    if (h.winner_role === 'whale') out.cardWhaleWonUsed++;
  }
  if (g.mode === 'tournament') {
    out.tournaments = 1;
    const wk = g.seats[g.winners[0]] ? seatKind(g.seats[g.winners[0]]) : null;
    if (wk && out[`tw_${wk}`] !== undefined) out[`tw_${wk}`]++;
  }
  return out;
}

/** The finishing cells of one mode's hands; the outlined cells are that mode's open sea. */
function heatmapHtml(x, key) {
  const cells = [];
  let max = 0;
  for (let j = 0; j < GRID; j++) for (let i = 0; i < GRID; i++) max = Math.max(max, x[`heat_${key}_${i}_${j}`] || 0);
  for (let j = 0; j < GRID; j++) {
    for (let i = 0; i < GRID; i++) {
      const n = x[`heat_${key}_${i}_${j}`] || 0;
      const a = max ? n / max : 0;
      const rings = (GRID - modeInfo(key).zoneSide) / 2;
      const ring = Math.min(i, j, GRID - 1 - i, GRID - 1 - j) < rings;
      cells.push(`<li class="heat__cell${ring ? ' heat__cell--sea' : ''}${a > 0.55 ? ' heat__cell--hot' : ''}" style="--a:${a.toFixed(3)}" title="Column ${i + 1}, row ${j + 1}: ${n} hand${n === 1 ? '' : 's'}">${n || ''}</li>`);
    }
  }
  return `<ol class="heat" style="--n:${GRID}" aria-label="Where the whale finished, ${modeInfo(key).name}, hands per cell. North is up.">${cells.join('')}</ol>`;
}

/** "Move Twice card used in X% of hands", with the counts and how it was used. Empty when no hand has been recorded. */
function cardSection(x) {
  if (!x.cardHands) return '';
  const tricks = Array.from({ length: MAX_TRICKS }, (_, i) => (x[`cardTrick_${i + 1}`] ? `trick ${i + 1}: ${x[`cardTrick_${i + 1}`]}` : '')).filter(Boolean).join(', ');
  const unused = x.cardHands - x.cardUsed;
  const won = [x.cardUsed ? `${x.cardWhaleWonUsed} of ${x.cardUsed} hands where it was played` : '', unused ? `${x.cardWhaleWonUnused} of ${unused} where it was not` : ''].filter(Boolean).join(' and ');
  return `<h4>The Move Twice card</h4>
    <p class="st__cardline">Move Twice card used in <b>${pct(x.cardUsed, x.cardHands)}</b> of hands (${x.cardUsed} of ${x.cardHands})${sample(x.cardHands)}.</p>
    ${x.cardUsed ? `<p class="st__muted">Played ${x.cardLed} time${x.cardLed === 1 ? '' : 's'} leading and ${x.cardFollowed} following${tricks ? `. By trick: ${tricks}` : ''}.</p>` : ''}
    ${x.cardUsed || unused ? `<p class="st__muted">The Whale won ${won}.</p>` : ''}`;
}

/** The game's own section, after "Scores by player count": matchups, the first lead, the Move Twice card and the chart. */
function section(s, h) {
  const x = s.all.sums;
  const rows = [];
  for (const a of KINDS) {
    for (const w of KINDS) {
      const n = x[`mu_${a}_${w}_n`] || 0;
      if (!n) continue;
      const name = a === 'human' && w === 'human' ? 'Human v Human' : `${kindName(a)} as Ahab v ${kindName(w)} as Whale`;
      rows.push([n, `<tr><th scope="row">${h.esc(name)}</th><td>${n}</td><td>${x[`mu_${a}_${w}_a`]}</td><td>${pct(x[`mu_${a}_${w}_a`], n)}${sample(n)}</td></tr>`]);
    }
  }
  rows.sort((p, q) => q[0] - p[0]);
  const lead = (role, name) => `<tr><th scope="row">${name} led trick 1</th><td>${x[`lead_${role}`]}</td><td>${x[`leadWon_${role}`]}</td><td>${pct(x[`leadWon_${role}`], x[`lead_${role}`])}${sample(x[`lead_${role}`])}</td></tr>`;
  const ln = x.lead_ahab + x.lead_whale;
  const lw = x.leadWon_ahab + x.leadWon_whale;
  const winners = KINDS.filter((k) => x[`tw_${k}`]).map((k) => `${kindName(k)} ${x[`tw_${k}`]}`).join(', ');
  const played = MODE_KEYS.filter((k) => x[`lv_${k}_games`]);
  const modeRows = played.map((k) => `<tr><th scope="row">${modeInfo(k).name}</th><td>${x[`lv_${k}_games`]}</td><td>${x[`lv_${k}_hands`]}</td><td>${x[`lv_${k}_ahab`]} (${pct(x[`lv_${k}_ahab`], x[`lv_${k}_hands`])})${sample(x[`lv_${k}_hands`])}</td></tr>`);
  const charts = played.map((k) => {
    const m = modeInfo(k);
    const rings = (GRID - m.zoneSide) / 2 === 2 ? 'the two outer rings are' : 'the outer ring is';
    const hands = x[`lv_${k}_hands`];
    return `<p class="st__muted"><b>${m.name}</b>, ${hands} hand${hands === 1 ? '' : 's'}: ${rings} open sea.</p>${heatmapHtml(x, k)}`;
  }).join('');
  return `<h4>By mode</h4>
    ${h.table(['Mode', 'Games', 'Hands', 'Ahab won'], modeRows)}
    ${x.lv_original_games ? '<p class="st__muted">Original rules: results saved before there were modes.</p>' : ''}
    <h4>Ahab win rate by matchup</h4>
    ${rows.length ? h.table(['Matchup', 'Hands', 'Ahab won', 'Ahab win rate'], rows.map((r) => r[1])) : '<p class="st__muted">No hands recorded yet.</p>'}
    <h4>Does leading first help?</h4>
    ${h.table(['First leader', 'Hands', 'Leader won', 'Win rate'], [lead('ahab', 'Ahab'), lead('whale', 'Whale'), `<tr><th scope="row">Either role</th><td>${ln}</td><td>${lw}</td><td>${pct(lw, ln)}${sample(ln)}</td></tr>`])}
    ${cardSection(x)}
    <h4>Full games</h4>
    ${x.tournaments ? `<p>${x.tournaments} finished${winners ? `. Won by: ${winners}.` : '.'}</p>` : '<p class="st__muted">No finished full games yet.</p>'}
    <h4>Where the whale finished</h4>
    <p class="st__muted">The cell after the last trick, one chart for each mode. Open sea cells are outlined.</p>
    ${charts}`;
}

export const stats = {
  /** The record's field names for the per-deal score lists and for the deal count. */
  keys: { scores: 'hand_scores', deals: 'hands' },

  /** Every record field between `seats` and `seconds`, in order. `res` is the engine's game result (state.result). */
  recordFields(st, res) {
    return {
      hand_scores: st.handLog.map((h) => (h.winnerSeat === 0 ? [1, 0] : [0, 1])),
      hand_log: st.handLog.map(handRecord),
      totals: [...res.totals],
      ...resultFields(res, 'tb'),
      mode: st.mode,
      level: st.level || null,
      hands: st.handLog.length,
      tricks: st.measures.tricks,
    };
  },

  /** Every CSV column between the seat columns and duration_seconds: [name, (record) => cell]. */
  csvColumns: [
    ['mode', (r) => r.mode],
    ['level', (r) => modeKey(r)],
    ['hands', (r) => r.hands],
    ['hand_scores', (r) => scoresCell(r.hand_scores)],
    ['totals', (r) => joinCell(r.totals)],
    ...RESULT_COLUMNS, // ranks, winner_seats, shared_win, tiebreak_used, tied_on_total, winning_score, margin
    ['tricks', (r) => r.tricks],
    ['hand_roles', (r) => (r.hand_log || []).map((h) => h.roles.join('/')).join(' ')],
    ['hand_winner_roles', (r) => (r.hand_log || []).map((h) => h.winner_role).join(' ')],
    ['hand_end_reasons', (r) => (r.hand_log || []).map((h) => h.reason).join(' ')],
    ['first_leader_roles', (r) => (r.hand_log || []).map((h) => h.roles[h.first_leader]).join(' ')],
    ['final_whale', (r) => (r.hand_log || []).map((h) => `${h.whale[0]}:${h.whale[1]}`).join(' ')],
    ['whale_paths', (r) => (r.hand_log || []).map((h) => h.path.map(([x, y]) => `${x}:${y}`).join(' ')).join('|')],
    ['cards', (r) => (r.hand_log || []).map((h) => h.cards.map(([c]) => c).join(' ')).join('|')],
    ['card_players', (r) => (r.hand_log || []).map((h) => h.cards.map(([, s]) => s + 1).join(' ')).join('|')],
    ['whale_card_tricks', (r) => (r.hand_log || []).map((h) => (h.breach_trick === null ? '' : h.breach_trick)).join(' ')],
    ['whale_card_led', (r) => (r.hand_log || []).map((h) => (h.breach_lead === null ? '' : (h.breach_lead ? 'led' : 'followed'))).join(' ')],
  ],

  /** The sentence under "Ties and the tiebreak". */
  tiebreak: { rule: 'A game is first to 3 hands (or a single hand), so it is never level: there is no tiebreak.' },

  /** Summed per bucket (all games, by player count, by rules) as bucket.sums. */
  sums: (g) => sumsOf(g),

  /** The sentence after "N games played.": hands and who won them. */
  lead: (s, h) => {
    const x = s.all.sums;
    return `<b>${x.hands}</b> hand${x.hands === 1 ? '' : 's'} played. Ahab won <b>${x.ahabWins}</b> (${pct(x.ahabWins, x.hands)}), the Whale <b>${x.hands - x.ahabWins}</b> (${pct(x.hands - x.ahabWins, x.hands)}).`;
  },

  /** The game's own section, after "Scores by player count". */
  section: { title: 'Ahab, the Whale and the chart', html: (s, h) => section(s, h) },
};
