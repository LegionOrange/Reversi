import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const scriptDirectory = dirname(fileURLToPath(import.meta.url));
const repository = join(scriptDirectory, "..", "..");
const encodedDirectory = join(scriptDirectory, "encoded");
const outputDirectory = join(repository, "public", "materials", "felt");
const manifest = JSON.parse(readFileSync(join(outputDirectory, "felt-manifest.json"), "utf8"));
mkdirSync(outputDirectory, { recursive: true });

for (const name of Object.keys(manifest.files)) {
  const singlePath = join(encodedDirectory, `${name}.b64`);
  const partPrefix = `${name}.b64.`;
  const parts = readdirSync(encodedDirectory)
    .filter((entry) => entry.startsWith(partPrefix) && /^\d{3}$/.test(entry.slice(partPrefix.length)))
    .sort();
  const hasSingle = existsSync(singlePath);
  if (parts.length && hasSingle) throw new Error(`${name}: both single and chunked base64 sources exist`);
  if (!parts.length && !hasSingle) throw new Error(`${name}: no encoded source found`);

  const binaries = parts.length
    ? parts.map((part) => Buffer.from(readFileSync(join(encodedDirectory, part), "utf8").replace(/\s/g, ""), "base64"))
    : [Buffer.from(readFileSync(singlePath, "utf8").replace(/\s/g, ""), "base64")];
  const binary = Buffer.concat(binaries);
  const expected = manifest.files[name];
  if (binary.length !== expected.bytes) {
    throw new Error(`${name}: decoded ${binary.length} bytes, expected ${expected.bytes}`);
  }
  const digest = createHash("sha256").update(binary).digest("hex");
  if (digest !== expected.sha256) throw new Error(`${name}: decoded SHA-256 does not match the manifest`);
  writeFileSync(join(outputDirectory, name), binary);
  console.log(`${name}: restored ${binary.length} bytes from ${binaries.length} source${binaries.length === 1 ? "" : "s"}`);
}