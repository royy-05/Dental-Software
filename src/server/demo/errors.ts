export interface DemoErrorContext {
  clinic?: string;
  step?: string;
}

/**
 * Formats Prisma and Postgres errors into a single concise message without raw stack dumps.
 */
export function formatDemoError(err: unknown, ctx: DemoErrorContext = {}): string {
  const parts: string[] = ["Demo script failed"];
  if (ctx.clinic) parts.push(`[clinic: ${ctx.clinic}]`);
  if (ctx.step) parts.push(`[step: ${ctx.step}]`);

  if (err && typeof err === "object") {
    const e = err as {
      code?: unknown;
      message?: unknown;
      meta?: { code?: unknown; message?: unknown; constraint?: unknown; target?: unknown };
    };
    const rawMsg = typeof e.message === "string" ? e.message : String(err);
    const prismaCode = typeof e.code === "string" ? e.code : undefined;
    const pgCodeFromMeta = typeof e.meta?.code === "string" ? e.meta.code : undefined;
    const pgCodeFromMsg = rawMsg.match(/\b(23P01|23505|23503|23514|23502|22P02|42P01|42703)\b/)?.[1];
    const code = pgCodeFromMeta ?? pgCodeFromMsg ?? prismaCode;
    if (code) parts.push(`[code: ${code}]`);

    const constraintFromMeta =
      typeof e.meta?.constraint === "string"
        ? e.meta.constraint
        : Array.isArray(e.meta?.target)
          ? e.meta.target.join(",")
          : typeof e.meta?.target === "string"
            ? e.meta.target
            : undefined;
    const constraintFromMsg = rawMsg.match(/constraint\s+"([^"]+)"/i)?.[1];
    const constraint = constraintFromMeta ?? constraintFromMsg;
    if (constraint) parts.push(`[constraint: ${constraint}]`);

    const firstLine = (typeof e.meta?.message === "string" ? e.meta.message : rawMsg)
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean)
      .slice(-1)[0] ?? "Unexpected error";

    return `${parts.join(" ")}: ${firstLine.slice(0, 260)}`;
  }

  return `${parts.join(" ")}: ${String(err).slice(0, 260)}`;
}
