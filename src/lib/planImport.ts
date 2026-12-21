// Reading the file another AI made of a plan (see shared/planFile.ts).

import { extractText } from "./extract";

/** The text in a plan file. Throws with a message for the writer. */
export async function planFileText(file: File): Promise<string> {
  if (/\.docx$/i.test(file.name)) return (await extractText(file)).text;
  if (/\.(?:pdf|doc|rtf|odt|png|jpe?g|pages)$/i.test(file.name))
    throw new Error("Ask the AI for a Markdown (.md) or text file, or paste its answer here.");
  if (file.size > 2_000_000) throw new Error("That file is too big to be a plan.");
  return file.text();
}
