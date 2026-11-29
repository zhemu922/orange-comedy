import assert from "node:assert/strict";
import { test } from "node:test";
import { loadTypeScriptModule } from "./typescript-loader.mjs";

const { isPublicAddress } = await loadTypeScriptModule("src/server/research/public-network.ts");

test("public research transport rejects private, loopback and reserved address ranges", () => {
  for (const address of [
    "127.0.0.1",
    "10.0.0.1",
    "172.16.1.1",
    "192.168.1.1",
    "169.254.169.254",
    "100.64.0.1",
    "198.18.0.1",
    "192.0.2.1",
    "::1",
    "fe80::1",
    "fc00::1",
    "::ffff:127.0.0.1",
    "2001:db8::1",
    "not-an-ip",
  ]) {
    assert.equal(isPublicAddress(address), false, address);
  }
  for (const address of ["8.8.8.8", "1.1.1.1", "2606:4700:4700::1111"]) {
    assert.equal(isPublicAddress(address), true, address);
  }
});
