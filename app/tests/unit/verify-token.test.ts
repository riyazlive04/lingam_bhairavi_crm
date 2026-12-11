import { describe, expect, it } from "vitest";
import {
  generateVerifyToken, isWellFormedToken, maskName, publicBaseUrl, shouldShowVerifyQr, verifyStatus, verifyUrl,
} from "@/lib/verify-token";

const hdrs = (o: Record<string, string>) => ({ get: (k: string) => o[k] ?? null });

describe("verify token", () => {
  it("is 144-bit base64url and unique", () => {
    const seen = new Set<string>();
    for (let i = 0; i < 200; i++) {
      const t = generateVerifyToken();
      expect(t).toMatch(/^[A-Za-z0-9_-]{24}$/);
      expect(Buffer.from(t, "base64url").length).toBe(18);
      seen.add(t);
    }
    expect(seen.size).toBe(200);
  });
  it("rejects malformed tokens before any lookup", () => {
    expect(isWellFormedToken(generateVerifyToken())).toBe(true);
    for (const bad of ["", "short", "a".repeat(65), "abc/def+ghi=jkl0123456789", "' or 1=1 --aaaaaaaaaaaaaa", 42, null]) {
      expect(isWellFormedToken(bad)).toBe(false);
    }
  });
});

describe("public base URL", () => {
  it("uses APP_URL first, without a trailing slash", () => {
    expect(publicBaseUrl(hdrs({ host: "evil.test" }), "https://crm.example.in/")).toBe("https://crm.example.in");
  });
  it("falls back to forwarded host / host headers", () => {
    expect(publicBaseUrl(hdrs({ "x-forwarded-host": "crm.example.in", "x-forwarded-proto": "https" }), undefined)).toBe("https://crm.example.in");
    expect(publicBaseUrl(hdrs({ host: "localhost:3000" }), undefined)).toBe("http://localhost:3000");
    expect(publicBaseUrl(null, undefined)).toBe("");
  });
  it("builds the verify URL", () => {
    expect(verifyUrl("https://crm.example.in/", "abc_DEF-123")).toBe("https://crm.example.in/verify/abc_DEF-123");
  });
});

describe("verifyStatus", () => {
  const today = "2026-12-11";
  const q = (status: string, validUntil: string | null = "2026-12-31", issuedAt: Date | null = null) => ({ status, validUntil, issuedAt });
  it("maps quotation state to what the customer sees", () => {
    expect(verifyStatus(q("draft"), false, today)).toBe("not_issued");
    expect(verifyStatus(q("sent"), false, today)).toBe("valid");
    expect(verifyStatus(q("negotiation"), false, today)).toBe("valid");
    expect(verifyStatus(q("sent"), true, today)).toBe("superseded");
    expect(verifyStatus(q("expired"), true, today)).toBe("superseded");
    expect(verifyStatus(q("won"), false, today)).toBe("accepted");
    expect(verifyStatus(q("lost"), false, today)).toBe("cancelled");
    expect(verifyStatus(q("expired"), false, today)).toBe("expired");
    expect(verifyStatus(q("sent", "2026-12-10"), false, today)).toBe("expired");
    expect(verifyStatus(q("draft", null, new Date()), false, today)).toBe("valid");
  });
  it("shows the QR only once the quote has left draft or was issued", () => {
    expect(shouldShowVerifyQr({ status: "draft" })).toBe(false);
    expect(shouldShowVerifyQr({ status: "draft", issuedAt: new Date() })).toBe(true);
    expect(shouldShowVerifyQr({ status: "sent" })).toBe(true);
  });
});

describe("maskName", () => {
  it("keeps the first letters of each word", () => {
    expect(maskName("Sample Textiles Pvt. Ltd.")).toBe("Sa**** Te****** Pv*. Lt*.");
    expect(maskName("AB Co")).toBe("AB Co");
    expect(maskName(null)).toBe("-");
  });
});
