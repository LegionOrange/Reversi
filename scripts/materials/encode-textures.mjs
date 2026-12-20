import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const scriptDirectory = dirname(fileURLToPath(import.meta.url));
const repository = join(scriptDirectory, "..", "..");
const inputDirectory = join(repository, "public", "materials", "felt");
const outputDirectory = join(scriptDirectory, "encoded");
const manifest = JSON.parse(readFileSync(join(inputDirectory, "felt-manifest.json"), "utf8"));
const CHUNK_BYTES = 720000;
// Four balanced normal-map sources replace the existing numbered set in place.
// Smaller text payloads also make connector retries less expensive.
const NORMAL_CHUNK_BYTES = 240000;
mkdirSync(outputDirectory, { recursive: true });

function wrappedBase64(binary) {
  const encoded = binary.toString("base64").replace(/.{76}/g, "$&\n");
  return `${encoded.trimEnd()}\n`;
}

for (const name of Object.keys(manifest.files)) {
  const binary = readFileSync(join(inputDirectory, name));
  const singlePath = join(outputDirectory, `${name}.b64`);
  const partPrefix = `${name}.b64.`;
  for (const entry of readdirSync(outputDirectory)) {
    if (entry.startsWith(partPrefix) && /^\d{3}$/.test(entry.slice(partPrefix.length))) {
      rmSync(join(outputDirectory, entry));
    }
  }

  const chunks = [];
  const chunkBytes = name === "felt-normal.webp" ? NORMAL_CHUNK_BYTES : CHUNK_BYTES;
  for (let offset = 0; offset < binary.length; offset += chunkBytes) {
    chunks.push(binary.subarray(offset, Math.min(binary.length, offset + chunkBytes)));
  }
  if (chunks.length <= 1) {
    writeFileSync(singlePath, wrappedBase64(binary));
    console.log(`${name}: ${binary.length} bytes -> one base64 source`);
    continue;
  }

  // Large lossless maps are split before base64 encoding so each text source
  // remains small enough for repository connectors. Decode concatenates the
  // binary chunks and verifies the complete file against the manifest.
  rmSync(singlePath, { force: true });
  chunks.forEach((chunk, index) => {
    const part = `${partPrefix}${String(index + 1).padStart(3, "0")}`;
    writeFileSync(join(outputDirectory, part), wrappedBase64(chunk));
  });
  console.log(`${name}: ${binary.length} bytes -> ${chunks.length} base64 sources`);
}
