import { expect, it } from "vitest";
import { localPromptSuggestions, mergePromptSuggestions } from "./prompt-suggestions";
import { promptDataSources } from "../../shared/inspiration";

it("keeps an intentionally empty selection and defaults old settings to bundled CSVs", () => {
  expect(promptDataSources(undefined)).toEqual(["artist", "general", "character"]);
  expect(promptDataSources([])).toEqual([]);
  expect(promptDataSources(["invalid", "character", "character"])).toEqual(["character"]);
});
it("displays notes only and preserves local notes over duplicate remote tags", () => {
  const local = localPromptSuggestions({pageSize:60,groups:[{source:"general",page:0,total:1,
    entries:[{tag:"blue_eyes",fields:{notes:"蓝色眼睛",zh:"other",count:"123"}}]}]});
  expect(local[0].description).toBe("蓝色眼睛");
  expect(mergePromptSuggestions(local,[{tag:"Blue Eyes",description:"remote",category:0,count:9},
    {tag:"blue_hair",description:"蓝发",category:0,count:2}])).toEqual([
      local[0],{tag:"blue_hair",description:"蓝发",category:0,count:2}]);
});
