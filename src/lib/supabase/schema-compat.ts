export function isMissingSchemaError(
  error: { code?: string | null; message?: string | null } | null | undefined,
): boolean {
  if (!error) return false;
  if (error.code === "42703" || error.code === "PGRST204" || error.code === "PGRST205") {
    return true;
  }
  const msg = error.message ?? "";
  return /(does not exist|could not find the .* (column|table))/i.test(msg);
}
