export class RepoReaderError extends Error {
  constructor(
    public readonly code: string,
    message: string,
    public readonly hint?: string,
  ) {
    super(message);
    this.name = "RepoReaderError";
  }

  toDiagnostic(): string {
    const lines = [`${this.code}: ${this.message}`];
    if (this.hint) {
      lines.push(`  help: ${this.hint}`);
    }
    return lines.join("\n");
  }
}

export function diagnosticFrom(error: unknown): string {
  if (error instanceof RepoReaderError) {
    return error.toDiagnostic();
  }
  if (error instanceof Error) {
    return `READER E500: ${error.message}`;
  }
  return "READER E500: Unknown error";
}
