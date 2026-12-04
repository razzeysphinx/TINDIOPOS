import {router,useFocusEffect} from 'expo-router';
import {useCallback,useLayoutEffect,useRef,useState} from 'react';
import type {PosReceiptSummary} from '@tindio/contracts';
import {saveReceiptSummaries,searchCachedReceiptSummaries} from '../../src/db/receipt-cache';
import {searchLocalReceipts,type LocalReceipt} from '../../src/db/local-receipts';
import {useBusinessContext} from '../../src/features/business/use-business-context';
import {formatMoney} from '../../src/features/cashier/cashier-format';
import {fetchPosV2Receipts} from '../../src/lib/tindio-api';
import {TindioButton} from '../../src/ui/tindio-button';import {TindioCard} from '../../src/ui/tindio-card';import {TindioFeedback} from '../../src/ui/tindio-feedback';import {TindioInput} from '../../src/ui/tindio-input';import {TindioScreen} from '../../src/ui/tindio-screen';import {TindioListItem,TindioWorkspaceHeader,TindioWorkspaceSection} from '../../src/ui/tindio-workspace';
type Page={scope:string;source:'official'|'device';query:string;official:PosReceiptSummary[];local:LocalReceipt[];hasMore:boolean;cursors:number[]};
export default function Receipts(){
 const {data,mode}=useBusinessContext(),core=data?.core;
 const [query,setQuery]=useState(''),[chosenSource,setSource]=useState<'official'|'device'>('official'),[page,setPage]=useState<Page|null>(null),[message,setMessage]=useState(''),[loading,setLoading]=useState(false);
 const queryRef=useRef(''),sequence=useRef(0),scopeRef=useRef('');const invalidate=useCallback(()=>{sequence.current++;},[]);
 const canView=!!core?.permissions.includes('receipts.view');
 const source=mode==='online'?chosenSource:'device';
 const scope=(core?.organization.id??'')+':'+(core?.employee.id??'')+':'+mode+':'+(core?.storeIds??[]).join(',')+':'+canView;
 useLayoutEffect(()=>{scopeRef.current=scope;},[scope]);
 const load=useCallback(async(searchQuery:string,cursors:number[]=[])=>{
  if(!core||!canView)return;const attempt=++sequence.current;const current=()=>sequence.current===attempt&&scopeRef.current===scope;
  setLoading(true);setMessage('');
  try{
   if(source==='official'){
    const result=await fetchPosV2Receipts(core.organization.id,{query:searchQuery,before:cursors.at(-1)});
    if(!current())return;
    if(!Array.isArray(result.receipts)||!result.receipts.every(row=>core.storeIds.includes(row.store_id)))throw Error('Receipt access changed. Refresh your business access.');
    setPage({scope,source,query:searchQuery,official:result.receipts,local:[],hasMore:result.hasMore,cursors});
    try{await saveReceiptSummaries(core.organization.id,result);}catch{if(current())setMessage('History loaded, but it could not be saved for offline viewing.');}
   }else{
    const [local,official]=await Promise.all([searchLocalReceipts(core.organization.id,core.storeIds,searchQuery),searchCachedReceiptSummaries(core.organization.id,core.storeIds,searchQuery)]);
    if(current())setPage({scope,source,query:searchQuery,official,local,hasMore:false,cursors:[]});
   }
  }catch{if(current())setMessage('Receipt history could not be loaded. Refresh or try another search. Saved device records remain available.');}
  finally{if(current())setLoading(false);}
 },[core,canView,scope,source]);
 useFocusEffect(useCallback(()=>{void load(queryRef.current);return invalidate;},[load,invalidate]));
 if(!core||!canView)return <TindioScreen><TindioFeedback title="Receipt access unavailable" description="Select an authorized business and employee with receipt access." kind="restriction"/></TindioScreen>;
 const current=page?.scope===scope&&page.source===source?page:null;
 const receipts=current?.official??[],local=current?.local??[];
 return <TindioScreen scroll testID="receipts-scroll">
  <TindioWorkspaceHeader eyebrow="RECEIPTS" title="Receipt history" description="Find recent sales or review records saved on this device." trailing={<TindioButton variant="ghost" onPress={()=>{if(router.canGoBack())router.back();else router.replace("/(app)/pos");}}>Back</TindioButton>}/>
  <TindioCard><TindioInput accessibilityLabel="Receipt search" label="Find receipt" placeholder="Receipt number, cashier or store" value={query} onChangeText={value=>{queryRef.current=value;setQuery(value);}} onSubmitEditing={()=>void load(query)} returnKeyType="search"/>
   <TindioButton busy={loading} onPress={()=>void load(query)}>Search receipts</TindioButton>
  </TindioCard>
  <TindioButton variant={source==='official'?'primary':'secondary'} disabled={mode!=='online'} accessibilityState={{selected:source==='official'}} onPress={()=>setSource('official')}>Official receipts</TindioButton>
  <TindioButton variant={source==='device'?'primary':'secondary'} accessibilityState={{selected:source==='device'}} onPress={()=>setSource('device')}>On this device</TindioButton>
  {source==='device'?<><TindioFeedback title="Saved device records" description="Provisional records keep their own reference until synchronization. Official detail, delivery and refunds require a connection." kind="review"/>
   {local.map(row=><TindioListItem key={row.eventId} title={row.officialReceiptNumber===null?'Provisional '+row.localReference:'Receipt #'+row.officialReceiptNumber} detail={row.snapshot.version===2?row.snapshot.storeName:'Saved device sale'} meta={formatMoney(row.snapshot.totalMinor,row.snapshot.currencyCode)} onPress={()=>router.push(('/local-receipt/'+row.eventId) as never)}/>)}
   {!loading&&!local.length?<TindioFeedback title="No saved sales" description="No matching durable sale records are saved on this device." kind="empty"/>:null}
  </>:null}
  <TindioWorkspaceSection title={source==='official'?'Official receipts':'Saved official summaries'}>
   {receipts.map(row=><TindioListItem key={row.receipt_id} title={'Receipt #'+row.receipt_number} detail={row.store_name+' · '+row.cashier_name+(row.refund_count?' · '+row.refund_count+' refund(s)':'')} meta={formatMoney(row.total_minor,row.currency_code)} disabled={mode!=='online'} onPress={()=>router.push(('/receipt/'+row.receipt_id) as never)}/>)}
   {!loading&&!receipts.length?<TindioFeedback title="No matching receipts" description="Try another receipt number, cashier or store." kind="empty"/>:null}
  </TindioWorkspaceSection>
  {source==='official'&&current&&(current.cursors.length>0||current.hasMore)?<>
   <TindioButton disabled={loading||!current.cursors.length} variant="secondary" onPress={()=>void load(current.query,current.cursors.slice(0,-1))}>Newer receipts</TindioButton>
   <TindioButton disabled={loading||!current.hasMore||!receipts.length} variant="secondary" onPress={()=>{const before=receipts.at(-1)?.receipt_number;if(before)void load(current.query,[...current.cursors,before]);}}>Older receipts</TindioButton>
  </>:null}
  {source==='device'?<TextLimit/>:null}
  <TindioButton disabled={loading} variant="secondary" onPress={()=>void load(query)}>Refresh history</TindioButton>
  {message?<TindioFeedback title="Receipt update" description={message} kind="review"/>:null}
 </TindioScreen>;
}
function TextLimit(){return <TindioFeedback title="Search saved history" description="Saved lists show up to 25 recent records per section. Search to narrow the results." kind="review"/>;}
