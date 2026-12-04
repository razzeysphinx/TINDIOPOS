import {useState,type ReactNode} from "react";
import { Pressable, StyleSheet, Text, TextInput, View, type StyleProp, type ViewStyle } from "react-native";
import {StationOverlay} from '../station/station-overlay';
import type { PosCatalogItem, PosCategory } from "@tindio/contracts";

import { TindioButton } from "../../ui/tindio-button";
import { TindioFeedback } from "../../ui/tindio-feedback";
import { TindioInput } from "../../ui/tindio-input";
import { tindioTheme } from "../../ui/theme";
import { useTindioResponsiveLayout } from "../../ui/tindio-responsive";
import { formatMoney } from "./cashier-format";

type CashierCatalogueProps = {
  controls?:ReactNode; footer?:ReactNode; disabled?:boolean; offlineReady?:boolean;
  categories: PosCategory[]; categoryId: string | null; currencyCode: string; error: string | null;
  items: PosCatalogItem[]; loading: boolean; lookup: string; query: string; storeName: string;
  onCategory: (categoryId: string | null) => void; onFindBarcode: () => void; onLookupChange: (value: string) => void;
  onOpenCamera: () => void; onProduct: (item: PosCatalogItem) => void; onQueryChange: (value: string) => void;
};

export function CashierCatalogue({ controls,footer,disabled=false,offlineReady=false,categories, categoryId, currencyCode, error, items, loading, lookup, onCategory, onFindBarcode, onLookupChange, onOpenCamera, onProduct, onQueryChange, query, storeName }: CashierCatalogueProps) {
  const { allowsDenseGrid, isLargeText, viewportClass } = useTindioResponsiveLayout();
  const stationPhoneGrid = viewportClass === "standard-phone" && !isLargeText;
  const [scanTools,setScanTools]=useState(false);
  return (
    <View style={styles.catalogue} testID="cashier-catalogue">
      <View style={styles.heading}><View style={styles.headingCopy}><Text accessibilityRole="header" style={styles.title}>{storeName}</Text><Text style={styles.subtitle}>Select an item or scan a barcode to add it to this sale.</Text></View>{offlineReady?<View style={styles.offlinePill}><View style={styles.offlineDot} /><Text style={styles.offlineLabel}>Products available offline</Text></View>:null}</View>
      {controls??<>
      <View style={styles.searchRow}><TextInput accessibilityLabel="Search products" style={styles.searchField} onChangeText={onQueryChange} placeholder="Search products, SKU, or barcode" placeholderTextColor={tindioTheme.color.content.secondary} returnKeyType="search" value={query}/><TindioButton accessibilityLabel="Scan or enter barcode" disabled={disabled} variant="secondary" onPress={()=>setScanTools(true)}>Scan</TindioButton></View>
      <StationOverlay visible={scanTools} onRequestClose={()=>setScanTools(false)}><View style={{padding:24,gap:16}}>
        <Text accessibilityRole="header" style={styles.title}>Scan or enter barcode</Text>
        <TindioInput accessibilityLabel="Barcode or SKU" autoCapitalize="none" autoCorrect={false} label="Quick barcode entry" onChangeText={onLookupChange} onSubmitEditing={onFindBarcode} placeholder="Barcode or SKU" returnKeyType="search" value={lookup}/>
        <TindioButton onPress={()=>{onFindBarcode();setScanTools(false);}} variant="secondary">Find item</TindioButton>
        <TindioButton onPress={()=>{setScanTools(false);onOpenCamera();}} variant="ghost">Scan camera</TindioButton>
        <Text style={styles.hardwareScope}>Manual entry and the built-in camera are supported. External scanners are not yet certified.</Text>
        <TindioButton variant="ghost" onPress={()=>setScanTools(false)}>Back to products</TindioButton>
      </View></StationOverlay>
      <View accessibilityRole="tablist" style={styles.categories}><CategoryChip active={categoryId === null} label="All items" onPress={() => onCategory(null)} />{categories.map((category) => <CategoryChip active={categoryId === category.id} key={category.id} label={category.name} onPress={() => onCategory(category.id)} />)}</View>
      </>}
      {error ? <TindioFeedback description={error} kind="error" title="Products unavailable" /> : null}
      {loading && items.length === 0 ? <TindioFeedback description="Loading products saved on this device." kind="loading" title="Opening catalogue" /> : null}
      {!loading && !error && items.length === 0 ? <EmptyCatalogue filtered={Boolean(query || categoryId)} /> : null}
      {items.length > 0 ? <View accessibilityLabel={`${items.length} products`} style={styles.productGrid}>{items.map((item) => <ProductCard currencyCode={currencyCode} item={item} key={`${item.productId}:${item.variantId ?? "simple"}`} largeText={isLargeText} stationPhoneGrid={stationPhoneGrid} onPress={() => onProduct(item)} disabled={disabled} style={allowsDenseGrid || stationPhoneGrid ? styles.productCardGrid : undefined} />)}</View> : null}
      {footer}
    </View>
  );
}

function EmptyCatalogue({ filtered }: { filtered: boolean }) {
  return (
    <View style={styles.empty}>
      <View accessibilityElementsHidden style={styles.emptyMark}><Text style={styles.emptyMarkLabel}>□</Text></View>
      <Text style={styles.emptyTitle}>{filtered ? "No products found" : "No saleable products yet"}</Text>
      <Text style={styles.emptyDescription}>
        {filtered ? "Try a different product name, SKU, barcode, or category." : "Create and enable products for this store in the Back Office catalogue."}
      </Text>
    </View>
  );
}

function CategoryChip({ active, label, onPress }: { active: boolean; label: string; onPress: () => void }) {
  return <Pressable accessibilityRole="tab" accessibilityState={{ selected: active }} onPress={onPress} style={({ pressed }) => [styles.categoryChip, active ? styles.categoryChipActive : null, pressed ? styles.pressed : null]}><Text style={[styles.categoryLabel, active ? styles.categoryLabelActive : null]}>{label}</Text></Pressable>;
}

function ProductCard({ currencyCode, item, largeText, stationPhoneGrid, onPress, style,disabled=false }: { currencyCode: string; item: PosCatalogItem; largeText: boolean; stationPhoneGrid:boolean; onPress: () => void; style?: StyleProp<ViewStyle>;disabled?:boolean }) {
  const priceLabel=item.isVariablePrice?'Manual price':formatMoney(item.priceMinor,currencyCode);
  const detail = [item.variantName, item.unit, item.sku ? `SKU ${item.sku}` : null].filter(Boolean).join(" · ");
  return <Pressable accessibilityHint="Adds this product to the sale" accessibilityLabel={`${item.productName}, ${priceLabel}`} accessibilityRole="button" disabled={disabled} accessibilityState={{disabled}} onPress={onPress} style={({ pressed }) => [styles.productCard, largeText ? styles.productCardLargeText : null, stationPhoneGrid ? styles.productCardStationPhone : null, pressed ? styles.pressed : null, style]}>{stationPhoneGrid ? null : <View accessibilityElementsHidden style={styles.productMark}><Text style={styles.productMarkLabel}>{item.productName.slice(0, 1).toUpperCase()}</Text></View>}<View style={styles.productCopy}><Text numberOfLines={largeText ? undefined : 2} style={styles.productName}>{item.productName}</Text>{stationPhoneGrid ? <Text style={styles.price}>{priceLabel}</Text> : null}{detail ? <Text numberOfLines={largeText ? undefined : 2} style={styles.productDetail}>{detail}</Text> : null}<View style={styles.signals}>{item.isVariablePrice ? <Text style={styles.signal}>Enter price</Text> : null}{item.hasModifiers ? <Text style={styles.signal}>Options</Text> : null}{item.allowFractionalQuantity ? <Text style={styles.signal}>Fractional</Text> : null}</View></View>{stationPhoneGrid ? null : <Text style={styles.price}>{priceLabel}</Text>}</Pressable>;
}

const styles = StyleSheet.create({
  searchRow:{flexDirection:'row',gap:8,alignItems:'center'},
  searchField:{...tindioTheme.typography.role.body,flex:1,minWidth:0,minHeight:tindioTheme.target.minimum,borderWidth:1,borderColor:tindioTheme.color.border.default,borderRadius:tindioTheme.radius.md,padding:12,color:tindioTheme.color.content.primary,backgroundColor:tindioTheme.color.surface.input},
  catalogue: { gap: tindioTheme.space.md }, heading: { alignItems: "flex-start", flexDirection: "row", flexWrap: "wrap", gap: tindioTheme.space.sm, justifyContent: "space-between" }, headingCopy: { flex: 1, minWidth: 220 },
  title: { ...tindioTheme.typography.role.section, color: tindioTheme.color.content.primary }, subtitle: { ...tindioTheme.typography.role.caption, color: tindioTheme.color.content.secondary, marginTop: tindioTheme.space.xxs }, offlinePill: { alignItems: "center", backgroundColor: tindioTheme.color.status.success.surface, borderRadius: tindioTheme.radius.pill, flexDirection: "row", gap: tindioTheme.space.xxs, paddingHorizontal: tindioTheme.space.sm, paddingVertical: tindioTheme.space.xxs }, offlineDot: { backgroundColor: tindioTheme.color.status.success.content, borderRadius: 4, height: 7, width: 7 }, offlineLabel: { ...tindioTheme.typography.role.caption, color: tindioTheme.color.status.success.content },
  scanRow: { alignItems: "flex-end", flexDirection: "row", flexWrap: "wrap", gap: tindioTheme.space.sm }, scanInput: { flex: 2, minWidth: 220 }, scanActions: { flex: 1, gap: tindioTheme.space.xs, minWidth: 160 }, hardwareScope: { ...tindioTheme.typography.role.caption, color: tindioTheme.color.content.secondary },
  categories: { borderBottomColor: tindioTheme.color.border.default, borderBottomWidth: 1, flexDirection: "row", flexWrap: "wrap", gap: tindioTheme.space.xs, paddingBottom: tindioTheme.space.sm }, categoryChip: { borderColor: tindioTheme.color.border.default, borderRadius: tindioTheme.radius.pill, borderWidth: 1, justifyContent: "center", minHeight: tindioTheme.target.minimum, paddingHorizontal: tindioTheme.space.md }, categoryChipActive: { backgroundColor: tindioTheme.color.status.success.surface, borderColor: tindioTheme.color.status.success.border }, categoryLabel: { ...tindioTheme.typography.role.label, color: tindioTheme.color.content.primary }, categoryLabelActive: { color: tindioTheme.color.status.success.content },
  empty: { alignItems: "center", justifyContent: "center", minHeight: 280, padding: tindioTheme.space.xl }, emptyMark: { alignItems: "center", backgroundColor: tindioTheme.color.surface.card, borderRadius: tindioTheme.radius.pill, height: 52, justifyContent: "center", width: 52 }, emptyMarkLabel: { color: tindioTheme.color.content.secondary, fontSize: 30, lineHeight: 32 }, emptyTitle: { ...tindioTheme.typography.role.label, color: tindioTheme.color.content.primary, marginTop: tindioTheme.space.md, textAlign: "center" }, emptyDescription: { ...tindioTheme.typography.role.caption, color: tindioTheme.color.content.secondary, marginTop: tindioTheme.space.xs, maxWidth: 340, textAlign: "center" },
  productGrid: { flexDirection: "row", flexWrap: "wrap", gap: tindioTheme.space.sm }, productCard: { alignItems: "center", backgroundColor: tindioTheme.color.surface.card, borderColor: tindioTheme.color.border.default, borderRadius: tindioTheme.radius.md, borderWidth: 1, flexDirection: "row", gap: tindioTheme.space.sm, minHeight: 96, padding: tindioTheme.space.sm, width: "100%" }, productCardGrid: { flexBasis: "47%", flexGrow: 1 }, productCardLargeText: { alignItems: "flex-start", flexDirection: "column" },
  productCardStationPhone: { alignItems: "flex-start", justifyContent: "flex-start", minHeight: 112 },
  productMark: { alignItems: "center", backgroundColor: tindioTheme.color.brand.cream, borderRadius: tindioTheme.radius.md, height: 52, justifyContent: "center", width: 52 }, productMarkLabel: { ...tindioTheme.typography.role.title, color: tindioTheme.color.brand.primary }, productCopy: { flex: 1, gap: tindioTheme.space.xxs, minWidth: 0 }, productName: { ...tindioTheme.typography.role.label, color: tindioTheme.color.content.primary }, productDetail: { ...tindioTheme.typography.role.caption, color: tindioTheme.color.content.secondary }, signals: { flexDirection: "row", flexWrap: "wrap", gap: tindioTheme.space.xxs }, signal: { ...tindioTheme.typography.role.caption, backgroundColor: tindioTheme.color.status.information.surface, borderRadius: tindioTheme.radius.pill, color: tindioTheme.color.status.information.content, overflow: "hidden", paddingHorizontal: tindioTheme.space.xs, paddingVertical: 2 }, price: { ...tindioTheme.typography.role.numeric, color: tindioTheme.color.brand.ink }, pressed: { opacity: 0.8 },
});
