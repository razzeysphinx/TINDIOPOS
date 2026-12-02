import { cn } from "@/lib/utils";

type TindioMarkProps = {
  className?: string;
  variant?: "auto" | "inverse";
};

export function TindioMark({ className, variant = "auto" }: TindioMarkProps) {
  return (
    <div className={cn("flex items-center gap-2.5", className)}>
      <svg aria-hidden="true" viewBox="0 0 1000 1000" className="size-8 shrink-0">
        <path fill="#00D37E" d="M0 0H1000V220L900 137V83H100V137L0 220Z M0 270H100V738H0Z M900 270H1000V738H900Z M0 786L100 870V917H900V870L1000 786V1000H0Z" />
        <path className={cn(variant === "inverse" ? "fill-white" : "fill-[#022620] dark:fill-white")} d="M417 83H583V417L500 494L417 417Z M100 432H408L486 508L408 581H100Z M900 432H592L514 508L592 581H900Z M417 600L500 522L583 600V917H417Z" />
      </svg>
      <span className={cn("text-lg font-bold tracking-[0.10em]", variant === "inverse" ? "text-white" : "text-foreground")}>TINDIO</span>
    </div>
  );
}
