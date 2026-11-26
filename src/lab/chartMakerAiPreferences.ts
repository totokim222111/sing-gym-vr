const wishKey = (scope: string, song: string) => 'vrgym.note.ai-wish.' + scope + ':' + encodeURIComponent(song);

export function aiPreferences(storage: Pick<Storage, 'getItem' | 'setItem'>) {
  const session = new Map<string, string>();
  function get(key: string) {
    if (session.has(key)) return session.get(key);
    try { return storage.getItem(key); } catch { return undefined; }
  }
  function put(key: string, value: string) {
    session.set(key, value);
    try { storage.setItem(key, value); } catch { /* Keep the session choice. */ }
  }
  return {
    wish: (scope: 'song' | 'inbox' | 'range', song: string) => get(wishKey(scope, song)) ?? '',
    setWish: (scope: 'song' | 'inbox' | 'range', song: string, value: string) => put(wishKey(scope, song), value),
  };
}

export function mountAiPreferences() {
  const prefs = aiPreferences({
    getItem: (key) => localStorage.getItem(key),
    setItem: (key, value) => localStorage.setItem(key, value),
  });
  return prefs;
}
