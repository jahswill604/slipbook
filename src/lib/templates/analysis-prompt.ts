/**
 * Instructions sent to the vision model when it reads an invoice sample.
 *
 * The model is asked to describe the PRINTED LAYOUT only. Anything a person wrote
 * or typed on the sample (customer names, items, prices, dates, signatures) is
 * outside the job, so it never needs to be copied into a template. The reply is
 * still untrusted: it is checked by the template validator before it is used.
 */

export const TEMPLATE_ANALYSIS_SCHEMA_NAME = "invoice_template_definition";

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
].join("\n");
