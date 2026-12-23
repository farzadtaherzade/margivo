import test from "node:test";
import assert from "node:assert/strict";
import {prepare} from "../native/prepare.mjs";

test("native identity review isolates updater, build hook and links",()=>{
  const input={identifier:"com.bilingify.readest",plugins:{updater:{endpoints:["upstream"]},"deep-link":{desktop:{schemes:["readest"]}}},bundle:{createUpdaterArtifacts:true},build:{beforeBuildCommand:"upload"}};
  const result=prepare(input);
  assert.equal(result.productName,"Margivo");
  assert.notEqual(result.identifier,input.identifier);
  assert.equal(result.plugins.updater,undefined);
  assert.deepEqual(result.plugins["deep-link"].desktop.schemes,["margivo"]);
  assert.equal(result.bundle.createUpdaterArtifacts,false);
  assert.equal(result.build.beforeBuildCommand,"pnpm build");
  assert.ok(input.plugins.updater);
  assert.throws(()=>prepare(result));
});
