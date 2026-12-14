import { collection, getDocs, doc, updateDoc, query, where } from 'firebase/firestore';
import { db } from './firebase';
import { AppUser, UserRole, Gender, Preferences } from '../types';

export async function setUserRoles(
  uid: string,
  roles: UserRole[],
  primaryRole: UserRole,
  managedSynagogueIds: string[],
  managedRestaurantIds: string[],
): Promise<void> {
  await updateDoc(doc(db, 'users', uid), {
    roles,
    role: primaryRole,
    managedSynagogueIds,
    managedRestaurantIds,
  });
}

export async function getAllUsers(): Promise<AppUser[]> {
  const snap = await getDocs(collection(db, 'users'));
  return snap.docs.map((d) => ({ ...d.data() } as AppUser));
}

export async function getUsersByCity(cityId: string): Promise<AppUser[]> {
  const q = query(collection(db, 'users'), where('cityId', '==', cityId));
  const snap = await getDocs(q);
  return snap.docs.map((d) => ({ ...d.data() } as AppUser));
}

/**
 * Accounts whose ADMIN city is `cityId`. Keyed on homeCityId, not cityId: that is
 * the field the users read rule checks, so this query is allowed for a city
 * admin / domain manager of that city, where one on cityId would be refused.
 */
export async function getUsersByHomeCity(cityId: string): Promise<AppUser[]> {
  const q = query(collection(db, 'users'), where('homeCityId', '==', cityId));
  const snap = await getDocs(q);
  return snap.docs.map((d) => ({ ...d.data() } as AppUser));
}

// Exact match only — email casing must match what the user registered with.
export async function getUserByEmail(email: string): Promise<AppUser | null> {
  const q = query(collection(db, 'users'), where('email', '==', email));
  const snap = await getDocs(q);
  return snap.empty ? null : ({ ...snap.docs[0].data() } as AppUser);
}

export async function setUserRole(uid: string, role: UserRole): Promise<void> {
  await updateDoc(doc(db, 'users', uid), { role });
}

export async function setManagedSynagogues(uid: string, ids: string[]): Promise<void> {
  await updateDoc(doc(db, 'users', uid), { managedSynagogueIds: ids });
}

export async function setManagedRestaurants(uid: string, ids: string[]): Promise<void> {
  await updateDoc(doc(db, 'users', uid), { managedRestaurantIds: ids });
}

// Reverse lookup — a business doesn't carry its managers' uids itself, only each
// user carries the businesses they manage, so listing "who manages this business"
// means querying from the users side.
export async function getBusinessManagers(businessId: string): Promise<AppUser[]> {
  const q = query(collection(db, 'users'), where('managedRestaurantIds', 'array-contains', businessId));
  const snap = await getDocs(q);
  return snap.docs.map((d) => ({ ...d.data() } as AppUser));
}

export async function updateUserCity(uid: string, cityId: string): Promise<void> {
  await updateDoc(doc(db, 'users', uid), { cityId });
}

// Relocates the user's permanent home city (not just the personal browsing preference) —
// this also repoints which city's eruv/kashrut push alerts they receive, so cityId is
// kept in sync rather than left pointing at wherever they were last browsing.
export async function updateUserHomeCity(uid: string, cityId: string): Promise<void> {
  await updateDoc(doc(db, 'users', uid), { cityId, homeCityId: cityId });
}

// Which of the tenant's areas this resident lives in. Unlike homeCityId this
// carries no admin-jurisdiction meaning and no city_admin restriction — it is
// a plain personal fact, freely self-editable by anyone (the Firestore rule's
// self-edit branch blocks a fixed list of privileged fields and allows
// everything else, so this needed no rule change to be writable).
export async function updateUserGender(uid: string, gender: Gender): Promise<void> {
  await updateDoc(doc(db, 'users', uid), { gender });
}

export async function updateUserAvatar(uid: string, avatar: string): Promise<void> {
  await updateDoc(doc(db, 'users', uid), { avatar });
}

export async function updateUserFavoriteCities(uid: string, cityIds: string[]): Promise<void> {
  await updateDoc(doc(db, 'users', uid), { favoriteCityIds: cityIds });
}

export async function updateUserPreferences(uid: string, preferences: Partial<Preferences>): Promise<void> {
  await updateDoc(doc(db, 'users', uid), { preferences });
}

export async function updateUserHomeArea(uid: string, areaId: string): Promise<void> {
  await updateDoc(doc(db, 'users', uid), { homeAreaId: areaId });
}
