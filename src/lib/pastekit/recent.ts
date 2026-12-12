// Persist validated choice IDs only. The picker can still work without storage.
export function recentChoices<T extends string>(
  key: string,
  valid: (id: string) => id is T,
  limit: number,
) {
  let ids: T[] = [];
  return {
    read() {
      try {
        const raw: unknown = JSON.parse(localStorage.getItem(key) ?? "[]");
        if (Array.isArray(raw))
          ids = [
            ...new Set(raw.filter((id): id is T => typeof id === "string" && valid(id))),
          ].slice(0, limit);
      } catch {
        /* Storage is optional. */
      }
      return ids;
    },
    use(id: T) {
      ids = [id, ...ids.filter((value) => value !== id)].slice(0, limit);
      try {
        localStorage.setItem(key, JSON.stringify(ids));
      } catch {
        /* Session only. */
      }
      return ids;
    },
  };
}
