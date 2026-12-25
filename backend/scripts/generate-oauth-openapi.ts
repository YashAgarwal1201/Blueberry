import fs from "fs";
import path from "path";
import { buildOAuthOpenApiSpec } from "../src/schemas/oauthApi";

const outPath = path.resolve(process.cwd(), "openapi", "oauth-v1.json");
const specJson = JSON.stringify(buildOAuthOpenApiSpec(), null, 2) + "\n";

if (process.argv.includes("--check")) {
  if (!fs.existsSync(outPath)) {
    console.error(`Missing OpenAPI spec at ${outPath}. Run: npm run generate:oauth-openapi`);
    process.exit(1);
  }
  const existing = fs.readFileSync(outPath, "utf8");
  if (existing !== specJson) {
    console.error(`OpenAPI spec drift detected in ${outPath}. Run: npm run generate:oauth-openapi`);
    process.exit(1);
  }
  console.log(`OK: ${outPath} is up to date.`);
} else {
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, specJson, "utf8");
  console.log(`Generated ${outPath}`);
}

