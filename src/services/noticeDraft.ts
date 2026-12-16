/**
 * The hand-off with the web notice generator (collection `noticeDrafts`).
 *
 * The app creates an empty draft and opens the public page with its id; the page
 * leaves the finished notice in it; the app reads it back, the user confirms, and
 * only then is anything published. See the rules for who may touch a draft.
 */
import { addDoc, collection, deleteDoc, doc, getDocFromServer, serverTimestamp } from 'firebase/firestore';
import { db } from './firebase';
import { PrayerKind } from '../types';

export const NOTICE_PAGE = 'https://kehila-app.com/console/notice';
export const NOTICE_RETURN = 'kehila://notice';

export interface NoticePlace {
  address: string;
  times: { prayer: PrayerKind; time: string }[];
  visitingHours: string;
  phone: string;
}

export interface FinishedNotice {
  /** The picture of the notice, as a data URI. */
  image: string;
  notice: {
    familyName: string;
    deceasedName: string;
    mourners: string;
    dates: string[];
    places: NoticePlace[];
  };
}

export async function createNoticeDraft(userId: string): Promise<string> {
  const ref = await addDoc(collection(db, 'noticeDrafts'), { createdBy: userId, createdAt: serverTimestamp() });
  return ref.id;
}

/** The finished notice, or null when the page never sent one. */
export async function readNoticeDraft(id: string): Promise<FinishedNotice | null> {
  const data = (await getDocFromServer(doc(db, 'noticeDrafts', id))).data();
  return data?.image && data.notice ? (data as FinishedNotice) : null;
}

export const removeNoticeDraft = (id: string) => deleteDoc(doc(db, 'noticeDrafts', id)).catch(() => {});
