import { isCut } from '../manual-links.js'; import { objects } from '../edits.js';
const { hypot } = Math, AGAIN = 4; // pixels within which a click is the same place once more

/* Links between lanes as the traffic network shows them: chosen with a click, looked at, and changed where the surface is (join-tool.js), for which the junction is taken over first. Links that people made by the older rules (manual-links.js) go the same way.
   picked: a piece, as from `pieces` in lane-links.js. open(piece): shows it where it can be changed */
export function createLinkTool({ network, rules, refresh, note, open }) {
  const J = () => network.joins, G = () => network.graph; let on = false, picked = null, pressed = null, last = null, parts = [];
  const isPaved = q => !!q?.own?.startsWith('paved:'), nodeOf = s => (s.end ? G().to : G().from)[s.line];
  function paint() { network.kit.drop(parts); parts = []; if (!on || !picked || !J()) return; const b = network.kit.bag(); network.bridge(b, picked, 1, 3); parts = network.kit.meshes(b, network.kit.chosenLines, network.kit.chosenArrows, 21); }
  function choose(q) { if (q && network.chosen) network.choose(null); picked = q; paint(); refresh(); }
  return {
    get picked() { return picked; }, get held() { return !!pressed; }, choose, paint, isPaved, whoOf: q => q.from.seam && q.to.seam ? null : J().whoOf(q), places: q => [q.from, q.to].filter(s => !s.seam).map(s => ({ x: G().X[nodeOf(s)], z: G().Z[nodeOf(s)] })),
    show(v) { on = v; if (!v) picked = pressed = null; paint(); },
    /* the network was counted anew */
    counted() { const key = picked?.key, m = picked?.p[picked.p.length >> 1]; picked = m ? J().piecesNear(m[0], m[2], 60).find(q => q.key == key) || null : null; paint(); },
    grab(p, under) { if (!J() || network.busy || !under?.piece && !under?.stub && !under?.seam) return false; pressed = { p, moved: false }; return true; },
    drag(p) { if (pressed && hypot(p.x - pressed.p.x, p.y - pressed.p.y) > AGAIN) pressed.moved = true; },
    /* repeated clicks in one place go through everything that lies there */
    release(p) {
      const { moved } = pressed; pressed = null; const l = network.heap(p), top = l[0]?.piece; if (top && (isPaved(top) || moved)) return open(top); if (!l.length) return;
      const c = network.chosen, k = last && hypot(last.x - p.x, last.y - p.y) < AGAIN ? l.findIndex(q => q.piece ? q.piece.key == picked?.key : !picked && (q.node != null ? c?.node == q.node : c?.line == q.line)) : -1, q = l[(k + 1) % l.length]; last = { ...p }; if (q.piece) return choose(q.piece); picked = null; paint(); network.choose(q); refresh();
    },
    says() { const q = network.hover; if (q?.stub) return 'Pas, z którego nic nie prowadzi'; if (q?.seam) return 'Podział połączenia'; if (q?.node != null) return network.banned(q.node) ? 'Węzeł z zakazem skrętu: kliknij, żeby zobaczyć' : 'Węzeł'; if (!q?.piece) return ''; if (isPaved(q.piece)) return 'Połączenie pas do pasa: kliknij, żeby zmienić'; return q.below != null && network.banned(q.below) ? 'Połączenie, a pod nim węzeł z zakazem skrętu: kliknij dwa razy' : 'Połączenie'; },
    /* a place where somebody divided a line of the map by the older rules */
    uncut(e) { const g = G(), q = [...objects.values()].find(q => isCut(q) && hypot(q.x - g.X[e], q.z - g.Z[e]) < .5); if (!q) return false; if (J().pieces(e).some(p => p.own) || J().stubs(e).length) { note('Tu kończą się zmienione połączenia. Najpierw je przywróć.'); return true; } network.choose(null); rules.remove([q.id], 'Usunięcie podziału'); return true; },
    cancel() { if (!picked) return false; choose(null); return true; },
  };
}
