import assert from "node:assert/strict";
import test from "node:test";
import { ownerAccessInputSchema,ownerAccessResultSchema } from "@tindio/contracts/owner-access";
const id="00000000-0000-4000-8000-000000000001";
const approve={ownerAction:"approve",approvalRequestId:id,challengeId:id,digest:"a".repeat(64),pin:"123456"};
test("owner approval requires a bounded request/challenge/digest and strong PIN",()=>{
 assert.equal(ownerAccessInputSchema.safeParse(approve).success,true);
 for(const change of [{pin:"1234"},{pin:"1234567890123"},{challengeId:"bad"},{digest:"a".repeat(63)},
  {approvalRequestId:undefined},{pin:undefined}])assert.equal(ownerAccessInputSchema.safeParse({...approve,...change}).success,false);
});
test("client ownership and biometric-success claims cannot enter the approval protocol",()=>{
 for(const change of [{isOwner:true},{biometricSuccess:true},{employeeId:id},{organizationId:id},{payload:{amount:1}}])
  assert.equal(ownerAccessInputSchema.safeParse({...approve,...change}).success,false);
});
test("owner policy updates require explicit current version and boolean activation",()=>{
 assert.equal(ownerAccessInputSchema.safeParse({ownerAction:"save",enabled:false,expectedVersion:0}).success,true);
 assert.equal(ownerAccessInputSchema.safeParse({ownerAction:"save",enabled:true}).success,false);
 assert.equal(ownerAccessInputSchema.safeParse({ownerAction:"save",enabled:"true",expectedVersion:0}).success,false);
});
test("challenge display accepts only supported operations with a complete authority binding",()=>{
 const response={ok:true,enabled:true,version:1,challenge:{id,requestId:id,digest:"a".repeat(64),operation:"sales.refund",
  reason:"Wrong item",amountMinor:100,currencyCode:"PHP",expiresAt:"2026-11-29T12:00:00Z"}};
 assert.equal(ownerAccessResultSchema.safeParse(response).success,true);
 assert.equal(ownerAccessResultSchema.safeParse({...response,challenge:{...response.challenge,operation:"unknown"}}).success,false);
 assert.equal(ownerAccessResultSchema.safeParse({...response,challenge:{...response.challenge,digest:undefined}}).success,false);
});
