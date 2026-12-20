import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const scriptDirectory = dirname(fileURLToPath(import.meta.url));
const repository = join(scriptDirectory, "..", "..");
const encodedDirectory = join(scriptDirectory, "encoded");
const outputDirectory = join(repository, "public", "materials", "felt");
const manifest = JSON.parse(readFileSync(join(outputDirectory, "felt-manifest.json"), "utf8"));
mkdirSync(outputDirectory, { recursive: true });

for (const name of Object.keys(manifest.files)) {
  const encoded = readFileSync(join(encodedDirectory, `${name}.b64`), "utf8").replace(/\s/g, "");
  const binary = Buffer.from(encoded, "base64");
  const expected = manifest.files[name];
  if (binary.length !== expected.bytes) {
    throw new Error(`${name}: decoded ${binary.length} bytes, expected ${expected.bytes}`);
  }
  const digest = createHash("sha256").update(binary).digest("hex");
  if (digest !== expected.sha256) throw new Error(`${name}: decoded SHA-256 does not match the manifest`);
  writeFileSync(join(outputDirectory, name), binary);
  console.log(`${name}: restored ${binary.length} bytes`);
}
