export interface CityCoords {
  lat: number;
  lng: number;
}

export const CITY_COORDS: Record<string, CityCoords> = {
  Bengaluru: { lat: 12.9716, lng: 77.5946 },
  Mumbai: { lat: 19.076, lng: 72.8777 },
  Delhi: { lat: 28.6139, lng: 77.209 },
  Hyderabad: { lat: 17.385, lng: 78.4867 },
  Chennai: { lat: 13.0827, lng: 80.2707 },
  Pune: { lat: 18.5204, lng: 73.8567 },
};

export const SUPPORTED_CITIES = Object.keys(CITY_COORDS);

export function getCityCoords(city: string): CityCoords {
  const exact = CITY_COORDS[city];
  if (exact) return exact;
  const matchedKey = SUPPORTED_CITIES.find(
    (c) => c.toLowerCase() === city.trim().toLowerCase()
  );
  return matchedKey ? CITY_COORDS[matchedKey] : CITY_COORDS.Bengaluru;
}

export function normalizeCityName(city: string): string {
  const matchedKey = SUPPORTED_CITIES.find(
    (c) => c.toLowerCase() === city.trim().toLowerCase()
  );
  return matchedKey ?? city.trim();
}
