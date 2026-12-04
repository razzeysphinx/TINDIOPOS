import {stationCartItemToPosItem} from "@tindio/contracts/station-cash-catalog";
import {StationOverlay} from "./station-overlay";
import {CashierCatalogue} from "../cashier/cashier-catalogue";
import type {PosCatalogItem} from "@tindio/contracts";
import type {ReactNode} from 'react';
import { useEffect, useRef, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { initialStationCatalogBrowse, stationCatalogQuery, type PosStationCashCatalog,
  type StationCatalogBrowse } from "@tindio/contracts/station-cash-catalog";
import type { MobileDeviceIdentity } from "../device/device-store";
import { CameraBarcodeScanner } from "../hardware/camera-barcode-scanner";
import { tindioTheme } from "../../ui/theme";
import { stationCashCatalog, type StationGrant } from "./station-api";

export function StationProductBrowser({ identity, grant, initialCatalog, disabled, onAdd, onActivity, fetchPage,extraFilters }: {
  identity?: MobileDeviceIdentity; grant?: StationGrant; initialCatalog: PosStationCashCatalog;
  disabled: boolean; onAdd: (item: PosStationCashCatalog["items"][number]) => void;
  onActivity: () => void;
  fetchPage?:(query:StationCatalogBrowse,text:string)=>Promise<PosStationCashCatalog>;
  extraFilters?:ReactNode;
}) {
  const insets = useSafeAreaInsets();
  const [catalog, setCatalog] = useState(initialCatalog);
  const [search, setSearch] = useState("");
  const [barcodeMode, setBarcodeMode] = useState(false);
  const [scanner, setScanner] = useState(false);
  const [scanTools,setScanTools]=useState(false);
  const scannerOpen = useRef(false);
  const [categoriesOpen, setCategoriesOpen] = useState(false);
  const [categorySearch, setCategorySearch] = useState("");
  const [categoryOffset, setCategoryOffset] = useState(0);
  const [loading, setLoading] = useState(false);
  const [pageReady, setPageReady] = useState(true);
  const [attempt, setAttempt] = useState({ query: stationCatalogQuery(initialCatalog.browse), text: initialCatalog.browse?.search ?? "" });
  const [status, setStatus] = useState("Tap an item to add it. Variants are named on their tiles.");
  const generation = useRef(0);
  useEffect(() => () => { generation.current++; scannerOpen.current = false; }, []);
  const page = catalog.browse;
  const current = stationCatalogQuery(page);
  const load = async (query: StationCatalogBrowse, text: string) => {
    const request = ++generation.current;
    setAttempt({ query, text });
    setLoading(true); setPageReady(false); onActivity();
    try {
      const result = fetchPage?await fetchPage(query,text):identity&&grant?await stationCashCatalog(identity, grant, text, query):null;
      if(!result)throw Error("Product access is unavailable.");
      if (request !== generation.current) return;
      if (result.storeId !== initialCatalog.storeId || result.registerId !== initialCatalog.registerId
        || result.currencyCode !== initialCatalog.currencyCode) throw new Error("Station scope changed. Lock POS and verify access.");
      setCatalog(result); setPageReady(true);
      setStatus(query.barcode ? "Exact barcode matches. Choose the item to add."
        : result.items.length ? "Tap an item to add it. Variants are named on their tiles."
          : "No matching items. Try All items or clear the filters.");
    } catch (cause) {
      if (request === generation.current) setStatus(cause instanceof Error ? cause.message : "Could not load products. Retry.");
    } finally { if (request === generation.current) setLoading(false); }
  };
  const browse = (patch: Partial<StationCatalogBrowse>) => void load({ ...current, ...patch }, page?.search ?? "");
  const closeScanner = () => { scannerOpen.current = false; setScanner(false); onActivity(); };
  const submit = () => {
    if (barcodeMode && !search.trim()) { setStatus("Enter a barcode to look up."); return; }
    void load(barcodeMode ? { ...initialStationCatalogBrowse(), barcode: search.trim() }
      : { ...current, barcode: null, offset: 0 }, barcodeMode ? "" : search.trim());
  };
  const categoryMatches = (page?.categories ?? []).filter(category => category.name.toLocaleLowerCase().includes(categorySearch.trim().toLocaleLowerCase()));
  const selectedCategory = page?.categories.find(category => category.id === current.categoryId)?.name;
  const items:PosCatalogItem[]=catalog.items.map(stationCartItemToPosItem);
  return <View style={styles.panel}>
    <CashierCatalogue categories={[]} categoryId={current.categoryId} currencyCode={catalog.currencyCode}
      error={null} items={items} loading={loading} lookup={search} query={search} storeName="Products"
      disabled={disabled||loading||!pageReady} onCategory={categoryId=>browse({categoryId,offset:0})}
      onFindBarcode={submit} onLookupChange={setSearch} onQueryChange={setSearch}
      onOpenCamera={()=>{scannerOpen.current=true;setScanner(true);onActivity();}}
      onProduct={product=>{const item=catalog.items.find(row=>row.productId===product.productId&&row.variantId===product.variantId);if(item)onAdd(item);}}
      controls={<View style={{gap:8}}>    <View style={styles.row}>
      <TextInput accessibilityLabel={barcodeMode ? "Barcode" : "Search products"} value={search} maxLength={80}
        autoCapitalize="none" autoCorrect={false} returnKeyType="search" onSubmitEditing={submit}
        placeholder={barcodeMode ? "Exact barcode" : "Name, SKU or barcode"}
        placeholderTextColor={tindioTheme.color.content.secondary}
        onChangeText={value => { setSearch(value); onActivity(); }} style={[styles.input, { flex: 1, minWidth: 0 }]} />
      <Pressable accessibilityRole="button" accessibilityLabel="Scan or enter barcode" disabled={loading || disabled} onPress={()=>{setScanTools(true);onActivity();}} style={styles.control}><Text>Scan</Text></Pressable>
    </View>
    <View style={styles.row}>
      <Pressable accessibilityRole="button" accessibilityLabel="Choose category" disabled={loading || disabled} onPress={() => { setCategoriesOpen(true); onActivity(); }} style={styles.control}><Text>{selectedCategory ?? 'All items'} ▾</Text></Pressable>
      <Pressable accessibilityRole="button" accessibilityState={{ selected: current.favoritesOnly }} disabled={loading || disabled} onPress={() => browse({ favoritesOnly: !current.favoritesOnly, offset: 0 })} style={[styles.control, current.favoritesOnly && styles.selected]}><Text>Favorites</Text></Pressable>
      {extraFilters}
      {current.categoryId||current.favoritesOnly||current.barcode||page?.search||search||barcodeMode?<Pressable accessibilityRole="button" disabled={loading || disabled} onPress={() => { setSearch(""); setBarcodeMode(false); void load(initialStationCatalogBrowse(), ""); }} style={styles.control}><Text>Clear filters</Text></Pressable>:null}
    </View>
    {loading||!pageReady||!catalog.items.length||current.barcode||status!=="Tap an item to add it. Variants are named on their tiles."?<Text accessibilityLiveRegion="polite">{loading ? "Loading products…" : status}</Text>:null}
    {!loading && !pageReady ? <Pressable accessibilityRole="button" disabled={disabled} onPress={() => void load(attempt.query, attempt.text)} style={styles.control}><Text>Retry products</Text></Pressable> : null}
</View>}
      footer={page&&(page.offset>0||page.nextOffset!==null) ? <View style={styles.row}>
        <Pressable accessibilityRole="button" accessibilityLabel="Previous products" disabled={loading || disabled || page.offset === 0} onPress={() => browse({ offset: Math.max(0, page.offset - page.pageSize) })} style={styles.control}><Text>Previous</Text></Pressable>
        <Text style={{ flex: 1 }}>{catalog.items.length ? page.offset + 1 : 0}–{catalog.items.length ? Math.min(page.offset + page.pageSize, page.total) : 0} of {page.total} items</Text>
        <Pressable accessibilityRole="button" accessibilityLabel="Next products" disabled={loading || disabled || page.nextOffset === null} onPress={() => browse({ offset: page.nextOffset ?? 0 })} style={styles.control}><Text>Next</Text></Pressable>
      </View> : null} />
    {page?.favoritesOnly ? <Text>Store favorites use the existing 24-tile configuration. Product managers configure them in Back Office.</Text> : null}
    {page?.unsupportedCount ? <Text>{page.unsupportedCount} items are unavailable in this selling mode.</Text> : null}
    <StationOverlay visible={scanTools} onRequestClose={()=>setScanTools(false)}><View style={{padding:16,paddingTop:insets.top+16,gap:12}}>
      <Text accessibilityRole="header" style={styles.heading}>Scan or enter barcode</Text>
      <TextInput accessibilityLabel="Exact barcode" value={search} maxLength={80} autoCapitalize="none" autoCorrect={false} onChangeText={value=>{setSearch(value);onActivity();}} style={styles.input} placeholder="Barcode"/>
      <Pressable accessibilityRole="button" disabled={loading||disabled||!search.trim()} style={styles.control} onPress={()=>{setBarcodeMode(true);setScanTools(false);void load({...initialStationCatalogBrowse(),barcode:search.trim()},'');}}><Text>Find barcode</Text></Pressable>
      <Pressable accessibilityRole="button" disabled={loading||disabled} style={styles.control} onPress={()=>{setScanTools(false);scannerOpen.current=true;setScanner(true);onActivity();}}><Text>Scan camera</Text></Pressable>
      <Pressable accessibilityRole="button" style={styles.control} onPress={()=>setScanTools(false)}><Text>Back to products</Text></Pressable>
    </View></StationOverlay>
    <StationOverlay visible={scanner} onRequestClose={closeScanner}>
      <View style={{ flex: 1, paddingTop: insets.top, paddingBottom: insets.bottom }}>
        {scanner ? <CameraBarcodeScanner onClose={closeScanner} onScanned={value => {
          if (!scannerOpen.current) return;
          closeScanner();
          if (value.length > 80) { setStatus("Barcode is too long. Enter a product code manually."); return; }
          setSearch(value); setBarcodeMode(true);
          return load({ ...initialStationCatalogBrowse(), barcode: value }, "");
        }} /> : null}
      </View>
    </StationOverlay>
    <StationOverlay visible={categoriesOpen} onRequestClose={() => setCategoriesOpen(false)}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, paddingTop: insets.top + 16, paddingBottom: insets.bottom + 16, gap: 8 }}>
        <Text accessibilityRole="header" style={styles.heading}>Choose category</Text>
        <TextInput accessibilityLabel="Find category" value={categorySearch} maxLength={80} placeholder="Find category" style={styles.input}
          onChangeText={value => { setCategorySearch(value); setCategoryOffset(0); onActivity(); }} />
        <Pressable accessibilityRole="button" onPress={() => { setCategoriesOpen(false); browse({ categoryId: null, offset: 0 }); }} style={styles.control}><Text>All categories</Text></Pressable>
        {categoryMatches.slice(categoryOffset, categoryOffset + 20).map(category => <Pressable key={category.id} accessibilityRole="button"
          onPress={() => { setCategoriesOpen(false); browse({ categoryId: category.id, offset: 0 }); }} style={styles.control}><Text>{category.name}</Text></Pressable>)}
        {!categoryMatches.length ? <Text>No matching categories.</Text> : null}
        {categoryMatches.length>20?<View style={styles.row}>
          <Pressable accessibilityRole="button" disabled={categoryOffset === 0} onPress={() => { setCategoryOffset(Math.max(0, categoryOffset - 20)); onActivity(); }} style={styles.control}><Text>Previous categories</Text></Pressable>
          <Pressable accessibilityRole="button" disabled={categoryOffset + 20 >= categoryMatches.length} onPress={() => { setCategoryOffset(categoryOffset + 20); onActivity(); }} style={styles.control}><Text>Next categories</Text></Pressable>
        </View>:null}
        <Pressable accessibilityRole="button" onPress={() => { setCategoriesOpen(false); onActivity(); }} style={styles.control}><Text>Back to products</Text></Pressable>
      </ScrollView>
    </StationOverlay>
  </View>;
}
const styles = StyleSheet.create({
  panel: { gap: 10 }, heading: { fontSize: 18, fontWeight: "700", color: tindioTheme.color.content.primary },
  row: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 },
  control: { minHeight: 48, minWidth: 48, maxWidth: "100%", padding: 10, borderWidth: 1, borderRadius: 8, borderColor: tindioTheme.color.border.default, justifyContent: "center" },
  selected: { backgroundColor: tindioTheme.color.status.success.surface },
  input: { minHeight: 48, borderRadius: 8, borderWidth: 1, borderColor: tindioTheme.color.border.strong, padding: 12, color: tindioTheme.color.content.primary, backgroundColor: tindioTheme.color.surface.input },
  tiles: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  tile: { flexBasis: "47%", flexGrow: 1, maxWidth: "50%", minHeight: 112, padding: 10, gap: 6, justifyContent: "space-between", borderWidth: 1, borderRadius: 10, borderColor: tindioTheme.color.border.default },
  itemName: { fontSize: 16, fontWeight: "600", color: tindioTheme.color.content.primary },
});
