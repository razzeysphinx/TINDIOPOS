import { StyleSheet, Text, View } from "react-native";

import { TindioButton } from "../../ui/tindio-button";
import { TindioFeedback } from "../../ui/tindio-feedback";
import { TindioInput } from "../../ui/tindio-input";
import { tindioTheme } from "../../ui/theme";
import { useTindioResponsiveLayout } from "../../ui/tindio-responsive";
import { formatMoney } from "./cashier-format";

export type CashierSaleResult = {
  kind: "official" | "saved";
  reference: string;
  totalMinor: number;
  changeMinor: number;
  replayed?: boolean;
};

type CashierTenderPanelProps = {
  loyalty?:{input:string;maximumPoints:number;redemptionMinor:number;valid:boolean;onChange:(value:string)=>void};
  onReceipts?:()=>void;
  offlineControlsEnabled?:boolean;
  currencyCode: string;
  totalMinor: number;
  cashTender: string;
  tenderedMinor: number | null;
  changeMinor: number | null;
  cashMethodAvailable: boolean;
  online: boolean;
  offlineReadinessLabel: string;
  offlineSaleReady: boolean;
  hasCart: boolean;
  onlineIntent: boolean;
  onlineIntentMatchesCurrentContext: boolean;
  savingOffline: boolean;
  onlineCheckoutPending: boolean;
  offlineDisabled: boolean;
  onlineDisabled: boolean;
  saleMessage: string | null;
  saleResult: CashierSaleResult | null;
  onCashTender(value: string): void;
  onSaveOffline(): void;
  onCompleteOnline(): void;
  onDismissResult(): void;
};

export function CashierTenderPanel({
  loyalty,
  offlineControlsEnabled=true,
  currencyCode,
  totalMinor,
  cashTender,
  tenderedMinor,
  changeMinor,
  cashMethodAvailable,
  online,
  offlineReadinessLabel,
  offlineSaleReady,
  hasCart,
  onlineIntent,
  onlineIntentMatchesCurrentContext,
  savingOffline,
  onlineCheckoutPending,
  offlineDisabled,
  onlineDisabled,
  saleMessage,
  saleResult,
  onCashTender,
  onSaveOffline,
  onCompleteOnline,
  onDismissResult,onReceipts,
}: CashierTenderPanelProps) {
  const { isLargeText, viewportClass } = useTindioResponsiveLayout();
  const stacked = isLargeText || viewportClass === "compact-phone";

  if (saleResult) {
    return (
      <SaleResult
        currencyCode={currencyCode}
        onReceipts={onReceipts}
        onDismiss={onDismissResult}
        result={saleResult}
      />
    );
  }

  const tenderShort = tenderedMinor !== null && tenderedMinor < totalMinor;

  return (
    <View style={styles.panel} testID="checkout-panel">
      <View style={[styles.heading, stacked ? styles.stacked : null]}>
        <View style={styles.headingCopy}>
          <Text style={styles.eyebrow}>PAYMENT</Text>
          <Text accessibilityRole="header" style={styles.title}>{totalMinor===0?'Confirm payment':'Cash tender'}</Text>
          <Text style={styles.description}>{totalMinor===0?'Loyalty points cover this sale.':'Confirm the amount received before accepting this sale.'}</Text>
        </View>
        <View style={[styles.amountDue, stacked ? styles.alignStart : null]}>
          <Text style={styles.amountLabel}>Amount due</Text>
          <Text accessibilityLabel={`Amount due ${formatMoney(totalMinor, currencyCode)}`} style={styles.amountValue}>
            {formatMoney(totalMinor, currencyCode)}
          </Text>
        </View>
      </View>

      {loyalty?<View style={{gap:8}}><TindioInput label="Loyalty points to redeem" keyboardType="number-pad" value={loyalty.input} onChangeText={loyalty.onChange} editable={online&&!onlineIntent&&!onlineCheckoutPending&&!savingOffline} error={!loyalty.valid?'Check the minimum, available points and sale total.':undefined}/><Text>Available for this sale: {loyalty.maximumPoints} points · {formatMoney(loyalty.redemptionMinor,currencyCode)} applied</Text>{!online?<Text>Loyalty redemption requires a connection.</Text>:null}</View>:null}
      {totalMinor>0?<TindioInput
        accessibilityLabel="Cash tendered"
        editable={!onlineCheckoutPending && !savingOffline && !onlineIntent}
        error={tenderShort ? `Enter at least ${formatMoney(totalMinor, currencyCode)}.` : undefined}
        keyboardType="decimal-pad"
        label="Cash received"
        onChangeText={onCashTender}
        placeholder="0.00"
        returnKeyType="done"
        testID="cash-tender-input"
        value={cashTender}
      />:null}

      <View accessibilityLiveRegion="polite" style={[styles.changeCard, stacked ? styles.stacked : null]}>
        <Text style={styles.changeLabel}>Change due</Text>
        <Text style={styles.changeValue}>
          {changeMinor === null ? "Enter cash received" : formatMoney(changeMinor, currencyCode)}
        </Text>
      </View>

      {!cashMethodAvailable ? (
        <TindioFeedback
          description="Reconnect and prepare this register before accepting payment."
          kind="restriction"
          title="Cash payment method unavailable"
        />
      ) : null}

      {offlineControlsEnabled?<View style={styles.readiness} testID="offline-readiness">
        <Text style={styles.readinessLabel}>Offline readiness</Text>
        <Text style={offlineSaleReady ? styles.ready : styles.notReady}>{offlineReadinessLabel}</Text>
      </View>:null}

      {offlineControlsEnabled&&!offlineSaleReady && hasCart ? (
        <TindioFeedback
          description="This cart remains available while you reconnect or finish terminal preparation."
          kind="restriction"
          title="Offline payment is paused"
        />
      ) : null}

      {onlineIntent ? (
        <TindioFeedback
          description={onlineIntentMatchesCurrentContext
            ? "Retry only this original checkout. Offline fallback stays blocked until its result is resolved."
            : "Restore the original employee, shift, store, and register context or use supervised recovery."}
          kind="review"
          title="Checkout result needs confirmation"
        />
      ) : null}

      <View style={styles.actions}>
        {online ? (
          <>
            <TindioButton
              accessibilityLabel={onlineIntent ? "Retry original online checkout" : "Complete online cash checkout"}
              busy={onlineCheckoutPending}
              disabled={onlineDisabled}
              onPress={onCompleteOnline}
              testID="complete-online-cash-checkout"
            >
              {onlineCheckoutPending
                ? "Confirming sale"
                : onlineIntent
                  ? "Retry original checkout"
                  : totalMinor===0?"Complete loyalty payment":"Accept cash payment"}
            </TindioButton>
            {offlineControlsEnabled?<TindioButton
              accessibilityLabel="Save offline cash sale"
              busy={savingOffline}
              disabled={offlineDisabled}
              onPress={onSaveOffline}
              testID="save-offline-cash-sale"
              variant="secondary"
            >
              {savingOffline ? "Saving on this device" : "Save as offline sale"}
            </TindioButton>:null}
          </>
        ) : (
          <TindioButton
            accessibilityLabel="Save offline cash sale"
            busy={savingOffline}
            disabled={offlineDisabled}
            onPress={onSaveOffline}
            testID="save-offline-cash-sale"
          >
            {savingOffline ? "Saving on this device" : "Accept cash and save on device"}
          </TindioButton>
        )}
      </View>

      {saleMessage ? (
        <TindioFeedback description={saleMessage} kind="review" title="Sale update" />
      ) : null}
    </View>
  );
}

function SaleResult({
  currencyCode,
  onDismiss,onReceipts,
  result,
}: {
  currencyCode: string;
  onDismiss(): void;
  onReceipts?:()=>void;
  result: CashierSaleResult;
}) {
  const official = result.kind === "official";

  return (
    <View accessibilityLiveRegion="polite" style={styles.result} testID="checkout-result">
      <Text style={styles.resultMark}>✓</Text>
      <Text accessibilityRole="header" style={styles.resultTitle}>
        {official ? "Sale complete" : "Sale saved on this device"}
      </Text>
      <Text style={styles.resultReference}>
        {official ? `Official receipt #${result.reference}` : `Provisional record ${result.reference}`}
      </Text>
      <Text style={styles.resultDescription}>
        {official
          ? result.replayed
            ? "TINDIO confirmed the original checkout without creating a duplicate sale."
            : "TINDIO confirmed the sale and issued an official receipt."
          : "The sale was durably accepted on this register. It will receive an official receipt after synchronization."}
      </Text>
      <View style={styles.resultAmounts}>
        <View>
          <Text style={styles.amountLabel}>Total</Text>
          <Text style={styles.amountValue}>{formatMoney(result.totalMinor, currencyCode)}</Text>
        </View>
        <View>
          <Text style={styles.amountLabel}>Change</Text>
          <Text style={styles.amountValue}>{formatMoney(result.changeMinor, currencyCode)}</Text>
        </View>
      </View>
      {onReceipts?<TindioButton variant="secondary" onPress={onReceipts}>View receipts</TindioButton>:null}
      <TindioButton onPress={onDismiss}>Start next sale</TindioButton>
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { backgroundColor: tindioTheme.color.surface.elevated, borderColor: tindioTheme.color.border.default, borderRadius: tindioTheme.radius.md, borderWidth: 1, gap: tindioTheme.space.md, padding: tindioTheme.space.md },
  heading: { alignItems: "flex-start", flexDirection: "row", flexWrap: "wrap", gap: tindioTheme.space.md, justifyContent: "space-between" },
  headingCopy: { flex: 1, minWidth: 210 },
  eyebrow: { ...tindioTheme.typography.role.caption, color: tindioTheme.color.brand.primary, letterSpacing: 1.2 },
  title: { ...tindioTheme.typography.role.title, color: tindioTheme.color.content.primary },
  description: { ...tindioTheme.typography.role.body, color: tindioTheme.color.content.secondary },
  amountDue: { alignItems: "flex-end" },
  amountLabel: { ...tindioTheme.typography.role.caption, color: tindioTheme.color.content.secondary },
  amountValue: { ...tindioTheme.typography.role.numeric, color: tindioTheme.color.brand.ink },
  changeCard: { alignItems: "center", backgroundColor: tindioTheme.color.brand.cream, borderRadius: tindioTheme.radius.md, flexDirection: "row", justifyContent: "space-between", padding: tindioTheme.space.md },
  changeLabel: { ...tindioTheme.typography.role.label, color: tindioTheme.color.content.primary },
  changeValue: { ...tindioTheme.typography.role.numeric, color: tindioTheme.color.brand.primary },
  readiness: { alignItems: "center", flexDirection: "row", flexWrap: "wrap", gap: tindioTheme.space.xs, justifyContent: "space-between" },
  readinessLabel: { ...tindioTheme.typography.role.label, color: tindioTheme.color.content.secondary },
  ready: { ...tindioTheme.typography.role.label, color: tindioTheme.color.status.success.content },
  notReady: { ...tindioTheme.typography.role.label, color: tindioTheme.color.status.warning.content },
  actions: { gap: tindioTheme.space.sm },
  stacked: { alignItems: "stretch", flexDirection: "column" },
  alignStart: { alignItems: "flex-start" },
  result: { ...tindioTheme.shadow.overlay, alignItems: "center", backgroundColor: tindioTheme.color.status.success.surface, borderColor: tindioTheme.color.status.success.border, borderRadius: tindioTheme.radius.lg, borderWidth: 1, gap: tindioTheme.space.md, padding: tindioTheme.space.lg },
  resultMark: { ...tindioTheme.typography.role.display, color: tindioTheme.color.status.success.content },
  resultTitle: { ...tindioTheme.typography.role.title, color: tindioTheme.color.status.success.content, textAlign: "center" },
  resultReference: { ...tindioTheme.typography.role.section, color: tindioTheme.color.brand.ink, textAlign: "center" },
  resultDescription: { ...tindioTheme.typography.role.body, color: tindioTheme.color.content.primary, textAlign: "center" },
  resultAmounts: { flexDirection: "row", gap: tindioTheme.space.xl, justifyContent: "center" },
});
