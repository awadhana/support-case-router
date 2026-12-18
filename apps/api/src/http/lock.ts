/**
 * Runs work for the same key one at a time, in arrival order. Used so that the version
 * check and the write of an edit cannot interleave with another edit of the same record
 * (DL-22). In-process only, so v1 assumes a single API instance.
 */
export class KeyedLock {
  private readonly tails = new Map<string, Promise<unknown>>();

  async run<T>(key: string, work: () => Promise<T>): Promise<T> {
    const previous = this.tails.get(key) ?? Promise.resolve();
    const current = previous.catch(() => undefined).then(work);
    this.tails.set(key, current);
    try {
      return await current;
    } finally {
      if (this.tails.get(key) === current) this.tails.delete(key);
    }
  }
}
