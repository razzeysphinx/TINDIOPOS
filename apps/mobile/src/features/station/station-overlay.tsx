import {createContext,useCallback,useContext,useEffect,useId,useLayoutEffect,useMemo,useState,type ReactNode} from "react";
import {BackHandler,StyleSheet,View} from "react-native";
import {tindioTheme} from "../../ui/theme";

type Entry={id:string;children:ReactNode;onRequestClose:()=>void};
const OverlayContext=createContext<{show:(entry:Entry)=>void;hide:(id:string)=>void}|null>(null);

// Native Android dialogs blur the activity. Keep station screens in the same
// window so real OS focus loss can still lock the register without exceptions.
export function StationOverlayProvider({children}:{children:ReactNode}){
 const [entries,setEntries]=useState<Entry[]>([]);
 const show=useCallback((entry:Entry)=>setEntries(previous=>{const index=previous.findIndex(row=>row.id===entry.id);return index<0?[...previous,entry]:previous.map(row=>row.id===entry.id?entry:row);}),[]);
 const hide=useCallback((id:string)=>setEntries(previous=>previous.some(row=>row.id===id)?previous.filter(row=>row.id!==id):previous),[]);
 const context=useMemo(()=>({show,hide}),[show,hide]);
 const active=entries.at(-1);
 useEffect(()=>{if(!active)return;const listener=BackHandler.addEventListener("hardwareBackPress",()=>{active.onRequestClose();return true;});return()=>listener.remove();},[active]);
 return <OverlayContext.Provider value={context}><View style={{flex:1}}>
   <View style={{flex:1}} pointerEvents={active?"none":"auto"} accessibilityElementsHidden={!!active} importantForAccessibility={active?"no-hide-descendants":"auto"}>{children}</View>
   {active?<View accessibilityViewIsModal style={[StyleSheet.absoluteFill,{backgroundColor:tindioTheme.color.surface.app}]}>{active.children}</View>:null}
 </View></OverlayContext.Provider>;
}

export function StationOverlay({visible,children,onRequestClose}:{visible:boolean;children:ReactNode;onRequestClose:()=>void}){
 const context=useContext(OverlayContext),id=useId();
 if(!context)throw new Error("Station overlays require the station screen host.");
 useLayoutEffect(()=>{if(visible)context.show({id,children,onRequestClose});else context.hide(id);},[context,id,visible,children,onRequestClose]);
 useEffect(()=>()=>context.hide(id),[context,id]);
 return null;
}
