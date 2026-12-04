"use server";
import {z} from "zod";

import { ownerAccessInputSchema, ownerAccessResultSchema, OWNER_ACCESS_RPC, type OwnerAccessResult } from "@tindio/contracts/owner-access";
import { requireBusinessContext } from "@/lib/auth/dal";
import { createBusinessContextClient } from "@/lib/database/context-client";
import type { Json } from "@/lib/database/database.types";

import { revalidatePath } from "next/cache";
import type {
  ApprovalActionResult,
  ApprovalPreparationResult,
} from "@/features/approvals/approval-types";
import {
  approveManagerApproval,
  decideManagerApproval,
  loadManagerApprovalStatus,
  requestManagerApproval,
  setEmployeePin,
  updateApprovalRule,
} from "@/features/approvals/service";


export async function setEmployeePinAction(input: unknown): Promise<ApprovalActionResult> {
  const context = await requireBusinessContext();
  const result = await setEmployeePin(context, input);
  if (result.ok) revalidatePath("/back-office/employees");
  return result;
}

export async function approveManagerApprovalAction(
  input: unknown,
): Promise<ApprovalActionResult> {
  const context = await requireBusinessContext();
  const result = await approveManagerApproval(context, input);
  if (result.ok) revalidatePath("/back-office/security");
  return result;
}

export async function decideManagerApprovalAction(input: unknown): Promise<ApprovalActionResult> {
  const context = await requireBusinessContext();
  const result = await decideManagerApproval(context, input);
  if (result.ok) revalidatePath("/back-office/security");
  return result;
}

export async function loadManagerApprovalStatusAction(input: unknown): Promise<import("@/features/approvals/approval-types").ApprovalStatusResult> {
  const context = await requireBusinessContext();
  return loadManagerApprovalStatus(context, input);
}

export async function updateApprovalRuleAction(input: unknown): Promise<ApprovalActionResult> {
  const context = await requireBusinessContext();
  const result = await updateApprovalRule(context, input);
  if (result.ok) revalidatePath("/back-office/security");
  return result;
}

export async function requestManagerApprovalAction(
  input: unknown,
): Promise<ApprovalPreparationResult> {
  const context = await requireBusinessContext();
  const result = await requestManagerApproval(context, input);
  if (result.ok && result.decision === "APPROVAL_REQUIRED") revalidatePath("/back-office/security");
  return result;
}

export async function ownerAccessAction(input: unknown): Promise<OwnerAccessResult> {
  if (process.env.TINDIO_OWNER_ACCESS_ENABLED !== "true") return { ok: false, reason: "OWNER_ACCESS_UNAVAILABLE" };
  const parsed = ownerAccessInputSchema.safeParse(input);
  if (!parsed.success) return { ok: false, reason: "INVALID_REQUEST" };
  const context = await requireBusinessContext();
  try {
    const database = await createBusinessContextClient(context);
    const { data, error } = await database.rpc(OWNER_ACCESS_RPC, { target_organization_id: context.organization.id, input: parsed.data as Json });
    const result = ownerAccessResultSchema.safeParse(data);
    return !error && result.success ? result.data : { ok: false, reason: "OWNER_ACCESS_UNAVAILABLE" };
  } catch { return { ok: false, reason: "OWNER_ACCESS_UNAVAILABLE" }; }
}

export async function setEmployeePosPinAction(input:unknown):Promise<ApprovalActionResult>{
 const context=await requireBusinessContext();
 const parsed=z.strictObject({employeeId:z.uuid(),pin:z.string().regex(/^[0-9]{4}$/)}).safeParse(input);
 if(!parsed.success)return {ok:false,message:"Enter a four-digit POS PIN."};
 const db=await createBusinessContextClient(context);
 const result=await db.rpc("set_employee_pos_pin_v1",{target_organization_id:context.organization.id,target_employee_id:parsed.data.employeeId,target_pin:parsed.data.pin});
 if(result.error||!result.data||typeof result.data!=="object"||Array.isArray(result.data)||result.data.ok!==true){
  const reason=result.data&&typeof result.data==="object"&&!Array.isArray(result.data)?result.data.reason:null;
  return {ok:false,message:reason==="PIN_UNAVAILABLE"?"Choose a different four-digit POS PIN.":reason==="SECURITY_PIN_REQUIRED"?"Set the existing security PIN first.":reason==="POLICY_NOT_ELIGIBLE"?"An authorized administrator must explicitly configure a four-digit individual station policy first.":"The POS PIN could not be changed. Check your employee-management access."};
 }
 revalidatePath("/back-office/employees");
 return {ok:true,message:"Four-digit POS PIN saved. It opens eligible staff stations automatically and cannot approve sensitive actions."};
}
