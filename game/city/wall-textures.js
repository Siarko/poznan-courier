import * as THREE from 'three';
import { textures, pictures } from './edits.js';
export const SIZE = 256; // pixels of a layer; pictures of other sizes are stretched to it

const canvas = () => new OffscreenCanvas(SIZE, SIZE).getContext('2d', { willReadFrequently: true });
const openPicture = url => { const [head, body] = url.split(','), bytes = Uint8Array.from(atob(body), c => c.charCodeAt(0)); return createImageBitmap(new Blob([bytes], { type: head.slice(5).split(';')[0] })); };

/* Textures of the atlas on the graphics card, one layer each. U: uniforms `own` (the layers) and `ownLook` (roughness, glow, pixels across and up, for the edges of voxels) */
export function createWallTextures(U) {
  let room = 0, data = null;
  function grow(n) {
    if (n <= room && U.own.value) return; const old = data; room = Math.max(n, room * 2, 1); data = new Uint8Array(SIZE * SIZE * 4 * room); if (old) data.set(old); U.own.value?.dispose();
    const t = U.own.value = new THREE.DataArrayTexture(data, SIZE, SIZE, room); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.NearestFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true;
  }
  U.own.value = new THREE.DataArrayTexture(new Uint8Array(4), 1, 1, 1); U.own.value.needsUpdate = true;
  /* puts the present state of these textures on the card */
  async function show(keys) {
    for (const k of keys) {
      const t = textures.get(k); if (!t) continue; if (t.slot >= room) grow(t.slot + 1); const [w, h] = t.px, fine = t.width / w < .08; // pixels under 8 cm would only make a dark mesh
      U.ownLook.value[t.slot].set(t.rough ?? .86, t.glow ?? 0, fine ? 0 : w, fine ? 0 : h); const bmp = await openPicture(pictures.get(t.picture)).catch(() => null), g = canvas(); g.imageSmoothingEnabled = bmp?.width > SIZE || bmp?.height > SIZE; g.fillStyle = t.mean; g.fillRect(0, 0, SIZE, SIZE); if (bmp) { g.drawImage(bmp, 0, 0, SIZE, SIZE); bmp.close(); }
      /* the first row of the texture is the bottom of the picture */
      const d = g.getImageData(0, 0, SIZE, SIZE).data, row = SIZE * 4; for (let y = 0; y < SIZE; y++) data.set(d.subarray((SIZE - 1 - y) * row, (SIZE - y) * row), (t.slot * SIZE + y) * row); U.own.value.needsUpdate = true;
    }
  }
  return { show, pixels: slot => ({ size: SIZE, data: data.subarray(slot * SIZE * SIZE * 4, (slot + 1) * SIZE * SIZE * 4) }) };
}
