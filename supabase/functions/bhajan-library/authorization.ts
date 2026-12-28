export function canDownloadBhajan(role: unknown): boolean {
  return role === "admin" || role === "sub_admin";
}
