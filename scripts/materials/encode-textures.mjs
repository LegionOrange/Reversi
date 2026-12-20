import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const scriptDirectory = dirname(fileURLToPath(import.meta.url));
const repository = join(scriptDirectory, "..", "..");
const inputDirectory = join(repository, "public", "materials", "felt");
const outputDirectory = join(scriptDirectory, "encoded");
const manifest = JSON.parse(readFileSync(join(inputDirectory, "felt-manifest.json"), "utf8"));
mkdirSync(outputDirectory, { recursive: true });

for (const name of Object.keys(manifest.files)) {
  const binary = readFileSync(join(inputDirectory, name));
  const encoded = binary.toString("base64").replace(/.{76}/g, "$&\n");
  writeFileSync(join(outputDirectory, `${name}.b64`), `${encoded.trimEnd()}\n`);
  console.log(`${name}: ${binary.length} bytes -> ${encoded.trimEnd().length} base64 characters`);
}
