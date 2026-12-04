import {readAccountApprovedCheckout} from "../checkout/account-discount-custody";
function openExisting(name:string):Promise<IDBDatabase|null>{
  return new Promise((resolve,reject)=>{
    let absent=false,blocked=false;const request=indexedDB.open(name);
    request.onupgradeneeded=()=>{absent=true;request.transaction?.abort();};
    request.onsuccess=()=>{if(blocked)request.result.close();else resolve(request.result);};
    request.onerror=()=>absent?resolve(null):reject(new Error("Saved work could not be inspected."));
    request.onblocked=()=>{blocked=true;reject(new Error("Another tab is using saved work. Close that tab and retry."));};
  });
}
export async function hasCustody(name:string,maxVersion:number,stores:string[],isPending:(value:unknown)=>boolean){
  const db=await openExisting(name);if(!db)return false;
  try{
    if(db.version>maxVersion)throw new Error("Saved work needs a newer app. Do not clear browser storage.");
    const present=stores.filter(store=>db.objectStoreNames.contains(store));
    if(!present.length)return false;
    return await new Promise<boolean>((resolve,reject)=>{
      const tx=db.transaction(present,"readonly");let pending=false;
      for(const store of present){const request=tx.objectStore(store).openCursor();request.onsuccess=()=>{const cursor=request.result;if(!cursor)return;pending=pending||isPending(cursor.value);if(!pending)cursor.continue();};}
      tx.oncomplete=()=>resolve(pending);tx.onerror=tx.onabort=()=>reject(new Error("Saved work could not be inspected. Retry without clearing this browser."));
    });
  }finally{db.close();}
}

export async function assertLegacyDeliveryResolved(){
 if(typeof localStorage!=="undefined"&&readAccountApprovedCheckout())throw new Error("Resolve the original approved account checkout before changing workspace. Saved work stays in this browser.");
 if(typeof indexedDB==="undefined")throw new Error("Saved work storage is unavailable. Retry with storage enabled.");
 if(await hasCustody("tindio-offline",5,["checkout-queue"],value=>!value||typeof value!=="object"||!("state" in value)||value.state!=="SYNCED"))
  throw new Error("Saved sales need synchronization or authorized review before new payments or drawer changes. Saved work stays in this browser.");
}

export const ACCOUNT_POS_QUEUE_RECOVERY_REQUIRED="Saved sales belong to another account, business or device. Sign in with their original account to recover them. The queue has not been cleared.";

export function accountQueueRecordCanResume(value:unknown,scope:string,organizationId:string,deviceId:string):boolean{
 if(!value||typeof value!=="object"||Array.isArray(value))return false;
 const row=value as Record<string,unknown>;
 if(row.state==="SYNCED")return true;
 if(row.state!==undefined&&!["DRAFT","LOCAL_PENDING","SYNCING","CONFLICT","FAILED","queued","syncing","review"].includes(String(row.state)))return false;
 if(row.scope!==scope||typeof row.idempotencyKey!=="string"||!row.idempotencyKey
   ||(row.deviceScope!=null&&row.deviceScope!==organizationId)||(row.deviceId!=null&&row.deviceId!==deviceId))return false;
 const payload=row.payload;
 return !!payload&&typeof payload==="object"&&!Array.isArray(payload)
  &&"idempotencyKey" in payload&&payload.idempotencyKey===row.idempotencyKey;
}

/** Allows the existing account cashier to recover only its own original queue. */
export async function assertAccountPosQueueScope(scope:string,organizationId:string,deviceId:string){
 if(typeof localStorage!=='undefined'){const saved=readAccountApprovedCheckout();if(saved&&(saved.accountScope!==scope||saved.organizationId!==organizationId||saved.deviceId!==deviceId))throw new Error(ACCOUNT_POS_QUEUE_RECOVERY_REQUIRED);}
 if(typeof indexedDB==="undefined")throw new Error("Saved work storage is unavailable. Retry with storage enabled.");
 if(await hasCustody("tindio-offline",5,["checkout-queue"],value=>!accountQueueRecordCanResume(value,scope,organizationId,deviceId)))
  throw new Error(ACCOUNT_POS_QUEUE_RECOVERY_REQUIRED);
}
