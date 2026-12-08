/** Error carrying an HTTP status, thrown by the service layer and turned into a JSON response by `http.ts`. */
export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public details?: unknown,
  ) {
    super(message);
  }
}
