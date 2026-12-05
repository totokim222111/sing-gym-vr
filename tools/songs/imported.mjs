/** Recognize imported maps from their source metadata or generated IDs. */
export function importedRow(row) {
  return ['beatsaver', 'osu'].includes(row?.source?.kind) ||
    /^(?:bs-(?:[0-9a-f]{1,8}|x[0-9a-f]{10})|osu-(?:[0-9]{1,10}|x[0-9a-f]{10}))$/.test(String(row?.id));
}
