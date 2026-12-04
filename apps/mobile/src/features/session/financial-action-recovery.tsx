import {createContext,useContext,useEffect,useLayoutEffect,useRef,useState,type ReactNode} from 'react';
import {Text,View} from 'react-native';
import {acknowledgeFinancialAction,cancelFinancialAction,completeFinancialAction,financialApprovalRequest,loadFinancialAction,markFinancialSubmitting,markFinancialUnknown,prepareFinancialAction,saveFinancialApproval,type FinancialAction,type FinancialActionDraft,type FinancialScope} from '../../db/financial-actions';
import {useBusinessContext} from '../business/use-business-context';
import {useTerminalDevice} from '../device/use-terminal-device';
import {recordPosV2CashMovement,refundPosV2Receipt} from '../../lib/tindio-api';
import {ActionApprovalScreen} from './action-approval-screen';
import {TindioScreen} from '../../ui/tindio-screen';
import {TindioFeedback} from '../../ui/tindio-feedback';
import {TindioButton} from '../../ui/tindio-button';

const StartContext=createContext<((scope:FinancialScope,draft:FinancialActionDraft)=>Promise<void>)|null>(null);
// Keep a live request locked even if its route/layout unmounts before it settles.
const executing=new Set<string>();
export function useFinancialAction(){const start=useContext(StartContext);if(!start)throw Error('Financial action recovery is unavailable.');return start;}
type CurrentAccess=Pick<ReturnType<typeof useBusinessContext>,'data'|'mode'>&{terminal:ReturnType<typeof useTerminalDevice>};
function accessMatches(c:CurrentAccess,scope:FinancialScope,kind:FinancialActionDraft['kind']){
  const core=c.data?.core,{identity,loading}=c.terminal,binding=identity?.binding;
  return Boolean(c.mode==='online'&&!loading&&!c.terminal.error&&core&&identity&&binding
    &&core.organization.id===scope.organizationId&&core.employee.id===scope.employeeId
    &&identity.organizationId===scope.organizationId&&identity.credential.deviceId===scope.deviceId
    &&binding.storeId===scope.storeId&&binding.registerId===scope.registerId
    &&core.storeIds.includes(scope.storeId)&&core.permissions.includes(kind==='REFUND'?'sales.refund':'cash.pay_out'));
}

export function FinancialActionRecovery({children}:{children:ReactNode}){
  const {data,mode,reload}=useBusinessContext();
  const core=data?.core,terminal=useTerminalDevice(core?.organization.id);
  const [action,setAction]=useState<FinancialAction|null>(null),[loaded,setLoaded]=useState(false),[error,setError]=useState(''),[busy,setBusy]=useState(false);
  const mounted=useRef(false),starting=useRef(false);
  const live=useRef({data,mode,terminal});
  useLayoutEffect(()=>{live.current={data,mode,terminal};},[data,mode,terminal]);
  useEffect(()=>{mounted.current=true;void loadFinancialAction().then(value=>{if(mounted.current){setAction(value);setLoaded(true);}}).catch(()=>{if(mounted.current)setError('Saved financial work could not be read. Retry without clearing application storage.');});return()=>{mounted.current=false;};},[]);
  async function refresh(){const saved=await loadFinancialAction();if(mounted.current){setAction(saved);setLoaded(true);setError('');}return saved;}
  function authorized(scope:FinancialScope,kind:FinancialActionDraft['kind']){
    return mounted.current&&accessMatches(live.current,scope,kind);
  }
  async function start(scope:FinancialScope,draft:FinancialActionDraft){
    if(starting.current)throw Error('A financial action is already being saved.');
    if(!authorized(scope,draft.kind))throw Error('Restore the authorized account and terminal assignment before continuing.');
    starting.current=true;
    try{await prepareFinancialAction(scope,draft);await refresh();}finally{starting.current=false;}
  }
  async function execute(original:FinancialAction,approvalRequestId:string|null){
    const key=original.draft.values.idempotencyKey;
    if(executing.has(key)||!authorized(original.scope,original.draft.kind))return false;
    executing.add(key);
    try{
      const saved=await loadFinancialAction();
      if(!saved||saved.draft.values.idempotencyKey!==key)throw Error('Restore the original saved action.');
      if(saved.state==='COMPLETED'){await refresh();return true;}
      await markFinancialSubmitting(original,approvalRequestId);
      if(!authorized(original.scope,original.draft.kind))throw Error('Account or terminal access changed. The original action remains saved.');
      const d=original.draft,org=original.scope.organizationId;
      const result=d.kind==='REFUND'
        ?await refundPosV2Receipt(org,d.receiptId,{...d.values,receiptId:d.receiptId,approvalRequestId})
        :await recordPosV2CashMovement(org,{...d.values,approvalRequestId});
      if(!result.ok)throw Error(result.message);
      // Record confirmed money before any UI/current-context checks or refreshes.
      await completeFinancialAction(original,result);
      await refresh();return true;
    }catch(e){
      await markFinancialUnknown(original).catch(()=>undefined);
      if(mounted.current)setError(e instanceof Error?e.message:'Outcome unconfirmed. Retry only the original action.');
      return false;
    }finally{executing.delete(key);}
  }
  async function finish(cancel:boolean){
    if(!action||busy||executing.has(action.draft.values.idempotencyKey)||!authorized(action.scope,action.draft.kind))return;
    setBusy(true);
    try{if(cancel)await cancelFinancialAction(action);else await acknowledgeFinancialAction(action);await refresh();await reload(action.scope.organizationId).catch(()=>undefined);}
    catch(e){setError(e instanceof Error?e.message:'Saved action could not be updated.');}
    finally{if(mounted.current)setBusy(false);}
  }
  function recovery(){
   if(!loaded)return <TindioScreen><TindioFeedback kind={error?'error':'loading'} title="Checking saved financial work" description={error||'Restoring any original refund or pay-out.'}/>{error?<TindioButton onPress={()=>void refresh().catch(()=>undefined)}>Retry saved work</TindioButton>:null}</TindioScreen>;
   if(action){
    if(!accessMatches({data,mode,terminal},action.scope,action.draft.kind))return <TindioScreen><TindioFeedback kind="restriction" title="Original financial action protected" description="Reconnect and restore its original operator, business, terminal assignment and permission to continue. The saved action has not been discarded."/><TindioButton onPress={()=>void Promise.all([reload(),terminal.reload()]).catch(()=>undefined)}>Refresh access</TindioButton></TindioScreen>;
    if(action.state==='COMPLETED')return <TindioScreen><TindioFeedback kind="review" title={action.draft.kind==='REFUND'?'Refund confirmed':'Pay-out confirmed'} description={action.result?.message??'Original action confirmed.'}/>{action.result?.data?<Text>Refund #{action.result.data.refundNumber}</Text>:null}<TindioButton disabled={busy} onPress={()=>void finish(false)}>Continue</TindioButton>{error?<Text accessibilityRole="alert">{error}</Text>:null}</TindioScreen>;
    return <><ActionApprovalScreen key={action.draft.values.idempotencyKey} organizationId={action.scope.organizationId} request={financialApprovalRequest(action)} summary={action.draft.kind==='REFUND'?'Receipt #'+action.draft.receiptNumber+' · '+action.draft.values.items.length+' selected line(s)':'Pay out '+(core?.organization.currencyCode??'')+' '+action.draft.values.amount} initialRequestId={action.approvalRequestId} initialSubmitted={action.state!=='PREPARED'} onPrepared={async id=>{if(!authorized(action.scope,action.draft.kind))throw Error('Account access changed.');await saveFinancialApproval(action,id);if(mounted.current)setAction({...action,approvalRequestId:id});}} onExecute={id=>execute(action,id)} onCancel={()=>void finish(true)}/>{error?<Text accessibilityRole="alert">{error}</Text>:null}</>;
   }
   return null;
  }
  // Hide the existing stack during review without unmounting its current cart.
  return <StartContext.Provider value={start}><View style={{flex:1}}>{loaded?<View accessibilityElementsHidden={!!action} importantForAccessibility={action?'no-hide-descendants':'auto'} style={{flex:1,display:action?'none':'flex'}}>{children}</View>:null}{recovery()}</View></StartContext.Provider>;
}
