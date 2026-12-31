/* what the editor calls the kinds of world.js */
export const KIND_NAMES = {
  building: 'Budynek', landmark: 'Zabytek', model: 'Model', fence: 'Płot', wall: 'Mur', retaining_wall: 'Mur oporowy', hedge: 'Żywopłot', guard_rail: 'Bariera drogowa', city_wall: 'Mur miejski', jersey_barrier: 'Bariera betonowa',
  tree: 'Drzewo', lamp: 'Latarnia', traffic_light: 'Sygnalizator', bus_stop: 'Przystanek', parked_car: 'Zaparkowane auto', bench: 'Ławka', waste_basket: 'Kosz', bollard: 'Słupek', catenary_mast: 'Słup trakcyjny', pylon: 'Słup wysokiego napięcia', chimney: 'Komin', mast: 'Maszt', fountain: 'Fontanna',
  bush: 'Krzak', dark_bush: 'Krzak iglasty', hydrant: 'Hydrant', parcel_box: 'Paczkomat', advert_column: 'Słup ogłoszeniowy', billboard: 'Billboard', bikes: 'Stojak z rowerami', carpet_frame: 'Trzepak', table: 'Stół', slide_tower: 'Zjeżdżalnia', swings: 'Huśtawki', merry_go_round: 'Karuzela', kiosk: 'Kiosk', gazebo: 'Altana', recycling_bins: 'Pojemniki na odpady', street_box: 'Skrzynka uliczna', info_board: 'Tablica informacyjna', cross: 'Krzyż', vending: 'Automat', flag: 'Flaga', monument: 'Pomnik', sculpture: 'Rzeźba', charger: 'Ładowarka', toilet: 'Toaleta', flower_pot: 'Donica', sunbed: 'Leżak', outdoor_gym: 'Siłownia plenerowa', power_pole: 'Słup energetyczny', gate_arm: 'Szlaban', flowers: 'Kwiaty', boulder: 'Głaz', tall_grass: 'Wysoka trawa',
};
/* things of the map that the library offers; a tree and a car have three shapes, see shapeOf in city.js */
export const MAP_THINGS = [
  ...['Drzewo liściaste', 'Topola', 'Świerk'].map((name, shape) => ({ kind: 'tree', shape, name })), ...['Auto osobowe', 'Auto kombi', 'Furgonetka'].map((name, shape) => ({ kind: 'parked_car', shape, name })),
  ...['bush', 'dark_bush', 'flowers', 'tall_grass', 'flower_pot', 'lamp', 'power_pole', 'catenary_mast', 'pylon', 'bollard', 'bench', 'waste_basket', 'bus_stop', 'street_box', 'hydrant', 'advert_column', 'info_board', 'billboard', 'bikes', 'parcel_box', 'vending', 'charger', 'recycling_bins', 'kiosk', 'toilet', 'gate_arm', 'table', 'sunbed', 'gazebo', 'carpet_frame', 'swings', 'slide_tower', 'merry_go_round', 'outdoor_gym', 'boulder', 'cross', 'flag', 'monument', 'sculpture', 'chimney', 'mast'].map(kind => ({ kind, name: KIND_NAMES[kind] })),
  ...['fence', 'wall', 'retaining_wall', 'hedge', 'guard_rail', 'city_wall', 'jersey_barrier'].map(type => ({ kind: 'fence', type, name: KIND_NAMES[type] })),
];
/* groups for the filter of the list and of clicks */
export const GROUPS = {
  building: 'Budynki', landmark: 'Zabytki', model: 'Modele', tree: 'Drzewa', plant: 'Krzaki i kwiaty', fence: 'Płoty i mury', car: 'Auta', street: 'Wyposażenie ulicy', other: 'Pozostałe',
};
const PLANTS = ['bush', 'dark_bush', 'flowers', 'tall_grass', 'flower_pot'], OTHER = ['carpet_frame', 'table', 'slide_tower', 'swings', 'merry_go_round', 'gazebo', 'monument', 'sculpture', 'sunbed', 'outdoor_gym', 'boulder', 'cross', 'flag', 'fountain', 'chimney', 'mast'];
export const groupOf = kind => GROUPS[kind] ? kind : PLANTS.includes(kind) ? 'plant' : kind == 'parked_car' ? 'car' : OTHER.includes(kind) ? 'other' : 'street';
export const WALL_NAMES = { plaster: 'tynk', panel: 'wielka płyta', brick: 'cegła', glass: 'szkło', metal: 'blacha', smooth: 'gładkie ściany' };
export const ROOF_NAMES = { flat: 'płaski', gabled: 'dwuspadowy', hipped: 'czterospadowy' }, COVER_NAMES = { felt: 'papa', tiles: 'dachówka czerwona', 'dark-tiles': 'dachówka ciemna', 'brown-tiles': 'dachówka brązowa' };
export const number = (v, digits = 1) => { const t = v.toFixed(digits); return (+t == 0 ? '0' + t.slice(t.indexOf('.') < 0 ? t.length : t.indexOf('.')) : t).replace('.', ','); };
export const parseNumber = text => { const v = parseFloat(String(text).replace(',', '.').replace(/[^\d.+-]/g, '')); return Number.isFinite(v) ? v : null; };
export const counted = (n, one, few, many) => n + ' ' + (n == 1 ? one : n % 10 > 1 && n % 10 < 5 && (n % 100 < 12 || n % 100 > 14) ? few : many);
export const newId = () => [...crypto.getRandomValues(new Uint8Array(4))].map(v => v.toString(16).padStart(2, '0')).join('');
export const BUILT_NAMES = {
  tenement: 'Kamienica', rusticated: 'Kamienica z boniowaniem', bays: 'Kamienica z szerokimi oknami', cottage: 'Niski dom', slab: 'Wielka płyta', 'slab-painted': 'Wielka płyta malowana', 'slab-modern': 'Nowy blok', brick: 'Cegła', glass: 'Szkło', 'glass-bands': 'Szklane pasy', metal: 'Blacha', smooth: 'Gładka ściana',
  'roof-felt': 'Papa', 'roof-tiles': 'Dachówka czerwona', 'roof-dark-tiles': 'Dachówka ciemna', 'roof-brown-tiles': 'Dachówka brązowa',
  grass: 'Trawa', forest: 'Las', farmland: 'Pole', residential: 'Teren osiedla', industrial: 'Teren przemysłowy', pitch: 'Boisko', allotments: 'Ogródki działkowe', sand: 'Piasek', paved: 'Plac', cemetery: 'Cmentarz', railway: 'Teren kolejowy',
  asphalt: 'Asfalt', service: 'Droga dojazdowa', promenade: 'Deptak', track: 'Droga gruntowa', pavement: 'Chodnik',
};
