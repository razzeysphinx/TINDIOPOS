import { posOperatorErrorCodeSchema } from "@tindio/contracts/station-operator";
import { stationOperationRequestSchema, stationOperationResultSchema } from "@tindio/contracts/station-operations";
import { authorizeStationOperator } from "./station-authorize.js";
import type { StationDiscoveryDependencies } from "./station-discovery-owned.js";
export type StationOperationsDependencies = StationDiscoveryDependencies & {
    signingKeyHex: string | undefined;
    enabled: boolean;
    nowMs?: () => number;
    operations: (args: Record<string, unknown>) => Promise<unknown>;
};
export async function handleOwnedStationOperations(request: Request, dependencies: StationOperationsDependencies) {
    const requestId = dependencies.createRequestId();
    const reply = (body: object, status = 200) => Response.json(body, { status, headers: { "cache-control": "private, no-store", "x-tindio-request-id": requestId } });
    const fail = (reason: string) => reply({ ok: false, reason, requestId }, reason === "INVALID_REQUEST" ? 400 : reason === "SERVICE_UNAVAILABLE" ? 503 : 403);
    if (request.method !== "POST")
        return fail("INVALID_REQUEST");
    let raw: unknown;
    try {
        raw = await request.json();
    }
    catch {
        return fail("INVALID_REQUEST");
    }
    const input = stationOperationRequestSchema.safeParse(raw);
    if (!input.success)
        return fail("INVALID_REQUEST");
    const operation = input.data.operation;
    const isApproval=operation.action.startsWith('approval-');
    if(isApproval&&(!('checkout' in operation)||operation.checkout.configurationVersion!==4||!operation.checkout.pricing?.discountId))return fail('INVALID_REQUEST');
    const auth = await authorizeStationOperator(input.data, isApproval?['sales.create','payments.accept','discounts.apply']:operation.action === "receipt-history" ? ["receipts.view"] : operation.action === "capabilities" ? [] : ["cash.pay_in"], dependencies);
    if (!auth.ok)
        return fail(auth.reason);
    if (!dependencies.enabled)
        return fail("SERVICE_UNAVAILABLE");
    const p = auth.principal;
    if ((isApproval||operation.action.startsWith("pay-in")) && p.kind !== "INDIVIDUAL_OPERATOR")
        return fail("OPERATOR_UNAUTHORIZED");
    try {
        const value = await dependencies.operations({ target_organization_id: p.organizationId, target_device_id: p.deviceId, target_secret: input.data.device.secret,
            target_app_version: input.data.device.appVersion, target_session_id: p.sessionId, target_payload: operation });
        const result = stationOperationResultSchema.safeParse(value);
        if (!result.success) {
            const code = value && typeof value === "object" && "reason" in value ? posOperatorErrorCodeSchema.safeParse(value.reason) : null;
            return fail(code?.success ? code.data : "SERVICE_UNAVAILABLE");
        }
        const r = result.data;
        if (r.organizationId !== p.organizationId || r.deviceId !== p.deviceId || r.storeId !== p.storeId || r.registerId !== p.registerId || r.currentOperatorSessionId !== p.sessionId)
            return fail("SERVICE_UNAVAILABLE");
        if (operation.action === "capabilities" && r.kind !== "CAPABILITIES" || operation.action === "receipt-history" && r.kind !== "RECEIPT_HISTORY" || operation.action.startsWith("pay-in") && r.kind !== "PAY_IN_OUTCOME")
            return fail("SERVICE_UNAVAILABLE");
        if(isApproval&&(r.kind!=='DISCOUNT_APPROVAL'||!('checkout' in operation)||r.checkoutKey!==operation.checkout.idempotencyKey||r.employeeId!==p.employeeId||r.originalSessionId!==p.sessionId||r.quote.totalMinor!==operation.checkout.expectedTotalMinor||('requestId' in operation&&r.requestId!==operation.requestId)))return fail('SERVICE_UNAVAILABLE');
        if(!isApproval&&r.kind==='DISCOUNT_APPROVAL')return fail('SERVICE_UNAVAILABLE');
        if (r.kind === "RECEIPT_HISTORY" && r.items.some(item => item.storeId !== p.storeId || item.registerId !== p.registerId || item.operatorKind !== p.kind || item.employeeId !== p.employeeId))
            return fail("SERVICE_UNAVAILABLE");
        if (r.kind === "PAY_IN_OUTCOME") {
            if (!("payIn" in operation) || r.employeeId !== p.employeeId || ["originalSessionId", "shiftId", "amountMinor", "reason", "idempotencyKey"].some(key => r.payIn[key as keyof typeof r.payIn] !== operation.payIn[key as keyof typeof operation.payIn]))
                return fail("SERVICE_UNAVAILABLE");
        }
        return reply(r);
    }
    catch {
        return fail("SERVICE_UNAVAILABLE");
    }
}
