/** A problem the person can fix. Its message is shown on the page. */
export class BadRequest extends Error {
  /** A better title, when that was the problem. */
  readonly title?: string;

  constructor(message: string, title?: string) {
    super(message);
    this.title = title;
  }
}
