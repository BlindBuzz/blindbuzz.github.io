// GéoBuzz : projection du fond de carte, distances et points (règles pures).

/** Même projection (Miller) que tools/carte.mjs : 10000 unités de large, du 84e degré nord au 58e degré sud */
export const L = 10000;
const NORD = 84;
const mil = (lat: number) => 1.25 * Math.log(Math.tan(Math.PI / 4 + (0.4 * lat * Math.PI) / 180));
const TETE = mil(NORD);
export const versX = (lon: number) => ((lon + 180) / 360) * L;
export const versY = (lat: number) => ((TETE - mil(lat)) / (2 * Math.PI)) * L;
/** `x` peut dépasser les bords : la carte fait le tour du monde */
export const versLon = (x: number) => ((((x / L) % 1) + 1) % 1) * 360 - 180;
export const versLat = (y: number) => ((Math.atan(Math.exp((TETE - (y / L) * 2 * Math.PI) / 1.25)) - Math.PI / 4) * 180) / (0.4 * Math.PI);

/** Distance à vol d'oiseau, en km */
export function distance(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const r = Math.PI / 180;
  const a = Math.sin(((lat2 - lat1) * r) / 2) ** 2 + Math.cos(lat1 * r) * Math.cos(lat2 * r) * Math.sin(((lon2 - lon1) * r) / 2) ** 2;
  return 12742 * Math.asin(Math.min(1, Math.sqrt(a)));
}

/** 10 points à moins de 60 km, 7 vers 450 km, 4 vers 1100 km, 1 vers 2300 km, 0 au-delà de 3600 km */
export const pointsCarte = (km: number) => Math.round(10 * Math.exp(-km / 1200));
/** Bonus de la personne la plus proche */
export const BONUS_PROCHE = 2;

export const fmtKm = (km: number) => (km < 10 ? 'pile dessus' : `${(km < 100 ? Math.round(km) : Math.round(km / 10) * 10).toLocaleString('fr-FR')} km`);

export const lirePoint = (v: string): [number, number] | null => {
  const m = /^(-?\d{1,2}(?:\.\d{1,3})?),(-?\d{1,3}(?:\.\d{1,3})?)$/.exec(v);
  if (!m) return null;
  const lat = Number(m[1]), lon = Number(m[2]);
  return Math.abs(lat) <= 85 && Math.abs(lon) <= 180 ? [lat, lon] : null;
};
