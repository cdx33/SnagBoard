import { describe, expect, it } from "vitest";
import { nameFromDescription } from "./element-name";

describe("nameFromDescription (B17)", () => {
  it("uses the first line, whitespace collapsed", () => {
    expect(nameFromDescription("  Price   too low \nmore detail")).toBe("Price too low");
  });

  it("cuts at a word to at most 60 characters and drops trailing punctuation", () => {
    const name = nameFromDescription("Checkout button colour is wrong on the sale banner, should be cherry");
    expect(name).toBe("Checkout button colour is wrong on the sale banner, should");
    expect(nameFromDescription(`${"a".repeat(55)}, then more words`)).toBe("a".repeat(55));
  });

  it("keeps a word that ends exactly at the limit", () => {
    const sixty = `${"word ".repeat(11)}abcde`; // 60 characters
    expect(sixty).toHaveLength(60);
    expect(nameFromDescription(`${sixty} more`)).toBe(sixty);
  });

  it("cuts a single long word hard and falls back to 'Issue'", () => {
    expect(nameFromDescription("x".repeat(80))).toHaveLength(60);
    expect(nameFromDescription("!")).toBe("Issue");
  });
});
