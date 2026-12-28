export function canDownloadBhajan(role: string): boolean {
  return role === "admin" || role === "sub_admin";
}
