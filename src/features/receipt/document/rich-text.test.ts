import { describe, expect, it } from "vitest";
import { parseRichText } from "./rich-text";

describe("parseRichText", () => {
  it("splits lines and plain text", () => {
    expect(parseRichText("Hello\nWorld")).toEqual([[{ text: "Hello", bold: false, italic: false }], [{ text: "World", bold: false, italic: false }]]);
  });

  it("parses **bold** and *italic*", () => {
    expect(parseRichText("Pay **now** or *later*")).toEqual([
      [
        { text: "Pay ", bold: false, italic: false },
        { text: "now", bold: true, italic: false },
        { text: " or ", bold: false, italic: false },
        { text: "later", bold: false, italic: true },
      ],
    ]);
  });

  it("supports ***bold italic***", () => {
    expect(parseRichText("***wow***")).toEqual([[{ text: "wow", bold: true, italic: true }]]);
  });

  it("leaves unmatched markers as text", () => {
    expect(parseRichText("5 * 3 = 15")).toEqual([[{ text: "5 * 3 = 15", bold: false, italic: false }]]);
  });

  it("never produces HTML: tags stay literal text", () => {
    expect(parseRichText("<script>x</script>")[0][0].text).toBe("<script>x</script>");
  });

  it("keeps empty lines as blank lines", () => {
    expect(parseRichText("a\n\nb")).toHaveLength(3);
  });
});
