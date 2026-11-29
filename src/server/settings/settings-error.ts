import "server-only";

export class SettingsOperationError extends Error {
  constructor(
    message: string,
    readonly status = 400,
    readonly code?: string,
    readonly kind?: string,
  ) {
    super(message);
    this.name = "SettingsOperationError";
  }
}
