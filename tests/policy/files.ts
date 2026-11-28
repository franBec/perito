import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

export function sourceFiles(root = "src"): string[] {
  const files: string[] = [];

  const walk = (dir: string) => {
    for (const entry of readdirSync(dir)) {
      const path = join(dir, entry);
      const stat = statSync(path);

      if (stat.isDirectory()) {
        walk(path);
        continue;
      }

      if (path.endsWith(".ts") || path.endsWith(".tsx")) {
        files.push(relative(process.cwd(), path));
      }
    }
  };

  walk(root);

  return files.sort();
}

export function textOf(path: string): string {
  return readFileSync(path, "utf8");
}
