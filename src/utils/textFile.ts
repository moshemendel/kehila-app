/**
 * The large Hebrew texts ship as files of their own (*.dat, JSON inside), not
 * as part of the code: an over-the-air update then downloads only the files
 * that changed. A file is read the first time it is asked for.
 */
import { useEffect, useState } from 'react';
import { Asset } from 'expo-asset';
import { File } from 'expo-file-system';

const read = new Map<number, Promise<unknown>>();

export function readText<T>(asset: number): Promise<T> {
  let text = read.get(asset);
  if (!text) {
    text = Asset.fromModule(asset).downloadAsync()
      .then((a) => new File(a.localUri!).text())
      .then(JSON.parse);
    // A failed read is tried again the next time.
    text.catch(() => read.delete(asset));
    read.set(asset, text);
  }
  return text as Promise<T>;
}

/** What `load` brings, for the given key; `data` is undefined until it arrives. */
export function useText<T>(key: string | null, load: () => Promise<T>) {
  const [got, setGot] = useState<{ key: string; data?: T; failed?: boolean }>({ key: '' });
  useEffect(() => {
    if (key === null) return;
    let live = true;
    load().then(
      (data) => { if (live) setGot({ key, data }); },
      (e) => { console.warn('text file', key, e); if (live) setGot({ key, failed: true }); },
    );
    return () => { live = false; };
  }, [key]);
  const mine = got.key === key;
  return { data: mine ? got.data : undefined, failed: mine && !!got.failed };
}
