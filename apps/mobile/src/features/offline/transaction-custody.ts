import { getTindioDatabase } from "../../db/database";

export type TransactionCustodySummary = {
  unresolved: number;
  localPending: number;
  syncing: number;
  conflict: number;
  failed: number;
  unknown: number;
  onlineCheckoutIntents: number;
  accountFinancialActions: number;
  stationCashDrafts: number;
  stationWorkspaceStates:number;
  stationCheckoutIntents: number;
  stationCashPayInIntents: number;
  organizationCount: number;
};

type CountRow = {
  state: string;
  count: number;
};

export async function getTransactionCustodySummary(
  organizationId?: string,
): Promise<TransactionCustodySummary> {
  const database = await getTindioDatabase();

  const rows = organizationId
    ? await database.getAllAsync<CountRow>(
        "SELECT state,COUNT(*) AS count FROM outbox_events WHERE organization_id=? AND state<>'SYNCED' GROUP BY state",
        organizationId,
      )
    : await database.getAllAsync<CountRow>(
        "SELECT state,COUNT(*) AS count FROM outbox_events WHERE state<>'SYNCED' GROUP BY state",
      );

  const onlineCheckoutRow = organizationId
    ? await database.getFirstAsync<{ count: number }>(
        "SELECT COUNT(*) AS count FROM checkout_intents WHERE organization_id=? AND state IN ('PREPARED','SUBMITTING','UNKNOWN')",
        organizationId,
      )
    : await database.getFirstAsync<{ count: number }>(
        "SELECT COUNT(*) AS count FROM checkout_intents WHERE state IN ('PREPARED','SUBMITTING','UNKNOWN')",
      );

  const stationDraftRow = organizationId
    ? await database.getFirstAsync<{ count: number }>(
        "SELECT COUNT(*) AS count FROM station_cash_drafts WHERE organization_id=?", organizationId)
    : await database.getFirstAsync<{ count: number }>(
        "SELECT COUNT(*) AS count FROM station_cash_drafts");
  const stationIntentRow = organizationId
    ? await database.getFirstAsync<{ count: number }>(
        "SELECT COUNT(*) AS count FROM (SELECT organization_id,idempotency_key FROM station_cash_checkout_intents WHERE acknowledged_at IS NULL UNION SELECT organization_id,idempotency_key FROM station_offline_checkout_intents WHERE acknowledged_at IS NULL) WHERE organization_id=?", organizationId)
    : await database.getFirstAsync<{ count: number }>(
        "SELECT COUNT(*) AS count FROM (SELECT organization_id,idempotency_key FROM station_cash_checkout_intents WHERE acknowledged_at IS NULL UNION SELECT organization_id,idempotency_key FROM station_offline_checkout_intents WHERE acknowledged_at IS NULL)");

  const workspaceRow=await database.getFirstAsync<{count:number}>("SELECT count(*) AS count FROM station_workspace_states"+(organizationId?" WHERE organization_id=?":""),...(organizationId?[organizationId]:[]));
  const financialRow=await database.getFirstAsync<{count:number}>("SELECT COUNT(*) AS count FROM account_financial_actions WHERE acknowledged_at IS NULL"+(organizationId?" AND organization_id=?":""),...(organizationId?[organizationId]:[]));
  const payInRow = await database.getFirstAsync<{count:number}>("SELECT COUNT(*) AS count FROM station_cash_pay_in_intents WHERE acknowledged_at IS NULL"+(organizationId?" AND organization_id=?":""),...(organizationId?[organizationId]:[]));
  const organizations = organizationId
    ? [{ organization_id: organizationId }]
    : await database.getAllAsync<{ organization_id: string }>(
        "SELECT organization_id FROM outbox_events WHERE state<>'SYNCED' UNION SELECT organization_id FROM checkout_intents WHERE state IN ('PREPARED','SUBMITTING','UNKNOWN') UNION SELECT organization_id FROM account_financial_actions WHERE acknowledged_at IS NULL UNION SELECT organization_id FROM station_workspace_states UNION SELECT organization_id FROM station_cash_drafts UNION SELECT organization_id FROM station_cash_checkout_intents WHERE acknowledged_at IS NULL UNION SELECT organization_id FROM station_cash_pay_in_intents WHERE acknowledged_at IS NULL UNION SELECT organization_id FROM station_offline_checkout_intents WHERE acknowledged_at IS NULL",
      );

  const counts = Object.fromEntries(
    rows.map((row) => [row.state, row.count]),
  );

  const localPending = counts.LOCAL_PENDING ?? 0;
  const syncing = counts.SYNCING ?? 0;
  const conflict = counts.CONFLICT ?? 0;
  const failed = counts.FAILED ?? 0;
  const unknown = rows.filter(row=>!["LOCAL_PENDING","SYNCING","CONFLICT","FAILED"].includes(row.state)).reduce((sum,row)=>sum+row.count,0);
  const accountFinancialActions=financialRow?.count??0;
  const onlineCheckoutIntents = onlineCheckoutRow?.count ?? 0;
  const stationWorkspaceStates=workspaceRow?.count??0;
  const stationCashDrafts = stationDraftRow?.count ?? 0;
  const stationCheckoutIntents = stationIntentRow?.count ?? 0;
  const stationCashPayInIntents = payInRow?.count ?? 0;

  return {
    unresolved:
      localPending + syncing + conflict + failed + unknown + accountFinancialActions + onlineCheckoutIntents + stationWorkspaceStates + stationCashDrafts + stationCheckoutIntents + stationCashPayInIntents,
    localPending,
    syncing,
    conflict,
    failed,
    unknown,
    onlineCheckoutIntents,
    accountFinancialActions,
    stationCashDrafts,
    stationWorkspaceStates,
    stationCheckoutIntents,
    stationCashPayInIntents,
    organizationCount: organizations.length,
  };
}

export async function canReleaseTransactionCustody(
  organizationId?: string,
) {
  const summary =
    await getTransactionCustodySummary(
      organizationId,
    );

  if (summary.unresolved > 0) {
    return {
      ok: false as const,
      summary,
      message:
        `TINDIO is protecting ${summary.unresolved} unresolved transaction(s). Synchronize or resolve them before leaving this transaction custody.`,
    };
  }

  return {
    ok: true as const,
    summary,
  };
}

/** Resume existing account work without releasing it or adopting station work. */
export async function canResumeAccountPosCustody(organizationId:string,employeeId:string,deviceId:string){
  const message="Saved work belongs to another operator, business or station. Restore its original authorized context before opening this POS.";
  const summary=await getTransactionCustodySummary();
  if(summary.stationWorkspaceStates||summary.stationCashDrafts||summary.stationCheckoutIntents||summary.stationCashPayInIntents)return {ok:false as const,message};
  const database=await getTindioDatabase();
  const foreignFinancial=await database.getFirstAsync<{count:number}>("SELECT COUNT(*) AS count FROM account_financial_actions WHERE acknowledged_at IS NULL AND (organization_id<>? OR employee_id<>? OR device_id<>?)",organizationId,employeeId,deviceId);
  if(!foreignFinancial||foreignFinancial.count>0)return {ok:false as const,message};
  const foreignIntent=await database.getFirstAsync<{count:number}>(
    "SELECT COUNT(*) AS count FROM checkout_intents WHERE state IN ('PREPARED','SUBMITTING','UNKNOWN') AND (organization_id<>? OR employee_id<>? OR device_id<>?)",organizationId,employeeId,deviceId);
  if(!foreignIntent||foreignIntent.count>0)return {ok:false as const,message};
  const outbox=await database.getAllAsync<{organization_id:string;device_id:string;snapshot_json:string;payload_json:string}>(
    "SELECT organization_id,device_id,snapshot_json,payload_json FROM outbox_events WHERE state<>'SYNCED'");
  for(const row of outbox){
    try{
      const snapshot=JSON.parse(row.snapshot_json),payload=JSON.parse(row.payload_json);
      if(row.organization_id!==organizationId||row.device_id!==deviceId||snapshot.organizationId!==organizationId||snapshot.employeeId!==employeeId||snapshot.deviceId!==deviceId
        ||!payload.offline||payload.offline.operatorManifest!==undefined)return {ok:false as const,message};
    }catch{return {ok:false as const,message};}
  }
  return {ok:true as const};
}
