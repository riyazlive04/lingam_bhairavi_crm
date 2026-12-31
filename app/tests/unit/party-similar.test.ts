/**
 * Similar customer names (lib/party-similar): a short or misspelt name typed on a quotation or invoice is caught
 * before it becomes a second customer (client meeting, 31 Dec 2026). Fictional names only.
 */
import { describe, expect, it } from "vitest";
import {
  cleanPartyName, editDistance, isSimilarName, nameSimilarity, normalisePartyName, partyNameTokens, similarParties, wordsMatch,
} from "@/lib/party-similar";
import { taxpayerName } from "@/lib/gst-lookup-core";

describe("normalisePartyName", () => {
  it("drops case, punctuation, M/s and company suffixes", () => {
    expect(normalisePartyName("M/s. Vasanthi Papers Pvt. Ltd.,")).toBe("vasanthi papers");
    expect(normalisePartyName("Lotus Fields Club Private Limited")).toBe("lotus fields club");
    expect(normalisePartyName("ABC Valves (P) Ltd")).toBe("abc valves");
    expect(normalisePartyName("Kaveri Engineering Co.")).toBe("kaveri engineering");
    expect(normalisePartyName("Ruby Tech LLP")).toBe("ruby tech");
    expect(normalisePartyName("  Neem   Traders  &  Company ")).toBe("neem traders and");
    expect(partyNameTokens("Lotus Lotus Club")).toEqual(["lotus", "club"]);
    expect(normalisePartyName("M/s ,.")).toBe("");
  });

  it("cleanPartyName trims trailing commas and spaces and collapses spaces", () => {
    expect(cleanPartyName("  Vasanthi Papers Ltd.,  ")).toBe("Vasanthi Papers Ltd.");
    expect(cleanPartyName("Neem   Traders ,, ")).toBe("Neem Traders");
    expect(cleanPartyName(", Lotus Club")).toBe("Lotus Club");
    expect(cleanPartyName(null)).toBe("");
  });
});

describe("similar names", () => {
  it("edit distance", () => {
    expect(editDistance("kitten", "sitting")).toBe(3);
    expect(editDistance("", "abc")).toBe(3);
    expect(editDistance("abc", "abc")).toBe(0);
    expect(editDistance("abcdef", "uvwxyz", 2)).toBe(3); // stops early
  });

  it("words match on plural, prefix, letter order and one typo", () => {
    expect(wordsMatch("fields", "field")).toBe(true);
    expect(wordsMatch("flied", "fields")).toBe(true); // letters in another order
    expect(wordsMatch("vasanth", "vasanthi")).toBe(true);
    expect(wordsMatch("papars", "papers")).toBe(true);
    expect(wordsMatch("paper", "power")).toBe(false);
    expect(wordsMatch("sri", "sr")).toBe(false);
  });

  it("a short or misspelt name is like the full company name", () => {
    expect(isSimilarName("vasanthi", "Vasanthi Papers Ltd.,")).toBe(true);
    expect(isSimilarName("Vasanthi Papers Ltd.,", "vasanthi")).toBe(true);
    expect(isSimilarName("lotus flied", "Lotus Fields Club")).toBe(true);
    expect(isSimilarName("Lotusfields Club", "Lotus Fields Club Pvt Ltd")).toBe(true);
    expect(isSimilarName("M/s Kaveri Engg Works", "Kaveri Engg Works Private Limited")).toBe(true);
    expect(nameSimilarity("Vasanthi Papers Ltd.,", "vasanthi papers")).toBe(1);
  });

  it("different companies that share common words are not flagged", () => {
    expect(isSimilarName("Default Limit Traders", "Typed Limit Traders")).toBe(false);
    expect(isSimilarName("Sri Balaji Textiles", "Sri Murugan Textiles")).toBe(false);
    expect(isSimilarName("ABC Fire Safety", "XYZ Fire Safety")).toBe(false);
    expect(isSimilarName("Ltd", "Pvt Ltd")).toBe(false); // nothing left after the suffixes
    expect(nameSimilarity("", "Lotus Club")).toBe(0);
  });

  it("similarParties lists the most alike first, at most the limit", () => {
    const list = [
      { id: 1, name: "Lotus Fields Club" }, { id: 2, name: "Lotus Fields" }, { id: 3, name: "Neem Traders" }, { id: 4, name: "Lotus Fields Club Annexe" },
    ];
    const r = similarParties("lotus fields club", list);
    expect(r.map((p) => p.id)).toEqual([1, 4, 2]); // all three words of the name, then two of two
    expect(similarParties("lotus fields club", list, 1).map((p) => p.id)).toEqual([1]);
    expect(similarParties("Ltd.", list)).toEqual([]);
  });
});

describe("GST lookup name", () => {
  it("the business name is the trade name, else the legal name (the owner's name for a proprietorship)", () => {
    expect(taxpayerName({ legalName: "R. Kumaravel", tradeName: "Kumaran Fire Services" })).toBe("Kumaran Fire Services");
    expect(taxpayerName({ legalName: "Lotus Fields Club Private Limited", tradeName: "" })).toBe("Lotus Fields Club Private Limited");
  });
});
