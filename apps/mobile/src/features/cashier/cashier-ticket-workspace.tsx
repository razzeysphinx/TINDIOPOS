import {useCallback,useState} from 'react';
import {Pressable,StyleSheet,Text,View} from 'react-native';
import type {PosOpenTicket,PosTicketAssignee,PosTicketTemplate} from '@tindio/contracts';
import {StationOverlay} from '../station/station-overlay';
import {TindioScreen} from '../../ui/tindio-screen';import {TindioButton} from '../../ui/tindio-button';import {TindioInput} from '../../ui/tindio-input';import {tindioTheme} from '../../ui/theme';
type Props={compact?:boolean;assignees?:PosTicketAssignee[];templates?:PosTicketTemplate[];canAssign?:boolean;assignedEmployeeId?:string|null;diningOptionId?:string|null;diningOptions?:Array<{id:string;name:string}>;onAssignedEmployee?:(value:string|null)=>void;onDiningOption?:(value:string|null)=>void;tickets:PosOpenTicket[];activeTicketId:string|null;hasCart:boolean;label:string;note:string;online:boolean;disabled:boolean;saving:boolean;loading:boolean;message:string|null;onLabel:(value:string)=>void;onNote:(value:string)=>void;onLoad:()=>Promise<void>;onReopen:(ticket:PosOpenTicket)=>void;onSave:(newSale:boolean)=>Promise<boolean>;};
export function CashierTicketWorkspace({compact=false,assignees=[],templates=[],canAssign=false,assignedEmployeeId=null,diningOptionId=null,diningOptions=[],onAssignedEmployee,onDiningOption,tickets,activeTicketId,hasCart,label,note,online,disabled,saving,loading,message,onLabel,onNote,onLoad,onReopen,onSave}:Props){
 const [screen,setScreen]=useState<'list'|'save'|'actions'|null>(null),[query,setQuery]=useState(''),[replacement,setReplacement]=useState<PosOpenTicket|null>(null);
 const unavailable=disabled||!online||saving;
 const close=useCallback(()=>{if(saving)return;setScreen(null);setReplacement(null);},[saving]);
 const reopen=(ticket:PosOpenTicket)=>{if(unavailable)return;if(hasCart){setReplacement(ticket);return;}onReopen(ticket);close();};
 async function save(newSale:boolean){if(unavailable)return;if(await onSave(newSale))close();}
 const normalized=query.trim().toLocaleLowerCase();const visible=tickets.filter(t=>[t.label,t.customer?.fullName??'',t.note??''].some(v=>v.toLocaleLowerCase().includes(normalized)));
 const actions=<><TindioButton disabled={unavailable||!hasCart} variant="secondary" onPress={()=>{setScreen('save');void onLoad();}}>{activeTicketId?'Update ticket':'Hold ticket'}</TindioButton><TindioButton disabled={unavailable} variant="secondary" onPress={()=>{setQuery('');setReplacement(null);setScreen('list');void onLoad();}}>Open tickets</TindioButton></>;
 return <View style={styles.toolbar}>{compact?<TindioButton variant="secondary" disabled={unavailable} onPress={()=>setScreen('actions')}>Tickets</TindioButton>:actions}
  <StationOverlay visible={!!screen&&!disabled} onRequestClose={close}><TindioScreen scroll testID="cashier-ticket-workspace">
   <View style={styles.heading}><Text accessibilityRole="header" style={styles.title}>{replacement?'Replace current cart?':screen==='actions'?'Tickets':screen==='save'?(activeTicketId?'Update ticket':'Hold ticket'):'Open tickets'}</Text><TindioButton disabled={saving} variant="ghost" onPress={close}>Return to sale</TindioButton></View>
   {replacement?<><Text>Your current cart will be replaced by {replacement.label}. Keep it and hold your changes first if needed.</Text><TindioButton disabled={unavailable} onPress={()=>{onReopen(replacement);setReplacement(null);setScreen(null);}}>Reopen ticket</TindioButton><TindioButton variant="secondary" onPress={()=>setReplacement(null)}>Keep current cart</TindioButton></>:screen==='actions'?<View style={styles.toolbar}>{actions}</View>:screen==='save'?<>
    {!activeTicketId&&templates.length&&onDiningOption?<View><Text accessibilityRole="header">Start from a template</Text>{templates.map(template=><TindioButton key={template.id} disabled={unavailable} variant="secondary" onPress={()=>{if(unavailable)return;onLabel(template.label);onNote(template.note??'');onDiningOption(template.diningOptionId);}}>{template.label}</TindioButton>)}</View>:null}
    <TindioInput autoFocus editable={!saving} label="Ticket label" maxLength={100} value={label} onChangeText={onLabel} placeholder="Table, customer or order name"/>
    <TindioInput editable={!saving} label="Optional note" maxLength={500} value={note} onChangeText={onNote} multiline/>
    {onDiningOption?<View><Text accessibilityRole="header">Dining option</Text>{[{id:null,name:'No dining option'},...diningOptions].map(option=><TindioButton key={option.id??'none'} disabled={unavailable} accessibilityState={{selected:diningOptionId===option.id}} variant={diningOptionId===option.id?'primary':'secondary'} onPress={()=>{if(!unavailable)onDiningOption(option.id);}}>{option.name}</TindioButton>)}</View>:null}
    {canAssign&&onAssignedEmployee?<View><Text accessibilityRole="header">Assigned employee</Text>{[{id:null,fullName:'Current cashier'},...assignees].map(assignee=><TindioButton key={assignee.id??'current'} disabled={unavailable} accessibilityState={{selected:assignedEmployeeId===assignee.id}} variant={assignedEmployeeId===assignee.id?'primary':'secondary'} onPress={()=>{if(!unavailable)onAssignedEmployee(assignee.id);}}>{assignee.fullName}</TindioButton>)}</View>:null}
    <TindioButton busy={saving} disabled={unavailable||!hasCart||!label.trim()} onPress={()=>void save(false)}>{activeTicketId?'Update ticket':'Hold ticket'}</TindioButton>
    <TindioButton disabled={unavailable||!hasCart||!label.trim()} variant="secondary" onPress={()=>void save(true)}>Save and start new sale</TindioButton>
   </>:<>
    <TindioInput label="Find ticket" value={query} onChangeText={setQuery} placeholder="Ticket label, customer or note"/>
    <TindioButton busy={loading} disabled={unavailable} variant="secondary" onPress={()=>void onLoad()}>Refresh tickets</TindioButton>
    {!loading&&!visible.length?<Text>{query.trim()?'No matching tickets. Try another search.':'No open tickets. Hold a cart to save it for later.'}</Text>:null}
    {visible.map(ticket=><Pressable key={ticket.id} accessibilityRole="button" accessibilityLabel={'Reopen '+ticket.label} disabled={unavailable} onPress={()=>reopen(ticket)} style={styles.row}><Text style={styles.name}>{ticket.label}{ticket.id===activeTicketId?' · Current ticket':''}</Text><Text>{ticket.cart.length} line(s){ticket.customer?' · '+ticket.customer.fullName:''}</Text></Pressable>)}
   </>}
   {!online?<Text>Reconnect to save or reopen tickets.</Text>:null}{message?<Text accessibilityRole="alert">{message}</Text>:null}
  </TindioScreen></StationOverlay>
 </View>;
}
const styles=StyleSheet.create({toolbar:{flexDirection:'row',flexWrap:'wrap',gap:tindioTheme.space.sm},heading:{flexDirection:'row',flexWrap:'wrap',justifyContent:'space-between',alignItems:'center',gap:tindioTheme.space.sm},title:{...tindioTheme.typography.role.title,color:tindioTheme.color.content.primary},row:{minHeight:56,padding:tindioTheme.space.md,gap:tindioTheme.space.xs,borderBottomWidth:1,borderBottomColor:tindioTheme.color.border.default},name:{...tindioTheme.typography.role.body,fontWeight:'600',color:tindioTheme.color.content.primary}});
