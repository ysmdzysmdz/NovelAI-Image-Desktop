/** Remove // through the end of each line, preserving line separators. */
export function stripPromptComments(text: string): string {
  return text.replace(/\/\/[^\r\n\u2028\u2029]*/g, "");
}
