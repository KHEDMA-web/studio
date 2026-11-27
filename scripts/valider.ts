// Vérifie qu'un template et un mood respectent le format du studio : npx tsx scripts/valider.ts
import fs from "fs";
import { TemplateSchema, MoodSchema } from "../engine/schema";
for (const d of fs.readdirSync("templates")) {
  const r = TemplateSchema.safeParse(JSON.parse(fs.readFileSync(`templates/${d}/template.json`, "utf8")));
  console.log(r.success ? `✓ template ${d}` : `✗ template ${d}\n${r.error.message}`);
}
for (const f of fs.readdirSync("moods")) {
  const r = MoodSchema.safeParse(JSON.parse(fs.readFileSync(`moods/${f}`, "utf8")));
  console.log(r.success ? `✓ mood ${f}` : `✗ mood ${f}\n${r.error.message}`);
}
