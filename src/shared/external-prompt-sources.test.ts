import {expect,it} from "vitest";
import {externalPromptSources,validateExternalPromptSources} from "./external-prompt-sources";
it("preserves legacy endpoint, transport, key and proxy choice",()=>{
  const sources=externalPromptSources({tagServerUrl:"https://example.com/mcp",tagServerApiKey:"key",tagServerType:"http",proxyForMcp:false});
  expect(sources).toMatchObject([{name:"Tag / MCP",url:"https://example.com/mcp",apiKey:"key",type:"http",proxyEnabled:false,autocomplete:true,capsules:true}]);
  expect(()=>validateExternalPromptSources(sources)).not.toThrow();
  expect(()=>validateExternalPromptSources([...sources,...sources])).toThrow();
  expect(externalPromptSources({externalPromptSources:[],tagServerUrl:"https://example.com"})).toEqual([]);
});
