/* Street traffic shown while editing: the same as in the game, counted anew after every change of streets. Made on the first use, as it takes time and memory. */
import * as THREE from 'three'; import { createTraffic } from '../traffic.js'; import { loadStreets } from '../street-network.js'; import { isRule } from '../rules.js'; import { isCurve } from '../roads.js'; import { isJunction } from '../crossroads.js'; import { isTransit } from '../transit.js';
const WAIT = 1200, JUMP = 250; // ms without changes before the network is counted again; metres: after a longer jump of the camera the streets there are filled at once

/* edits: Map of the changes; focus(): point of the scene around which cars drive; told(text): state in words, '' = it drives */
export function createLiveTraffic({ scene, city, edits, focus, told }) {
  let cars = null, on = false, time = null, timer = 0, run = 0, last = null, seen = null; const none = () => { }, nobody = new THREE.Vector3(0, -1e5, 0), eye = new THREE.Vector3();
  /* all that the traffic depends on; changes of buildings and trees do not count it anew */
  const list = () => [...edits.values()].filter(q => isCurve(q) || isJunction(q) || isRule(q) || isTransit(q)), same = (a, b) => a && a.length == b.length && a.every((q, i) => q == b[i]);
  async function count() {
    clearTimeout(timer); const mine = ++run, l = list(); if (cars && same(seen, l)) return told(''); told('Liczę ruch po zmianach…');
    try { const streets = await loadStreets(l); if (mine != run || !on) return; if (cars) cars.renew(streets); else { cars = createTraffic({ scene, driver: nobody, rise: city.rise, streets: Promise.resolve(streets), smashFx: { deb: none, boom: none, score: none } }); cars.setScale(city.scale); if (time) cars.setTime(time); } await cars.load; if (cars.err) throw cars.err; if (mine != run || !on) return; seen = l; cars.group.visible = true; last = null; city.setSignals(cars.signals()); told(''); }
    catch (e) { if (mine == run) { told('Nie udało się policzyć ruchu.'); console.warn('traffic:', e); } }
  }
  return {
    get on() { return on; }, get cars() { return cars; }, count,
    show(v) { on = v; run++; clearTimeout(timer); if (on) { if (cars && same(seen, list())) { cars.group.visible = true; last = null; city.setSignals(cars.signals()); } return count(); } told(''); if (cars) { cars.group.visible = false; city.setSignals({ clock: { value: 0 }, posts: [] }); } },
    stale() { if (!on) return; clearTimeout(timer); timer = setTimeout(count, WAIT); }, setTime(t) { time = t; cars?.setTime(t); },
    tick(dt) { if (!on || !cars?.group.visible) return; eye.copy(focus()); if (!last || last.distanceTo(eye) > JUMP * city.scale) cars.reset(); (last ||= new THREE.Vector3()).copy(eye); cars.update(dt, eye); }
  };
}
