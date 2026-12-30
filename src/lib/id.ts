/** Collision-resistant ids that work as Firestore document ids or Mongo string ids. */
export function createId(prefix: string): string {
  const random =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '')
      : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 12)}`;
  return `${prefix}_${random.slice(0, 20)}`;
}

export function nowTimestamp(): string {
  return new Date().toISOString();
}
