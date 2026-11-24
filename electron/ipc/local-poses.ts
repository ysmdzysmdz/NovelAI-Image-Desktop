import { readFile } from "node:fs/promises";
import path from "node:path";
import type { LocalPose } from "../../src/shared/local-pose";
import { toLocalMediaUrl } from "./local-media-protocol";

type PoseRow = {
  id: string; 体系: string; 姿势编号: string; 分类: string; 姿势名称: string;
  角度: string; 缩略图: string; 原图: string; 检索: string;
};

const systems = ["全身单人・标准系", "上半身单人", "全身单人・性感系", "双人缠绵"];
const angles = ["正面", "俯视", "仰视", "侧面", "斜侧"];
function order(value: string, values: string[]) {
  const index = values.indexOf(value);
  return index < 0 ? values.length : index;
}

export async function loadLocalPoses(directory: string): Promise<LocalPose[]> {
  const rows: PoseRow[] = JSON.parse(await readFile(path.join(directory, "data", "pose-zh.json"), "utf8"));
  const groups = new Map<string, LocalPose>();
  for (const row of rows) {
    if (!/^[\w-]+$/.test(row.id) || row.缩略图 !== `thumbs/pose/mesh/${row.id}.jpg` || row.原图 !== `img/pose/mesh/${row.id}.png`) {
      throw new Error("Invalid pose media path");
    }
    const key = row.体系 + "/" + row.姿势编号;
    let pose = groups.get(key);
    if (!pose) {
      pose = { id: key, system: row.体系, number: row.姿势编号, category: row.分类, name: row.姿势名称, views: [] };
      groups.set(key, pose);
    }
    pose.views.push({
      id: row.id, angle: row.角度,
      search: [row.检索, row.id, row.姿势编号, row.角度, row.体系, row.分类, row.姿势名称].join(" ").toLowerCase(),
      thumbnailUrl: toLocalMediaUrl(path.join(directory, row.缩略图)),
      imageUrl: toLocalMediaUrl(path.join(directory, row.原图)),
      depthThumbnailUrl: toLocalMediaUrl(path.join(directory, "thumbs/pose/depth", row.id + ".webp")),
      depthUrl: toLocalMediaUrl(path.join(directory, "img/pose/depth", row.id + ".webp")),
    });
  }
  for (const pose of groups.values()) {
    pose.views.sort((a, b) => order(a.angle, angles) - order(b.angle, angles));
  }
  return [...groups.values()].sort((a, b) => order(a.system, systems) - order(b.system, systems) || a.number.localeCompare(b.number, "en", { numeric: true }));
}
