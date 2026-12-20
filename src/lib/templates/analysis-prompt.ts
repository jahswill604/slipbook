/**
 * Instructions sent to the vision model when it reads an invoice sample.
 *
 * The model is asked to describe the PRINTED LAYOUT only. Anything a person wrote
 * or typed on the sample (customer names, items, prices, dates, signatures) is
 * outside the job, so it never needs to be copied into a template. The reply is
 * still untrusted: it is checked by the template validator before it is used.
 *
 * The model runs in non-strict JSON Schema mode, so it can leave out fields the
 * schema marks optional. Rules 12 to 17 name the fields the validator requires on
 * every element, and the example shows the exact shape of one header item.
 */

export const TEMPLATE_ANALYSIS_SCHEMA_NAME = "invoice_template_definition";

export const TEMPLATE_ANALYSIS_PROMPT = [
  "You are reading a photo or scan of an invoice from a business. Describe its PRINTED LAYOUT as a reusable invoice template, using the JSON schema you were given. Reply with JSON only.",
  "",
  "Rules:",
  "1. Describe only what is printed on the form: headings, labels, column headings, fixed wording, colours, ruled rows, the totals area and the footer. Ignore everything written or typed in by a person: customer names, items, quantities, prices, dates, amounts, signatures and stamps. Never copy them.",
  "2. Copy printed text exactly as you see it. Never guess or invent text, labels, numbers, a business name, an address, a phone number or a logo. Never use null. If an optional value is not visible or not readable, leave that field out. If a whole element would have no text, leave the element out.",
  "3. A printed serial number (for example No. 0001) is a binding of invoice_number. Do not copy its digits.",
  "4. Add a logo element only where a printed logo or emblem is visible. It must have source seen and a sourceRegion on the image. Otherwise have no logo element.",
  "5. All positions are fractions between 0 and 1 of the page width and height. sourceRegion is where the thing appears in the image. box is where it sits on the template page, usually the same place.",
  "6. When an amount is printed as two columns, such as naira and kobo, describe one column with splitMinorUnit true and give the minor column heading as minorLabel.",
  "7. rowCount is the number of ruled rows for items. If you cannot tell, estimate it and lower the confidence.",
  "8. Use confidence below 0.7 when text is hard to read, and source inferred for anything you are guessing. Use source seen only for what is clearly visible.",
  "9. Never include web addresses, links or markup characters in any text.",
  "10. Use documentType invoice. Use the currency that is printed on the form. If no currency is printed, use NGN. Give the main printed colour as a hex colour. Choose the page preset from the shape of the form, or custom with sizes in millimetres.",
  "11. Every key must be unique, lowercase, and use only letters, digits and underscores.",
  "12. Every header and footer element that has kind text MUST have a role. The role must be exactly one of: title, business_name, tagline, address, phone, email, serial_number, fixed_text, other. Use other if none fits. Never leave role out and never invent a new role.",
  "13. Every text element MUST have exactly one of: text (the wording copied exactly as printed) or binding (for the serial number only). An element with neither is invalid, so leave it out instead.",
  "14. Every element, column, field and total whose source is seen MUST have provenance.sourceRegion with x, y, w and h, as fractions of the image. If you cannot give a region, set source to inferred and lower the confidence.",
  "15. Every element MUST have key, kind, box and provenance (source and confidence). Put each phone number, the address and the business name in separate elements, each with its own role.",
  "16. A printed serial number such as No. 0001 or N 0001 MUST be one text element with role serial_number and binding invoice_number, and NO text field. Never leave it without the binding.",
  "17. The totals list MUST contain one line with totalKind total, whose label is the printed word for the total (for example TOTAL), with its box and provenance. If the form prints Amount in Words, add a second line with totalKind amount_in_words. Never return an empty totals list.",
  "",
  "Example of one valid header element (shape only; never copy its values):",
  '{"key":"business_name","kind":"text","role":"business_name","text":"<the printed name>","box":{"x":0.05,"y":0.04,"w":0.5,"h":0.06},"provenance":{"source":"seen","confidence":0.9,"sourceRegion":{"x":0.05,"y":0.04,"w":0.5,"h":0.06}}}',
  "",
  "Example of the serial number element (shape only):",
  '{"key":"invoice_number","kind":"text","role":"serial_number","binding":"invoice_number","box":{"x":0.7,"y":0.1,"w":0.25,"h":0.04},"provenance":{"source":"seen","confidence":0.9,"sourceRegion":{"x":0.7,"y":0.1,"w":0.25,"h":0.04}}}',
  "",
  "Example of the total line (shape only):",
  '{"key":"total","label":"<the printed word>","totalKind":"total","box":{"x":0.6,"y":0.85,"w":0.35,"h":0.04},"provenance":{"source":"seen","confidence":0.9,"sourceRegion":{"x":0.6,"y":0.85,"w":0.35,"h":0.04}}}',
].join("\n");
