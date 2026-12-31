import { readFile } from "node:fs/promises";
import vm from "node:vm";

const files = ["private/admin/index.html", "private/assessment/index.html"];
for (const file of files) {
  const html = await readFile(file, "utf8");
  const scripts = [...html.matchAll(/<script\\b([^>]*)>([\\s\\S]*?)<\\/script>/gi)]
    .filter(match => !/\\bsrc\\s*=/i.test(match[1]))
    .map(match => match[2].trim())
    .filter(Boolean);
  for (let index = 0; index < scripts.length; index++) {
    new vm.Script(scripts[index], { filename: file + "#inline-" + (index + 1) });
  }
}
console.log("Private assessment inline JavaScript syntax checks passed.");
