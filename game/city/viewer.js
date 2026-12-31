import * as THREE from 'three';
import { createMap } from './map.js';
import { createSky, TIMES } from './sky.js';
import { createWater } from './water.js';
import { createDebris } from './voxel.js';
import { hits } from './solids.js';
import { createFreeCam, parsePlace } from './freecam.js';
import { createWireframe } from './wireframe.js';
const START = '-60,75,190,15,-22';

/* The map in a page with a free camera: keys fly while flying(code) is true (arrows always), level() keeps them at one height, pace() multiplies their speed, the wheel changes speed unless the page has its own use for it; what the pointer does is up to the page. */
export function createViewer({ canvas, traffic = true, garages = true, edits = null, data = null, stencil = false, flying = () => true, level = () => false, pace, wheel = null, fog = true, eager = false }) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, stencil, powerPreference: 'high-performance' }); renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(62, 1, .6, 7000), coarse = matchMedia('(pointer:coarse)').matches; if (fog) scene.fog = new THREE.Fog(0, 300, coarse ? 1900 : 3300); cam.layers.enable(1);
  const fit = () => { renderer.setSize(innerWidth, innerHeight, false); cam.aspect = innerWidth / innerHeight; cam.updateProjectionMatrix(); }; addEventListener('resize', fit); fit();
  const sky = createSky({ renderer, scene }), water = createWater({ scene }), wire = createWireframe({ renderer, scene, sky: sky.sky });
  const debris = createDebris({ scene, max: 1500, ground: (x, z, y) => city.H(x, z, y) }), map = createMap({ scene, coarse, water: water.mesh, traffic, garages, edits, data, eager, effects: { debris } }), { city, cars } = map; for (const g of map.groups) g.visible = true;
  const free = createFreeCam({ cam, pace, scale: () => city.scale, floor: (x, z, y) => city.at(x, z)?.ok ? Math.max(city.H(x, z, y), city.W(x, z)) + .5 : -20 }), fromHash = () => parsePlace(decodeURI(location.hash)); free.enter(); free.goTo(fromHash() || parsePlace(START)); addEventListener('hashchange', () => { const q = fromHash(); if (q) free.goTo(q); });

  const keys = {}, dir = new THREE.Vector3(), on = (...codes) => codes.some(c => keys[c] && (c.startsWith('Arrow') || flying(c))) ? 1 : 0, typing = e => /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName) && e.target.type != 'checkbox' && e.target.type != 'radio'; let last = 0, time = 0, frames = 0;
  addEventListener('keydown', e => { if (e.ctrlKey || e.metaKey || typing(e)) return; if (/^(Arrow|Space)/.test(e.code)) e.preventDefault(); keys[e.code] = true; }); addEventListener('keyup', e => keys[e.code] = false); addEventListener('blur', () => { for (const k in keys) keys[k] = false; });
  canvas.addEventListener('wheel', e => { e.preventDefault(); wheel ? wheel(e) : free.faster(-Math.sign(e.deltaY)); }, { passive: false });

  const solidAt = p => p.y < city.H(p.x, p.z, p.y) || city.near(p.x, p.z).some(b => hits(b, p.x, p.y, p.z, 0, city.lm));
  function step(dt) {
    time += dt; const p = cam.position; free.update(dt, { ahead: on('KeyW', 'ArrowUp') - on('KeyS', 'ArrowDown'), side: on('KeyD', 'ArrowRight') - on('KeyA', 'ArrowLeft'), up: on('KeyE', 'Space') - on('KeyQ'), fast: on('ShiftLeft', 'ShiftRight'), level: level() });
    city.update(p.x, p.z, free.v.x, free.v.z); cars?.update(dt, p); city.tick(dt); debris.update(dt); map.garages?.update(dt, p, dir, p);
  }
  function draw() { cam.getWorldDirection(dir); sky.follow(cam.position, time); water.follow(cam.position, time); sky.aim(free.focus(city.H(cam.position.x, cam.position.z))); city.lod(cam.position, sky.sun); wire.render(cam); }
  return {
    map, sky, water, wire, cam, free, renderer, scene, step, draw, TIMES, typing,
    setTime(i) { sky.setTime(TIMES[i]); map.setTime(TIMES[i]); },
    /* first solid point from the camera along a direction, or null; from: how far away to start looking */
    trace(way, reach = 600, test = solidAt, from = 0) { const p = cam.position.clone().addScaledVector(way, from); for (let d = from; d < reach; d += .5) if (test(p.addScaledVector(way, .5))) return p; return null; },
    run(tick, show = draw) { const frame = now => { requestAnimationFrame(frame); const dt = Math.min((now - last) / 1000 || 0, .1); last = now; if (document.hidden) return; step(dt); show(dt); if (frames++ % 12 == 0) tick?.(); }; if (!window.__test) requestAnimationFrame(frame); },
  };
}
