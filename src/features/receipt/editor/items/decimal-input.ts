/** Keeps only digits and one dot, so typed amounts stay parseable. */
export const decimalInput = (value: string): string => value.replace(/[^\d.]/g, "").replace(/(\..*)\./g, "$1");
