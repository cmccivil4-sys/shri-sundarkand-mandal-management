import { assertEquals } from "jsr:@std/assert@1";
import { canDownloadBhajan } from "./authorization.ts";

Deno.test("Admin can download Bhajan documents", () => {
  assertEquals(canDownloadBhajan("admin"), true);
});

Deno.test("Co-Admin can download Bhajan documents", () => {
  assertEquals(canDownloadBhajan("sub_admin"), true);
});

Deno.test("Member cannot download Bhajan documents", () => {
  assertEquals(canDownloadBhajan("member"), false);
});

Deno.test("regular User cannot download Bhajan documents", () => {
  assertEquals(canDownloadBhajan("user"), false);
});

Deno.test("unknown and empty roles cannot download Bhajan documents", () => {
  assertEquals(canDownloadBhajan(""), false);
  assertEquals(canDownloadBhajan("owner"), false);
});
