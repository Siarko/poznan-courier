/* The streets that the traffic uses, with bus, tram and train routes and with changes made in the editor. Vehicles and routes for games share them. No three.js. */
import { readStreets, readRoutes, turnRound } from './flow.js'; import { source, readData } from './data-source.js'; import { forTraffic, rewire, tilesUnder } from './network.js'; import { T, R, sampler, terrain, region } from './tile.js'; import { reopened } from './reopen.js'; import { isRule, ruleStreets, placeIn } from './rules.js'; import { streetsUnderLaw, carryBans } from './laws.js'; import { createRouter, streetsWeb } from './routing.js';
const { floor } = Math;

/* height of the ground under new streets, from the same files as the tiles */
async function groundUnder(list) { const all = new Map(await Promise.all(tilesUnder(list).map(async k => { const [i, j] = k.split('_').map(Number); return [k, sampler(await terrain(reopened((await region(source, i, j))?.get(i + ',' + j))))]; }))); return (x, z) => { const i = floor((x + R) / T), j = floor((z + R) / T); return all.get(i + '_' + j)?.(x - i * T + R, z - j * T + R) ?? 0; }; }

/* edits: a promise of the list of changes, or null. The result: { E, daily, lines, signals, joined, finish, see rewire in network.js, bans: see ruleStreets } */
export async function loadStreets(edits = null) {
  const [D, daily, signals, laws, changes] = await Promise.all([...['traffic', 'flow', 'signals', 'street-laws'].map(f => readData(`${f}.json`)), edits]), E = readStreets(D), lines = readRoutes(D), own = signals.streets == E.length ? signals : null; // otherwise signals were made from another map
  for (const i of own?.flip || []) turnRound(lines[i]); const bans = streetsUnderLaw(E, laws), list = forTraffic(changes || []), all = { E, daily, lines, signals: own }, made = list.length ? rewire(all, list, await groundUnder(list)) : all, rules = (changes || []).filter(isRule); if (made == all && !rules.length) return { ...made, bans }; const place = placeIn(createRouter(streetsWeb(made.E)).nearest); return { ...made, bans: ruleStreets(rules, place, carryBans(bans, E, made.E, place)) };
}
