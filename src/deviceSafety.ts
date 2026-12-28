/** Only the app's generated evidence filenames can resolve to disk. */
export function evidencePath(documentDirectory: string | null | undefined, ref: unknown): string | null {
  if (!documentDirectory || typeof ref !== 'string') return null;
  const match = /^vl:([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(?:jpe?g|png|heic|heif|webp))$/i.exec(ref);
  if (!match || match[0] !== ref) return null;
  return documentDirectory.replace(/\/+$/, '') + '/valueloop/' + match[1];
}

/** Serialize replacement of one shared native resource. A failure must not poison subsequent updates. */
export function serialTaskQueue() {
  let tail: Promise<void> = Promise.resolve();
  return <T>(work: () => Promise<T>): Promise<T> => {
    const result = tail.then(work);
    tail = result.then(() => undefined, () => undefined);
    return result;
  };
}
