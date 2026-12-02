import { cn } from "@/lib/utils";

type TindioMarkProps = {
  className?: string;
  variant?: "auto" | "inverse";
  reveal?: boolean;
};

export function TindioMark({ className, variant = "auto", reveal = false }: TindioMarkProps) {
  const foreground = variant === "inverse" ? "fill-white" : "fill-[#022620] dark:fill-white";

  return (
    <div className={cn("flex items-center gap-2.5", className)} data-tindio-reveal={reveal ? "" : undefined}>
      <svg aria-hidden="true" viewBox="0 0 1000 1000" className="size-8 shrink-0">
        <path fill="#00D37E" d="M0 0H1000V220L900 137V83H100V137L0 220Z M0 270H100V738H0Z M900 270H1000V738H900Z M0 786L100 870V917H900V870L1000 786V1000H0Z" />
        <path className={foreground} d="M417 83H583V417L500 494L417 417Z M100 432H408L486 508L408 581H100Z M900 432H592L514 508L592 581H900Z M417 600L500 522L583 600V917H417Z" />
      </svg>
      <svg aria-hidden="true" viewBox="0 0 770 127" className="h-[18px] w-auto shrink-0">
        <path className={foreground} fillRule="evenodd" d="M0 2H108V27H68V125H40V27H0Z M160 2H187V125H160Z M240 2H265L328 77V2H356V125H331L268 49V125H240Z M408 2H455C496 2 521 27 521 63.5S496 125 455 125H408Z M435 27V100H454C478 100 493 86 493 63.5S478 27 454 27Z M566 2H593V125H566Z M704 0C742 0 770 26 770 63S742 127 704 127 637 100 637 63 665 0 704 0Z M704 26C681 26 665 42 665 63S681 101 704 101 742 84 742 63 727 26 704 26Z" />
      </svg>
      <span className="sr-only">TINDIO</span>
    </div>
  );
}
