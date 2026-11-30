import { PDFDocument, StandardFonts, type PDFFont } from "pdf-lib";
import { Effect, Layer } from "effect";

import { ClaimFormFillError } from "@/lib/errors";

import {
  ClaimFormFiller,
  type ClaimFormFillInput,
  type ClaimFormFillerShape,
} from "../../application/ports/claim-form-filler";
import { CLAIM_FORM_TEMPLATE_FIELDS } from "../../domain/claim-form";

const FONT_SIZE = 9;
const LINE_HEIGHT = FONT_SIZE + 2;
const MAX_LINES = 8;
const HORIZONTAL_PADDING = 6;
const VERTICAL_PADDING = 6;

const ASCII_FALLBACKS: Record<string, string> = {
  "\u2014": "-",
  "\u2013": "-",
  "\u2018": "'",
  "\u2019": "'",
  "\u201c": '"',
  "\u201d": '"',
  "\u2026": "...",
  "\u00a0": " ",
};

/**
 * pdf-lib standard fonts are WinAnsi. Extracted text can contain glyphs that
 * cannot be encoded, and `setText` would throw mid-fill. Map the common ones and
 * drop anything else to a visible replacement.
 */
export function sanitizeForStandardFont(text: string, font: PDFFont): string {
  const cache = new Map<string, string>();
  let output = "";

  for (const char of text) {
    const mapped = cache.get(char) ?? mapChar(char, font);

    cache.set(char, mapped);
    output += mapped;
  }

  return output;
}

function mapChar(char: string, font: PDFFont): string {
  if (char === "\n") {
    return "\n";
  }

  const fallback = ASCII_FALLBACKS[char];

  if (fallback !== undefined) {
    return fallback;
  }

  try {
    font.encodeText(char);
    return char;
  } catch {
    return "?";
  }
}

/**
 * pdf-lib multiline fields split on explicit newlines; they do not wrap. Wrap
 * here so a long description stays inside its box.
 */
export function wrapText(input: {
  text: string;
  font: PDFFont;
  maxWidth: number;
  maxLines?: number;
}): string {
  const maxLines = input.maxLines ?? MAX_LINES;
  const words = input.text
    .replace(/\s+/g, " ")
    .trim()
    .split(" ")
    .filter(Boolean);
  const lines: string[] = [];
  let current = "";

  for (const word of words) {
    const candidate = current.length === 0 ? word : `${current} ${word}`;

    if (input.font.widthOfTextAtSize(candidate, FONT_SIZE) <= input.maxWidth) {
      current = candidate;
      continue;
    }

    if (current.length > 0) {
      lines.push(current);
      current = "";
    }

    if (input.font.widthOfTextAtSize(word, FONT_SIZE) > input.maxWidth) {
      lines.push(`${word.slice(0, Math.max(1, word.length - 1))}…`);
      continue;
    }

    current = word;
  }

  if (current.length > 0) {
    lines.push(current);
  }

  if (lines.length <= maxLines) {
    return lines.join("\n");
  }

  const kept = lines.slice(0, maxLines);

  kept[maxLines - 1] = `${kept[maxLines - 1].replace(/…$/, "")}…`;

  return kept.join("\n");
}

export const PdfLibClaimFormFillerLive = Layer.succeed(ClaimFormFiller, {
  fill: (input: ClaimFormFillInput) =>
    Effect.tryPromise({
      try: async () => {
        const document = await PDFDocument.load(input.templateBytes);
        const subject = document.getSubject();

        if (subject !== input.templateVersion) {
          throw new ClaimFormFillError({
            message: `The claim form template is ${subject ?? "unknown"}, expected ${input.templateVersion}.`,
            reason: "TEMPLATE_MISMATCH",
          });
        }

        const form = document.getForm();
        const fieldNames = form.getFields().map((field) => field.getName());
        const expected = [...CLAIM_FORM_TEMPLATE_FIELDS].sort();

        if (
          fieldNames.length !== expected.length ||
          [...fieldNames].sort().some((name, index) => name !== expected[index])
        ) {
          throw new ClaimFormFillError({
            message:
              "The claim form template fields do not match the configured fields.",
            reason: "TEMPLATE_MISMATCH",
          });
        }

        const font = await document.embedFont(StandardFonts.Helvetica);

        for (const [name, rawValue] of Object.entries(input.values)) {
          const field = form.getTextField(name);
          const value = sanitizeForStandardFont(rawValue, font);
          const widget = field.acroField.getWidgets()[0];
          const rectangle = widget?.getRectangle();
          const isMultiline = field.isMultiline();
          const text =
            isMultiline && rectangle !== undefined
              ? wrapText({
                  text: value,
                  font,
                  maxWidth: rectangle.width - HORIZONTAL_PADDING * 2,
                  maxLines: Math.max(
                    1,
                    Math.floor(
                      (rectangle.height - VERTICAL_PADDING * 2) / LINE_HEIGHT,
                    ),
                  ),
                })
              : value.replace(/\n/g, " ");

          field.setText(text);
        }

        form.updateFieldAppearances(font);
        form.flatten();

        return document.save();
      },
      catch: (cause) =>
        cause instanceof ClaimFormFillError
          ? cause
          : new ClaimFormFillError({
              message: "Could not fill the claim form template.",
              reason: "PDF_FAILED",
              cause,
            }),
    }),
} satisfies ClaimFormFillerShape);
