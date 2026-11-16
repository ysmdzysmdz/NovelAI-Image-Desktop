import { standbyDialog as dialog } from "./standby-dialog";
import { copyFile, mkdtemp, rm } from "node:fs/promises";
import path from "node:path";
import { INSPIRATION_SOURCES } from "../../src/shared/inspiration";

export async function exportInspirationData(sourceDirectory: string): Promise<string | null> {
  const selection = await dialog.showOpenDialog({ properties: ["openDirectory", "createDirectory"] });
  if (selection.canceled || !selection.filePaths[0]) return null;
  const destination = await mkdtemp(path.join(selection.filePaths[0], "inspiration-export-"));
  try {
    for (const source of INSPIRATION_SOURCES) {
      const filename = `${source}-done.csv`;
      await copyFile(path.join(sourceDirectory, filename), path.join(destination, filename));
    }
    return destination;
  } catch (error) {
    await rm(destination, { recursive: true, force: true });
    throw error;
  }
}
