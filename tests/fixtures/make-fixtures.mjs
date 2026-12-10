// Writes the source fixtures the e2e test uploads: a two-page PDF and a .docx.
// Run once with `node tests/fixtures/make-fixtures.mjs`; the outputs are kept in git.
import { writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const JSZip = require("jszip"); // comes with mammoth

// ---- PDF: two pages of plain Helvetica text, with a correct xref table.
const pages = [
  [
    "Hybrid Work and Hidden Costs",
    "By Ruiz (2022)",
    "Employees who worked from home spent an average of 600 dollars a year on equipment and utilities.",
    "Employers rarely reimbursed these home office costs, according to a survey of 2,000 workers.",
  ],
  [
    "However, most workers said the saved commuting time outweighed the extra household costs.",
    "Home office spending was highest among junior staff with the lowest salaries.",
  ],
];
const esc = (s) => s.replace(/[\\()]/g, (c) => "\\" + c);
const objects = [];
objects[1] = "<< /Type /Catalog /Pages 2 0 R >>";
objects[3] = "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>";
const kids = [];
pages.forEach((lines, i) => {
  const pageId = 4 + i * 2;
  const contentId = pageId + 1;
  kids.push(`${pageId} 0 R`);
  const stream = ["BT", "/F1 11 Tf", "14 TL", "50 780 Td", ...lines.map((l) => `(${esc(l)}) Tj T*`), "ET"].join("\n");
  objects[pageId] =
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 842] /Resources << /Font << /F1 3 0 R >> >> /Contents ${contentId} 0 R >>`;
  objects[contentId] = `<< /Length ${Buffer.byteLength(stream)} >>\nstream\n${stream}\nendstream`;
});
objects[2] = `<< /Type /Pages /Kids [${kids.join(" ")}] /Count ${pages.length} >>`;
let pdf = "%PDF-1.4\n";
const offsets = [];
for (let id = 1; id < objects.length; id++) {
  offsets[id] = Buffer.byteLength(pdf);
  pdf += `${id} 0 obj\n${objects[id]}\nendobj\n`;
}
const xref = Buffer.byteLength(pdf);
pdf += `xref\n0 ${objects.length}\n0000000000 65535 f \n`;
for (let id = 1; id < objects.length; id++) pdf += `${String(offsets[id]).padStart(10, "0")} 00000 n \n`;
pdf += `trailer\n<< /Size ${objects.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
writeFileSync(join(here, "ruiz-2022.pdf"), pdf, "latin1");

// ---- DOCX: the three parts mammoth needs.
const paras = [
  "Training at a Distance",
  "By Okafor (2021)",
  "New hires who started remotely took four months longer to reach full productivity than office starters.",
  "Managers reported that informal questions, which teach most office norms, almost disappeared on video calls.",
];
const xmlEsc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
const zip = new JSZip();
zip.file(
  "[Content_Types].xml",
  `<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>`,
);
zip.file(
  "_rels/.rels",
  `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`,
);
zip.file(
  "word/document.xml",
  `<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${paras
    .map((p) => `<w:p><w:r><w:t xml:space="preserve">${xmlEsc(p)}</w:t></w:r></w:p>`)
    .join("")}</w:body></w:document>`,
);
writeFileSync(join(here, "okafor-2021.docx"), await zip.generateAsync({ type: "nodebuffer" }));
console.log("wrote ruiz-2022.pdf and okafor-2021.docx");
