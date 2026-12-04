import {Pressable,Text,View,StyleSheet} from "react-native";
import {tindioTheme} from "../../ui/theme";
export function StationPinPad({value,length,minimum,disabled,label,onChange,onComplete,clean=false}:{
 value:string;length:number|null;minimum:number;disabled:boolean;label:string;
 onChange(value:string):void;onComplete(value:string):void;
 clean?:boolean;
}){
 if(length&&length<minimum)return <Text accessibilityRole="alert">Your PIN needs an update for this station. Ask an authorized manager.</Text>;
 const update=(next:string)=>{if(disabled)return;onChange(next);if(length&&next.length===length)onComplete(next);};
 return <View style={styles.pad}>
  <Text style={styles.label}>{clean?"Enter PIN":length?"Enter your "+length+"-digit PIN":label}</Text>
  <Text accessibilityLabel={label+", "+value.length+" digits entered"} style={styles.dots}>{"● ".repeat(value.length)+"○ ".repeat(Math.max(0,(length??minimum)-value.length))}</Text>
  {!clean?<Text style={styles.hint}>{length?"POS opens automatically when your PIN is correct.":"Existing PIN: enter it in full, then Continue once. Future unlocks can open automatically."}</Text>:null}
  <View style={styles.keys}>{(clean?["1","2","3","4","5","6","7","8","9","","0","clear"]:["1","2","3","4","5","6","7","8","9","clear","0","delete"]).map(key=>key===""?<View key="blank" style={[styles.key,styles.flatKey]} />:<Pressable key={key}
   accessibilityRole="button" accessibilityLabel={key==="clear"?"Clear PIN":key==="delete"?"Delete last PIN digit":"Enter "+key}
   disabled={disabled||((key==="clear"||key==="delete")?!value.length:value.length>=(length??12))}
   onPress={()=>update(key==="clear"?"":key==="delete"?value.slice(0,-1):value+key)}
   style={({pressed})=>[styles.key,clean&&styles.flatKey,pressed&&styles.pressed,disabled&&styles.disabled]}>
   <Text style={key==="clear"||key==="delete"?styles.command:styles.digit}>{key==="clear"?"Clear":key==="delete"?"⌫":key}</Text>
  </Pressable>)}</View>
  {!length&&!clean?<Pressable accessibilityRole="button" disabled={disabled||value.length<minimum} onPress={()=>onComplete(value)} style={styles.continue}><Text>Continue</Text></Pressable>:null}
  {disabled?<Text accessibilityLiveRegion="polite">Checking PIN…</Text>:null}
 </View>;
}
const styles=StyleSheet.create({
 pad:{gap:10,width:"100%",maxWidth:480,alignSelf:"center"},label:{fontSize:16,fontWeight:"400",textAlign:"center"},
 dots:{fontSize:24,textAlign:"center",minHeight:38,color:tindioTheme.color.brand.primary},hint:{textAlign:"center",fontSize:14,color:tindioTheme.color.content.secondary},
 keys:{flexDirection:"row",flexWrap:"wrap"},key:{flexBasis:"33.333%",flexGrow:1,minHeight:72,borderWidth:0.5,borderColor:"#E8ECE9",borderRadius:12,justifyContent:"center",alignItems:"center"},
 flatKey:{borderRadius:0},
 digit:{fontSize:28,fontWeight:"600",color:tindioTheme.color.content.primary},command:{fontSize:17,color:tindioTheme.color.content.primary},
 pressed:{backgroundColor:tindioTheme.color.status.success.surface},disabled:{opacity:0.5},continue:{minHeight:48,alignItems:"center",justifyContent:"center"},
});
