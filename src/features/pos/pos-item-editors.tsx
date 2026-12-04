"use client";
import {togglePosModifierOption} from "@tindio/contracts/cart";
import {useState} from "react";
import type {PosCatalogItem,PosModifierGroup as ModifierGroup} from "@tindio/contracts";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";
import {formatMinorMoney} from "@/features/catalog/catalog-money";
export function ManualPriceDialog({
  currencyCode,
  item,
  onCancel,
  onConfirm,initialMinor=null,
}: {
  initialMinor?:number|null;
  currencyCode: string;
  item: PosCatalogItem;
  onCancel: () => void;
  onConfirm: (manualPriceMinor: number) => void;
}) {
  const [value, setValue] = useState(initialMinor===null?"":(initialMinor/100).toFixed(2));
  const [error, setError] = useState<string | null>(null);
  const confirm = () => {
    if (!/^\d{1,8}(?:\.\d{1,2})?$/.test(value.trim())) {
      setError("Enter a positive price with up to 2 decimals.");
      return;
    }
    const [whole, fraction = ""] = value.trim().split(".");
    const manualPriceMinor = Number(whole) * 100 + Number(`${fraction}00`.slice(0, 2));
    if (manualPriceMinor <= 0) {
      setError("Enter a price greater than zero.");
      return;
    }
    onConfirm(manualPriceMinor);
  };
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/45 p-4">
      <section aria-modal="true" className="max-h-[calc(100svh-2rem)] w-full max-w-md overflow-y-auto overscroll-contain rounded-2xl border bg-background p-4 shadow-xl sm:p-5" role="dialog">
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-primary">Variable price</p>
        <h2 className="mt-1 text-lg font-semibold">Set price for {item.productName}</h2>
        <p className="mt-2 text-sm text-muted-foreground">This price is validated and captured on the receipt when the sale is completed.</p>
        <label className="mt-5 grid gap-2 text-sm font-medium">
          Selling price ({currencyCode})
          <Input autoFocus inputMode="decimal" onChange={(event) => setValue(event.target.value)} placeholder="0.00" value={value} />
        </label>
        {error ? <p className="mt-2 text-sm text-destructive">{error}</p> : null}
        <div className="mt-6 flex flex-wrap justify-end gap-2">
          <Button onClick={onCancel} type="button" variant="outline">Cancel</Button>
          <Button onClick={confirm} type="button">Continue</Button>
        </div>
      </section>
    </div>
  );
}

export function ModifierPicker({ currencyCode, groups, item, onCancel, onConfirm,initialIds=[] }: { initialIds?:string[]; currencyCode: string; groups: ModifierGroup[]; item: PosCatalogItem; onCancel: () => void; onConfirm: (modifiers: Array<{ id: string; name: string; priceMinor: number }>) => void }) {
  const [selected, setSelected] = useState<string[]>(initialIds);
  const selectedOptions = groups.flatMap((group) => group.options).filter((option) => selected.includes(option.id));
  const valid = groups.every((group) => { const count = group.options.filter((option) => selected.includes(option.id)).length; return count >= group.minSelections && count <= group.maxSelections; });
  const toggle=(group:ModifierGroup,optionId:string)=>setSelected(current=>togglePosModifierOption(current,group,optionId));
  return <div className="fixed inset-0 z-50 grid place-items-center bg-black/45 p-4"><section aria-modal="true" className="max-h-[calc(100svh-2rem)] w-full max-w-lg overflow-y-auto overscroll-contain rounded-2xl border bg-background p-4 shadow-xl sm:p-5" role="dialog"><h2 className="break-words text-lg font-semibold">Customize {item.productName}</h2><p className="mt-1 text-sm text-muted-foreground">Choose options before adding this item.</p><div className="mt-5 grid gap-5">{groups.map((group) => <fieldset key={group.id}><legend className="break-words font-medium">{group.name} <span className="text-xs font-normal text-muted-foreground">({group.minSelections === group.maxSelections ? `choose ${group.minSelections}` : `${group.minSelections}–${group.maxSelections}`})</span></legend><div className="mt-2 grid gap-2">{group.options.map((option) => <label className="flex min-w-0 items-center justify-between gap-3 rounded-lg border px-3 py-2 text-sm" key={option.id}><span className="min-w-0 break-words"><input checked={selected.includes(option.id)} className="mr-2 accent-primary" onChange={() => toggle(group, option.id)} type="checkbox"/>{option.name}</span><span className="shrink-0">{option.priceMinor ? `+${formatMinorMoney(option.priceMinor, currencyCode)}` : "Included"}</span></label>)}</div></fieldset>)}</div><div className="mt-6 flex flex-wrap justify-end gap-2"><Button onClick={onCancel} type="button" variant="outline">Cancel</Button><Button disabled={!valid} onClick={() => onConfirm(selectedOptions)} type="button">Add to cart</Button></div></section></div>;
}

