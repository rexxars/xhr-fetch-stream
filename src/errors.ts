export class AbortError extends Error {
  constructor(message: string = "Aborted") {
    super(message);
    this.name = "AbortError";
  }
}
