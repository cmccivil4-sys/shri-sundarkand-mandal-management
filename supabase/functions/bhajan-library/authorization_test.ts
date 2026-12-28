import { assertEquals } from "jsr:@std/assert@1";
import { canDownloadBhajan } from "./authorization.ts";

Deno.test("Admin and Co-Admin can download Bhajan files", () => {
  assertEquals(canDownloadBhajan("admin"), true);
  assertEquals(canDownloadBhajan("sub_admin"), true);
});

Deno.test("Member, User, anon and malformed roles cannot download", () => {
  for (const role of ["member", "user", "anon", "Admin", "", null, undefined, {}, 7]) {
    assertEquals(canDownloadBhajan(role), false);
  }
});
