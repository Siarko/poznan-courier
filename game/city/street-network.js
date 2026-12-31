/* The streets that the traffic uses, with bus, tram and train routes and with changes made in the editor. Vehicles and routes for games share them. No three.js. */
import { readStreets, readRoutes, turnRound } from './flow.js'; import { source, readData } from './data-source.js'; import { forTraffic, rewire, tilesUnder } from './network.js'; import { T, R, sampler, terrain, region } from './tile.js'; import { reopened } from './reopen.js'; import { isRule, isUse, isJoin, ruleStreets, placeIn } from './rules.js'; import { streetsUnderLaw, carryBans } from './laws.js'; import { streetLinks } from './manual-links.js'; import { createRouter, streetsWeb, graphWeb } from './routing.js';
import { transitOf, isTransit, courseOf, roundOf, spotOn, lineOf, heightsFrom, KIND } from './transit.js'; import { countGraph } from './graph-source.js'; import { Grid } from './signal-rules.js';
const { floor, abs, hypot, max, min } = Math;

/* height of the ground under new streets, from the same files as the tiles */
const groundUnder = list => groundOn(tilesUnder(list));
async function groundOn(tiles) { const all = new Map(await Promise.all(tiles.map(async k => { const [i, j] = k.split('_').map(Number); return [k, sampler(await terrain(reopened((await region(source, i, j))?.get(i + ',' + j))))]; }))); return (x, z) => { const i = floor((x + R) / T), j = floor((z + R) / T); return all.get(i + '_' + j)?.(x - i * T + R, z - j * T + R) ?? 0; }; }

/* edits: a promise of the list of changes, or null. The result: { E, daily, lines, transit: see transitOf in transit.js, lost: Map(id of a route that is not whole → [x, z]), signals, joined, finish, see rewire in network.js, bans: see ruleStreets, links: see streetLinks in manual-links.js, absent without rules } */
export async function loadStreets(edits = null) {
  const [D, daily, signals, laws, about, changes] = await Promise.all([...['traffic', 'flow', 'signals', 'street-laws'].map(f => readData(`${f}.json`)), readData('transit.json').catch(() => ({ stops: [], routes: [] })), edits]), E = readStreets(D), lines = readRoutes(D), own = signals.streets == E.length ? signals : null; // otherwise signals were made from another map
  for (const i of own?.flip || []) turnRound(lines[i]); const bans = streetsUnderLaw(E, laws), list = forTraffic(changes || []), all = { E, daily, lines, signals: own }, rules = (changes || []).filter(q => isRule(q) && !isJoin(q)), transit = transitOf(about, lines, (changes || []).filter(isTransit)), lost = new Map(), done = o => { o.lines.forEach((r, i) => { const { id, ends, night, count, color } = transit.routes[i]; Object.assign(r, { i, id, ends, night, count, color, stops: transit.routes[i].stops.map(k => transit.stops.get(k)).filter(Boolean) }); }); return { ...o, transit, lost }; };
  const plan = new Map(), shut = new Map(); plans(transit.routes, lines, rules, plan, shut); if (!list.length && !plan.size && !shut.size && !rules.length) return done({ ...all, bans });
  let made = all; if (list.length || plan.size || shut.size) {
    /* bent: lines led round what is closed or gone, which then follow the changed streets like the others */
    const H = await groundUnder(list), count = transit.routes.length, ways = plan.size ? await courses(transit.routes, lines, plan, E, changes, H, lost) : new Map(), bent = new Map(), again = () => rewire({ ...all, lines: lines.map((r, i) => bent.get(i) || r) }, list, H, (i, r) => ways.get(i) || (bent.has(i) ? r : null), count); if (shut.size) await bend(shut); made = again();
    const cut = new Map([...made.cut].filter(([i]) => !ways.has(i))); if (cut.size) { await bend(cut); made = again(); }
    async function bend(gaps) { const old = new Map([...gaps.keys()].map(i => [i, bent.get(i) || lines[i]])); for (const [i, r] of await courses(transit.routes, lines, new Map([...gaps].map(([i, l]) => [i, { round: l, line: old.get(i) }])), made.E, changes, H, lost)) if (r.L) bent.set(i, r); }
  }
  if (!rules.length) return done({ ...made, bans }); const place = placeIn(createRouter(streetsWeb(made.E)).nearest); return done({ ...made, bans: ruleStreets(rules, place, carryBans(bans, E, made.E, place)), links: streetLinks(made.E, rules, place) });
}
/* routes that need a course from the network. plan: number → places it goes through, null = no course at all; round: number → parts of the line that are closed */
function plans(routes, lines, rules, plan, round) {
  const shut = new Grid(); for (const q of rules) if (isUse(q)) for (const [x, z, dx, dz] of q.spots) for (const [use, k] of Object.entries(KIND)) if (q.closed || q.allow?.[use] === false) shut.add(x, z, { x, z, dx, dz, k });
  routes.forEach((q, i) => { const r = lines[i]; if (q.gone) plan.set(i, null); else if (q.points) plan.set(i, q.points); else if (shut.m.size && r) { const hits = []; for (let s = 0; s < r.L; s += 4) { const [x, z, dx, dz] = spotOn(r, s); for (const o of shut.near(x, z, 8)) if (o.k == r.k && hypot(o.x - x, o.z - z) < (r.k == 'b' ? 8 : 1.5) && abs(o.dx * dx + o.dz * dz) > .9) { const h = hits.at(-1); if (h && s - h[1] < 9) h[1] = s; else hits.push([s, s]); break; } } if (hits.length) round.set(i, hits.map(([a, b]) => [max(0, a - 4), min(r.L, b + 4)])); } });
}
/* number of the route → its new line */
async function courses(routes, lines, plan, E, edits, H, lost) {
  const out = new Map(), empty = i => ({ ...lineOf([]), k: KIND[routes[i].use], ref: routes[i].ref }), todo = [...plan].filter(([, l]) => l && (l.round || l.length > 1)); for (const [i] of plan) out.set(i, empty(i)); if (!todo.length) return out;
  const router = createRouter(graphWeb(await countGraph(edits || undefined))), known = heightsFrom(E, lines), missing = new Set(), none = () => NaN, found = todo.map(([i, l]) => { const tell = p => { if (p) lost.set(routes[i].id, p); }; if (!l.round) { const o = courseOf(l, routes[i].use, router, none); tell(l[o.cuts[0]]); return [i, o]; } const o = roundOf(l.line, l.round, routes[i].use, router, none); tell(o.lost); return [i, { parts: o.line ? [o.line] : [] }]; });
  const levels = found.map(([, o]) => o.parts.map(p => p.map(q => { if (!Number.isNaN(q[1])) return q[1]; const y = known(q[0], q[2]); if (y == null) missing.add(floor((q[0] + R) / T) + '_' + floor((q[2] + R) / T)); return y; }))), ground = missing.size ? await groundOn([...missing]) : null;
  found.forEach(([i, o], n) => { const l = o.parts.map((p, k) => lineOf(p.map((q, j) => [q[0], levels[n][k][j] ?? ground(q[0], q[2]), q[2]]))).sort((a, b) => b.L - a.L)[0]; if (l) out.set(i, { ...l, k: KIND[routes[i].use], ref: routes[i].ref }); }); return out;
}
