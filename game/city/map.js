import * as THREE from 'three';
import { createCity } from './city.js';
import { createTraffic } from './traffic.js';
import { objects } from './edits.js'; import { loadStreets } from './street-network.js'; import { createNetwork } from './navigation.js'; import { createGarages } from './garage-view.js';

/* The whole map in one call. The caller owns the renderer, the light (sky.js) and the water (water.js).
   driver: position of the player as a live Vector3, whom vehicles give way to; without one pass the camera to cars.update().
   The result has the layers and `network`: ways for everyone who moves, see navigation.js; it works without traffic too.
   Layers `traffic` and `garages` can be left out; signals are lit only with traffic.
   eager: load with several workers and a larger share of each frame, for a page that has nothing else to do.
   data: directory with the files of the map, or `blank:HEIGHT` for an empty world, see data-source.js; garages, landmarks and their names come only with Poznań.
   edits: contents of a file made in editor.html; by default edits.json of the data.
   Every effect is optional:
     debris { add(x, y, z, vx, vy, vz, size, [r, g, b], heat, life) }   pieces of broken things, see createDebris in voxel.js
     part(…)                    dust and smoke
     rumble(place, strength)    something big fell
     fell(name, voxels, tower)  a landmark or a part of it fell
     collapse(box, volume)      a building fell
     boom(place, strength)      a vehicle exploded
     wreck(kind)                a vehicle was rammed: car, b (bus), t (tram), p (train)
     gate(distance)             a garage gate starts to move */
export function createMap({ scene, coarse = false, scale = 1, water = null, driver = new THREE.Vector3(0, -1e5, 0), traffic = true, garages = true, edits = null, data = null, eager = false, effects = {} }) {
  if (data) garages = false;
  const none = () => { }, city = createCity({ scene, coarse, scale, water, garages, edits, data, eager });
  Object.assign(city, { debris: effects.debris || null, part: effects.part || null, rumble: effects.rumble, onFell: effects.fell || none, onCollapse: effects.collapse || none });
  const halls = garages ? createGarages({ scene, city, sound: effects.gate || none }) : null;
  const changes = city.editsReady.then(() => [...objects.values()]), streets = loadStreets(changes), ground = (x, z) => city.ground(x * city.scale, z * city.scale) / city.scale, network = createNetwork({ streets, edits: changes, ground, rise: city.rise }); network.ready().catch(e => { network.err = String(e); });
  const cars = traffic ? createTraffic({ scene, driver, rise: city.rise, streets, smashFx: { deb: (...a) => effects.debris?.add(...a), boom: effects.boom || none, score: effects.wreck || none } }) : null;
  if (cars) { cars.setScale(scale); cars.load.then(() => city.setSignals(cars.signals())); network.onChange(() => cars.net().flow?.close(network.closedStreets())); }
  return {
    city, cars, network, garages: halls, groups: [city, halls, cars].filter(Boolean).map(l => l.group),
    setTime(t) { city.setTime(t); halls?.setTime(t); cars?.setTime(t); },
    setScale(k) { city.setScale(k); cars?.setScale(k); },
  };
}
