import { doc, getDoc, getDocs, setDoc, deleteDoc, collection, updateDoc, deleteField } from 'firebase/firestore';
import { db } from './firebase';
import { City, TaharaRabbi } from '../types';
import type { ZmanimSettings } from '../utils/zmanim';

const COL = 'cities';

export async function getAllCities(): Promise<City[]> {
  const snap = await getDocs(collection(db, COL));
  return snap.docs.map((d) => ({ id: d.id, ...d.data() } as City));
}

export async function getCity(cityId: string): Promise<City | null> {
  const snap = await getDoc(doc(db, COL, cityId));
  if (!snap.exists()) return null;
  return { id: snap.id, ...snap.data() } as City;
}

export async function createCity(city: Omit<City, 'id'> & { id?: string }): Promise<string> {
  const id = city.id ?? city.name.toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, '');
  await setDoc(doc(db, COL, id), {
    name: city.name,
    country: city.country ?? '',
    timezone: city.timezone ?? 'Asia/Jerusalem',
    latitude: city.latitude,
    longitude: city.longitude,
  });
  return id;
}

export async function deleteCity(cityId: string): Promise<void> {
  await deleteDoc(doc(db, COL, cityId));
}

export async function updateCityElevation(cityId: string, elevation: number): Promise<void> {
  await updateDoc(doc(db, COL, cityId), { elevation });
}

export async function fetchElevationFromApi(lat: number, lon: number): Promise<number | null> {
  try {
    const url = `https://api.open-meteo.com/v1/elevation?latitude=${lat}&longitude=${lon}`;
    const res  = await fetch(url);
    if (!res.ok) return null;
    const json = await res.json();
    const elev = json?.elevation?.[0];
    return typeof elev === 'number' ? Math.round(elev) : null;
  } catch {
    return null;
  }
}

/**
 * Sets the zmanim method the city publishes by, and the line shown under it.
 * Written whole (not merged): a method is one definition, and a merge would
 * leave behind a rule the manager had just switched off.
 */
export async function updateCityZmanim(
  cityId: string,
  zmanimSettings: ZmanimSettings,
  zmanimNote: string,
  /** Keys of ZMANIM_CATALOG to show residents; null = the usual set (field removed). */
  zmanimShown: string[] | null,
): Promise<void> {
  const note = zmanimNote.trim();
  await updateDoc(doc(db, COL, cityId), {
    zmanimSettings,
    zmanimNote: note ? note : deleteField(),
    zmanimShown: zmanimShown ?? deleteField(),
  });
}

/** Replaces the whole list; empty removes the field. Empty values are dropped. */
export type RabbiListField = 'taharaRabbis' | 'halachaRabbis';

export async function updateTaharaRabbis(cityId: string, list: TaharaRabbi[], field: RabbiListField = 'taharaRabbis'): Promise<void> {
  const clean = list.map((r) => Object.fromEntries(
    Object.entries(r)
      .map(([k, v]) => [k, typeof v === 'string' ? v.trim() : v])
      .filter(([, v]) => v !== undefined && v !== null && v !== ''),
  ));
  await updateDoc(doc(db, COL, cityId), { [field]: clean.length ? clean : deleteField() });
}
