import { describe, expect, it } from "vitest";
import { classifyGenerationDeliveryFailure as classify, trackGenerationDelivery } from "./generation-delivery";

describe("generation delivery evidence", () => {
  it.each(["ENOTFOUND", "EAI_AGAIN", "ECONNREFUSED", "ENETUNREACH", "ERR_TLS_CERT_ALTNAME_INVALID"])("identifies %s before sending", (code) => {
    expect(classify({ code })).toBe("not_sent");
  });

  it("distinguishes a TLS preconnect reset from an ambiguous socket reset", () => {
    expect(classify({ code: "ECONNRESET", message: "Client network socket disconnected before secure TLS connection was established" })).toBe("not_sent");
    expect(classify({ code: "ECONNRESET", message: "socket hang up" })).toBe("unknown");
  });

  it.each(["ECONNABORTED", "ETIMEDOUT", "EPIPE", "ERR_STREAM_PREMATURE_CLOSE"])("does not call %s undelivered", (code) => {
    expect(classify({ code })).toBe("unknown");
  });

  it("keeps rejections, cancellation and local errors outside network evidence", () => {
    expect(classify({ code: "ERR_BAD_RESPONSE", response: { status: 503 } })).toBeUndefined();
    expect(classify({ code: "ERR_CANCELED" })).toBeUndefined();
    expect(classify({ naiStreamFrameError: true })).toBeUndefined();
    expect(classify(new Error("disk full"))).toBeUndefined();
    expect(classify({ generationResponseInterrupted: true })).toBe("unknown");
  });

  it("annotates the original transport error without resending a paid request", async () => {
    let attempts = 0;
    const error = Object.assign(new Error("timeout"), { code: "ETIMEDOUT" });
    await expect(trackGenerationDelivery(async () => { attempts++; throw error; }))
      .rejects.toMatchObject({ generationDeliveryFailure: "unknown" });
    expect(attempts).toBe(1);
  });
});
