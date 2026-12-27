import tolariaIcon from "@/assets/tolaria-icon.svg";

/** Whose app this is, where no sidebar says it. */
export function TolariaBrand() {
	return (
		<span className="flex shrink-0 items-center gap-1.5 text-sm font-semibold text-foreground">
			<img
				src={tolariaIcon}
				alt=""
				className="size-[18px] shrink-0 object-contain"
			/>
			Tolaria
		</span>
	);
}
