/**
 * Minyanim in mourners' homes (collection `shivaHouses`).
 *
 * A resident submits one as `pending`; it is public only after a content
 * manager approves it, because it puts a family's home address on screen. The
 * city's content manager needs no approval for their own. The
 * queries below mirror the rules: the public may only ask for approved ones.
 */
import {
  addDoc, collection, deleteDoc, doc, onSnapshot, query, serverTimestamp, updateDoc, where,
} from 'firebase/firestore';
import { db } from './firebase';
import { ShivaHouse } from '../types';

export type ShivaDraft = Omit<ShivaHouse, 'id' | 'status' | 'createdAt'>;

export function subscribeShivaHouses(
  cityId: string,
  status: ShivaHouse['status'],
  onData: (houses: ShivaHouse[]) => void,
): () => void {
  return onSnapshot(
    query(collection(db, 'shivaHouses'), where('cityId', '==', cityId), where('status', '==', status)),
    (snap) => onData(snap.docs.map((d) => ({ ...(d.data() as Omit<ShivaHouse, 'id'>), id: d.id }))),
    // Nothing to show is the right answer for a list this one can't read.
    () => onData([]),
  );
}

export async function submitShivaHouse(draft: ShivaDraft, publish: boolean): Promise<void> {
  const status = publish ? 'approved' : 'pending';
  await addDoc(collection(db, 'shivaHouses'), { ...draft, status, createdAt: serverTimestamp() });
}

export const approveShivaHouse = (id: string) => updateDoc(doc(db, 'shivaHouses', id), { status: 'approved' });

export const removeShivaHouse = (id: string) => deleteDoc(doc(db, 'shivaHouses', id));
