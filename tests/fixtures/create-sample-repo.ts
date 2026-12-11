// Usage: pnpm fixture [target-directory]
// Creates the Shop sample Git repository with one branch per acceptance scenario.
import os from "node:os";
import path from "node:path";
import { createSampleRepo } from "./scenarios.ts";

const target = path.resolve(process.argv[2] ?? path.join(os.tmpdir(), "naming-review-sample"));
const repo = createSampleRepo(target);
console.log(`Sample repository created at ${repo.root}`);
console.log(`Select ${path.join(repo.root, "Shop.sln")} or ${path.join(repo.root, "src", "Shop.Core", "Shop.Core.csproj")}`);
console.log(`Checked out: ${repo.demo.branch} (compare against main). Other branches: ${repo.scenarios.length} scenario/* branches.`);
