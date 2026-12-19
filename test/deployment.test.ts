import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const config = readFileSync(new URL("../vite.config.ts", import.meta.url), "utf8");
const workflow = readFileSync(new URL("../.github/workflows/build.yml", import.meta.url), "utf8");
const readme = readFileSync(new URL("../README.md", import.meta.url), "utf8");

test("Vite rewrites assets for the Reversi project Pages path", () => {
  assert.match(config, /base:\s*["']\/Reversi\/["']/);
});

test("Pages receives the production dist build after tests and build", () => {
  const testPosition = workflow.indexOf("npm test");
  const buildPosition = workflow.indexOf("- run: npm run build");
  const uploadPosition = workflow.indexOf("actions/upload-pages-artifact@");
  const deployPosition = workflow.indexOf("actions/deploy-pages@");

  assert.ok(testPosition >= 0, "The workflow must run tests");
  assert.ok(buildPosition > testPosition, "The production build must follow tests");
  assert.ok(uploadPosition > buildPosition, "The Pages artifact must follow the production build");
  assert.ok(deployPosition > uploadPosition, "Deployment must follow artifact upload");
  assert.match(workflow, /actions\/upload-pages-artifact@[0-9a-f]{40}[\s\S]*?path:\s*["']?\.\/dist["']?/);
  assert.match(workflow, /deploy:\n[\s\S]*?needs:\s*build/);
});

test("Pages deployment has the required permissions and never runs for pull requests", () => {
  assert.match(workflow, /pages:\s*write/);
  assert.match(workflow, /id-token:\s*write/);
  assert.match(workflow, /if:\s*github\.event_name\s*!=\s*['"]pull_request['"]/);
  assert.match(workflow, /name:\s*github-pages/);
  assert.match(workflow, /url:\s*\$\{\{\s*steps\.deployment\.outputs\.page_url\s*\}\}/);
  assert.match(readme, /Source[\s\S]*?GitHub Actions/);
  assert.match(readme, /Deploy from a branch/);
});
