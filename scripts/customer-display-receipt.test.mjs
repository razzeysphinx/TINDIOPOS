import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import test from "node:test";
import ts from "typescript";

const pageUrl = new URL("../src/app/customer-display/[token]/receipt/[saleId]/page.tsx", import.meta.url).href;
const menuUrl = new URL("../src/app/menu/[menuId]/page.tsx", import.meta.url).href;
const loyaltyUrl = new URL("../src/app/loyalty/verify/[cardId]/page.tsx", import.meta.url).href;
const moduleUrl = source => `data:text/javascript,${encodeURIComponent(source)}`;
const hooks = registerHooks({
  resolve(specifier, context, nextResolve) {
    const stubs = {
      "next/navigation": "export const notFound = () => { throw new Error('NOT_FOUND'); };",
      "next/server": "export const connection = async () => {};",
      "react/jsx-runtime": "export const jsx = (type, props) => ({ type, props }); export const jsxs = jsx;",
      "@/features/catalog/catalog-money": "export const formatMinorMoney = value => String(value);",
      "@/features/customer-display/customer-display-token": "export const hashCustomerDisplayToken = token => 'fixture-hash';",
      "@/features/smart-menu/public-smart-menu": "export const parsePublicSmartMenu = data => ({ success: true, data }); export const PublicSmartMenuView = () => null;",
      "@/lib/auth/dal": "export const getBusinessContext = async () => null; export const hasPermission = () => false;",
      "@/lib/database/server": "export const createClient = async () => { throw new Error('ACCOUNT_SESSION_REQUIRED'); };",
      "@/features/customers/loyalty-card-scan-actions": "export const LoyaltyCardScanActions = () => null;",
      "@/components/ui/card": "export const Card = 'div'; export const CardContent = 'div'; export const CardDescription = 'p'; export const CardHeader = 'header'; export const CardTitle = 'h1';",
      "lucide-react": "export const CheckCircle2 = () => null; export const CircleX = CheckCircle2; export const Clock3 = CheckCircle2; export const Gift = CheckCircle2; export const ShieldCheck = CheckCircle2;",
      "@/lib/database/client": "export const createPosV2DatabaseClient = token => { if (token !== null) throw new Error('PUBLIC_SESSION_REQUIRED'); return { rpc: async name => ({ data: name === 'get_customer_display_receipt' ? globalThis.displayReceiptFixture : null, error: null }) }; };",
    };
    if (Object.hasOwn(stubs, specifier)) return { shortCircuit: true, url: moduleUrl(stubs[specifier]) };
    return nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    if (![pageUrl, menuUrl, loyaltyUrl].some(page => decodeURIComponent(url) === decodeURIComponent(page))) return nextLoad(url, context);
    return { shortCircuit: true, format: "module", source: ts.transpileModule(readFileSync(new URL(url), "utf8"), {
      compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
    }).outputText };
  },
});
const { default: renderReceipt } = await import(pageUrl);
const { default: renderMenu } = await import(menuUrl);
const { default: renderLoyalty } = await import(loyaltyUrl);
hooks.deregister();

test("public menu and loyalty verification render without an account session", async () => {
  const id = "11111111-1111-4111-8111-111111111111";
  assert.ok(await renderMenu({ params: Promise.resolve({ menuId: id }) }));
  assert.equal((await renderLoyalty({ params: Promise.resolve({ cardId: id }), searchParams: Promise.resolve({ token: "a".repeat(64) }) })).type, "main");
});

test("public digital receipts accept sold fractional quantities and reject invalid quantities", async t => {
  t.after(() => { delete globalThis.displayReceiptFixture; });
  for (const quantity of [1, 1.5, 0, -1]) {
    globalThis.displayReceiptFixture = {
      business_name: "Fixture Shop", store_name: "Main", register_name: "Register",
      currency_code: "PHP", receipt_number: 1, issued_at: "2026-12-03T00:00:00Z",
      subtotal_minor: 150, discount_minor: 0, tax_minor: 0, total_minor: 150,
      items: [{ name: "Weighted product", variant_name: null, modifiers: [], quantity, line_total_minor: 150 }],
      payments: [{ name: "Cash", amount_minor: 150, tendered_minor: 200, change_minor: 50 }],
    };
    const render = () => renderReceipt({ params: Promise.resolve({ token: "a".repeat(43), saleId: "11111111-1111-4111-8111-111111111111" }) });
    if (quantity > 0) assert.equal((await render()).type, "main");
    else await assert.rejects(render(), /NOT_FOUND/);
  }
});
