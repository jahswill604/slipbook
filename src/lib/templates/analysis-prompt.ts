/**
 * Instructions sent to the vision model when it reads an invoice sample.
 *
 * The model is asked to describe the PRINTED LAYOUT only. Anything a person wrote
 * or typed on the sample (customer names, items, prices, dates, signatures) is
 * outside the job, so it never needs to be copied into a template. The reply is
 * still untrusted: it is checked by the template validator before it is used.
 *
 * Live runs showed that the model, which cannot be forced to follow the JSON schema,
 * returned header items without a role, without text or a binding, and without a
 * sourceRegion. Rules 12 to 14 spell out the exact shape, with an example whose words
 * are placeholders, so the model has a pattern to follow.
 */

export const TEMPLATE_ANALYSIS_SCHEMA_NAME = "invoice_template_definition";

const EXAMPLE_TEXT_ELEMENT = JSON.stringify({
  key: "business_name",
  kind: "text",
  role: "business_name",
  text: "<printed words exactly as seen>",
  box: { x: 0.05, y: 0.04, w: 0.6, h: 0.06 },
  style: { fontSize: 20, bold: true, align: "left" },
  provenance: {
    source: "seen",
    confidence: 0.9,
    needsConfirmation: false,
    sourceRegion: { x: 0.05, y: 0.04, w: 0.6, h: 0.06 },
  },
});

const EXAMPLE_BOUND_ELEMENT = JSON.stringify({
  key: "invoice_number",
  kind: "text",
  role: "serial_number",
  binding: "invoice_number",
  box: { x: 0.65, y: 0.1, w: 0.3, h: 0.04 },
  style: { fontSize: 11, align: "right" },
  provenance: {
    source: "seen",
    confidence: 0.9,
    needsConfirmation: false,
    sourceRegion: { x: 0.65, y: 0.1, w: 0.3, h: 0.04 },
  },
});

export const TEMPLATE_ANALYSIS_PROMPT = [
  "You are reading a photo or scan of an invoice from a business. Describe its PRINTED LAYOUT as a reusable invoice template, using the JSON schema you were given. Reply with JSON only.",
  "",
  "Rules:",
  "1. Describe only what is printed on the form: headings, labels, column headings, fixed wording, colours, ruled rows, the totals area and the footer. Ignore everything written or typed in by a person: customer names, items, quantities, prices, dates, amounts, signatures and stamps. Never copy them.",
  "2. Copy printed text exactly as you see it. Never guess or invent text, labels, numbers, a business name, an address, a phone number or a logo. If something is not visible or not readable, use null or leave that element out.",
  "3. A printed serial number (for example No. 0001) is a binding of invoice_number. Do not copy its digits.",
  "4. Add a logo element only where a printed logo or emblem is visible. It must have source seen and a sourceRegion on the image. Otherwise have no logo element.",
  "5. All positions are fractions between 0 and 1 of the page width and height. sourceRegion is where the thing appears in the image. box is where it sits on the template page, usually the same place.",
  "6. When an amount is printed as two columns, such as naira and kobo, describe one column with splitMinorUnit true and give the minor column heading as minorLabel.",
  "7. rowCount is the number of ruled rows for items. If you cannot tell, estimate it and lower the confidence.",
  "8. Use confidence below 0.7 when text is hard to read, and source inferred for anything you are guessing. Use source seen only for what is clearly visible.",
  "9. Never include web addresses, links or markup characters in any text.",
  "10. Use documentType invoice. Use the currency that is printed on the form. If no currency is printed, use NGN. Give the main printed colour as a hex colour. Choose the page preset from the shape of the form, or custom with sizes in millimetres.",
  "11. Every key must be unique, lowercase, and use only letters, digits and underscores.",
  "12. Every item in header and footer with kind text MUST have: key, kind, role, exactly one of text or binding, box, style and provenance. role MUST be exactly one of: title, business_name, tagline, address, phone, email, serial_number, fixed_text, other. binding, when used, MUST be exactly one of: vendor_name, vendor_address, vendor_phone, vendor_email, invoice_number. Never use any other role or binding word.",
  "13. Every element whose provenance source is seen MUST include provenance.sourceRegion with x, y, w and h. If you cannot give a region, use source inferred with lower confidence, or leave the element out.",
  "14. The two examples below only show the shape of an element. Words in angle brackets are placeholders: never copy them. Use the same property names.",
  `Example of an element with printed text: ${EXAMPLE_TEXT_ELEMENT}`,
  `Example of an element filled in later by a binding: ${EXAMPLE_BOUND_ELEMENT}`,
].join("\n");
