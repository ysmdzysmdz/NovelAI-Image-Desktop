import fs from "node:fs/promises";
import path from "node:path";

/** Only remove the app-owned input directory, never a redirected directory. */
export async function clearImageInputs(userData: string): Promise<void> {
  const root = await fs.realpath(userData);
  const target = path.resolve(root, "image-inputs");
  if (path.dirname(target) !== root) throw new Error("Invalid image input directory");
  let stat;
  try { stat = await fs.lstat(target); }
  catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return;
    throw error;
  }
  if (stat.isSymbolicLink() || !stat.isDirectory()) throw new Error("Image input directory is redirected or not a directory");
  const resolved = await fs.realpath(target);
  if (path.relative(root, resolved) !== "image-inputs") throw new Error("Image input directory is outside user data");
  await fs.rm(target, { recursive: true, force: true, maxRetries: 3, retryDelay: 150 });
}
