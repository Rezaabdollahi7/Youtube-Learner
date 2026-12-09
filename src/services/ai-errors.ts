import { AiError } from "@/lib/ai/errors";
import { AppError } from "@/lib/errors";

/** AI failures in the application's own error vocabulary. */
export function fromAiError(err: AiError): AppError {
  const detail = `ai ${err.code}: ${err.message}`.slice(0, 500);
  switch (err.code) {
    case "NOT_CONFIGURED":
    case "AUTH":
      return new AppError("AI_NOT_CONFIGURED", { detail, cause: err });
    case "RATE_LIMITED":
    case "TIMEOUT":
    case "UPSTREAM":
      return new AppError("AI_SERVICE_BUSY", { transient: true, detail, cause: err });
    case "INVALID_OUTPUT":
    case "TRUNCATED":
      return new AppError("PROCESSING_FAILED", { transient: true, detail, cause: err });
    default:
      return new AppError("PROCESSING_FAILED", { detail, cause: err });
  }
}
