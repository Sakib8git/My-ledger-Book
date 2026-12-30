/** An error with an HTTP status and a message that is safe to return to the client. */
export class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly extra?: Record<string, unknown>,
  ) {
    super(message);
    this.name = 'HttpError';
  }
}

export const unauthorized = (message = 'Sign in to continue.') => new HttpError(401, message);
export const badRequest = (message: string) => new HttpError(400, message);
export const notFound = () => new HttpError(404, 'Not found.');
export const methodNotAllowed = () => new HttpError(405, 'Method not allowed.');
export const payloadTooLarge = () => new HttpError(413, 'The data is too large to save in one request.');
export const conflict = (revision: number) =>
  new HttpError(409, 'Your data was changed on another device.', { revision });
