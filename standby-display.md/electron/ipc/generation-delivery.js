"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.classifyGenerationDeliveryFailure = classifyGenerationDeliveryFailure;
exports.trackGenerationDelivery = trackGenerationDelivery;
/** Only called at the generation HTTP boundary, never for preparation or saving. */
function classifyGenerationDeliveryFailure(error) {
    if (error?.code === "ERR_CANCELED" || error?.naiStreamFrameError)
        return undefined;
    // An HTTP error is a server rejection, not evidence of a network interruption.
    if (error?.response && !error?.generationResponseInterrupted)
        return undefined;
    if (error?.generationResponseInterrupted)
        return "unknown";
    const code = String(error?.code ?? error?.cause?.code ?? "");
    const message = String(error?.message ?? "").toLowerCase();
    if (["ENOTFOUND", "EAI_AGAIN", "ECONNREFUSED", "ENETUNREACH", "EHOSTUNREACH",
        "ERR_SSL_HANDSHAKE_FAILURE", "CERT_HAS_EXPIRED", "DEPTH_ZERO_SELF_SIGNED_CERT",
        "UNABLE_TO_VERIFY_LEAF_SIGNATURE", "ERR_TLS_CERT_ALTNAME_INVALID"].includes(code) ||
        message.includes("before secure tls connection was established"))
        return "not_sent";
    // A timeout/reset does not prove whether the paid request reached the server.
    if (["ECONNRESET", "ECONNABORTED", "ETIMEDOUT", "EPIPE", "ERR_NETWORK",
        "ERR_SOCKET_CLOSED", "ERR_STREAM_PREMATURE_CLOSE", "ERR_BAD_RESPONSE"].includes(code))
        return "unknown";
    return undefined;
}
async function trackGenerationDelivery(request) {
    try {
        return await request();
    }
    catch (error) {
        const deliveryFailure = classifyGenerationDeliveryFailure(error);
        if (deliveryFailure)
            error.generationDeliveryFailure = deliveryFailure;
        throw error;
    }
}
//# sourceMappingURL=generation-delivery.js.map