/** Errors with an HTTP status and user-safe message. No framework imports: safe in background jobs. */
export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
    public code?: string,
    public extra?: Record<string, unknown>,
  ) {
    super(message);
  }
}
