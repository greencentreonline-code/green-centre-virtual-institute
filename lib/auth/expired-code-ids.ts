export function getExpiredCodeIds(codes: { id: string; expires_at: string | null }[]) {
  const now = Date.now();
  return codes
    .filter((code) => code.expires_at && new Date(code.expires_at).getTime() <= now)
    .map((code) => code.id);
}
