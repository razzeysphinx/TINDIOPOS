import {useCallback,useEffect,useLayoutEffect,useRef,useState} from 'react';
import {Pressable,StyleSheet,Text,View} from 'react-native';
import type {PosCustomer} from '@tindio/contracts';
import {StationOverlay} from '../station/station-overlay';
import {TindioScreen} from '../../ui/tindio-screen';import {TindioButton} from '../../ui/tindio-button';import {TindioInput} from '../../ui/tindio-input';import {tindioTheme} from '../../ui/theme';
export type CashierCustomerPickerProps={selectedCustomer:PosCustomer|null;customerQuery:string;customerRows:PosCustomer[];online:boolean;canCreate:boolean;newCustomerName:string;newCustomerEmail:string;newCustomerPhone:string;busy?:boolean;message?:string|null;disabled?:boolean;
 onQuery:(value:string)=>void;onSearch:()=>void;onSelect:(value:PosCustomer|null)=>void;onNewCustomerName:(value:string)=>void;onNewCustomerEmail:(value:string)=>void;onNewCustomerPhone:(value:string)=>void;onCreate:()=>void;};
export function CashierCustomerPicker({selectedCustomer,customerQuery,customerRows,online,canCreate,newCustomerName,newCustomerEmail,newCustomerPhone,busy=false,message=null,disabled=false,onQuery,onSearch,onSelect,onNewCustomerName,onNewCustomerEmail,onNewCustomerPhone,onCreate}:CashierCustomerPickerProps){
 const [open,setOpen]=useState(false),[createMode,setCreateMode]=useState(false);const searchRef=useRef(onSearch),openingCustomer=useRef<string|null>(null);
 useLayoutEffect(()=>{searchRef.current=onSearch;},[onSearch]);
 useEffect(()=>{if(!open||createMode||disabled)return;const timer=setTimeout(()=>searchRef.current(),customerQuery.trim()?180:0);return()=>clearTimeout(timer);},[open,createMode,disabled,customerQuery,online]);
 useEffect(()=>{if(!open||!createMode||!selectedCustomer||selectedCustomer.id===openingCustomer.current)return;const timer=setTimeout(()=>{setOpen(false);setCreateMode(false);},0);return()=>clearTimeout(timer);},[open,createMode,selectedCustomer]);
 useEffect(()=>{if(!disabled)return;const timer=setTimeout(()=>{setOpen(false);setCreateMode(false);},0);return()=>clearTimeout(timer);},[disabled]);
 const close=useCallback(()=>{if(createMode&&busy)return;setOpen(false);setCreateMode(false);},[createMode,busy]);
 const show=()=>{if(disabled)return;openingCustomer.current=selectedCustomer?.id??null;setCreateMode(false);setOpen(true);};
 return <View style={styles.section}>
  {selectedCustomer?<View style={styles.selected}><View style={{flex:1}}><Text style={styles.label}>Customer</Text><Text style={styles.name} numberOfLines={1}>{selectedCustomer.fullName}</Text><Text style={styles.meta}>#{selectedCustomer.customerNumber} · {selectedCustomer.loyaltyPoints} loyalty points</Text></View><TindioButton disabled={disabled} variant="ghost" onPress={show}>Change</TindioButton><TindioButton accessibilityLabel="Remove selected customer" disabled={disabled} variant="ghost" onPress={()=>onSelect(null)}>Remove</TindioButton></View>:<TindioButton disabled={disabled} variant="secondary" onPress={show}>Add customer</TindioButton>}
  <StationOverlay visible={open&&!disabled} onRequestClose={close}><TindioScreen scroll testID="cashier-customer-picker">
   <View style={styles.heading}><Text accessibilityRole="header" style={styles.title}>{createMode?'New customer':'Add customer'}</Text><TindioButton disabled={createMode&&busy} variant="ghost" onPress={close}>Return to sale</TindioButton></View>
   {createMode?<>
    <TindioInput autoFocus editable={!busy} label="Name" value={newCustomerName} onChangeText={onNewCustomerName} maxLength={160}/>
    <TindioInput editable={!busy} autoCapitalize="none" keyboardType="email-address" label="Email (optional)" value={newCustomerEmail} onChangeText={onNewCustomerEmail} maxLength={320}/>
    <TindioInput editable={!busy} keyboardType="phone-pad" label="Phone (optional)" value={newCustomerPhone} onChangeText={onNewCustomerPhone} maxLength={40}/>
    <TindioButton busy={busy} disabled={!online||!canCreate||!newCustomerName.trim()} onPress={onCreate}>Create and select customer</TindioButton>
    <TindioButton disabled={busy} variant="ghost" onPress={()=>setCreateMode(false)}>Back to customer search</TindioButton>
   </>:<>
    <TindioInput autoFocus label="Find customer" placeholder="Name, email, phone or customer number" value={customerQuery} onChangeText={onQuery} onSubmitEditing={onSearch} returnKeyType="search"/>
    {!online?<Text style={styles.meta}>Showing customers saved on this device. Customer creation requires a connection.</Text>:null}
    <TindioButton busy={busy} variant="secondary" onPress={onSearch}>{online?'Search customers':'Search saved customers'}</TindioButton>
    {!busy&&!message&&!customerRows.length?<Text style={styles.meta}>No customers found. Try another name, phone or customer number.</Text>:null}
    {customerRows.map(customer=><Pressable key={customer.id} accessibilityRole="button" accessibilityLabel={'Select '+customer.fullName} onPress={()=>{if(disabled)return;onSelect(customer);setOpen(false);}} style={styles.row}><Text style={styles.name}>{customer.fullName}</Text><Text style={styles.meta}>#{customer.customerNumber} · {customer.phone??customer.email??customer.loyaltyCardCode}</Text></Pressable>)}
    {canCreate&&online?<TindioButton variant="secondary" onPress={()=>setCreateMode(true)}>New customer</TindioButton>:null}
   </>}
   {message?<Text accessibilityRole="alert" style={styles.meta}>{message}</Text>:null}
  </TindioScreen></StationOverlay>
 </View>;
}
const styles=StyleSheet.create({section:{gap:tindioTheme.space.sm},selected:{flexDirection:'row',alignItems:'center',gap:tindioTheme.space.xs},heading:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',flexWrap:'wrap',gap:tindioTheme.space.sm},title:{...tindioTheme.typography.role.title,color:tindioTheme.color.content.primary},label:{...tindioTheme.typography.role.caption,color:tindioTheme.color.content.secondary},name:{...tindioTheme.typography.role.body,color:tindioTheme.color.content.primary,fontWeight:'600'},meta:{...tindioTheme.typography.role.caption,color:tindioTheme.color.content.secondary},row:{minHeight:56,padding:tindioTheme.space.md,borderBottomWidth:1,borderBottomColor:tindioTheme.color.border.default,gap:tindioTheme.space.xs}});
