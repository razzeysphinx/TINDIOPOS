import {hasCustody} from "@/features/offline/browser-custody";
const BLOCKED="Saved transactions or a saved cart belong to this browser. Open the prepared POS and resolve or explicitly discard eligible unsent work before changing account or business setup.";
export async function assertAccountTransitionAllowed(){
  if(typeof indexedDB==="undefined")throw new Error("Saved work storage is unavailable. Retry with storage enabled.");
  const [station,offline]=await Promise.all([
    hasCustody("tindio-station-sales",3,["pending-cash-sales","station-cash-drafts","station-cash-pay-ins"],()=>true),
    hasCustody("tindio-offline",5,["checkout-queue"],value=>!value||typeof value!=="object"||!("state" in value)||value.state!=="SYNCED"),
  ]);
  if(station||offline)throw new Error(BLOCKED);
}
