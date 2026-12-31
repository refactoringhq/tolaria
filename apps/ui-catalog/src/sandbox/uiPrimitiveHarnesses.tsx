import { Bell, GearSix, Plus, Trash } from "@phosphor-icons/react";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import {
	Card,
	CardContent,
	CardDescription,
	CardFooter,
	CardHeader,
	CardTitle,
} from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
	DialogTrigger,
} from "@/components/ui/dialog";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuLabel,
	DropdownMenuSeparator,
	DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import {
	Popover,
	PopoverContent,
	PopoverTrigger,
} from "@/components/ui/popover";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/components/ui/select";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import {
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from "@/components/ui/tooltip";
import { type ControlMap, emitSandboxEvent } from "./sandboxBridge.ts";
import { SandboxStageFrame } from "./SandboxFrameShell.tsx";

const SEMANTIC_TOKENS = [
	{ name: "--surface-sidebar", label: "Sidebar Ground" },
	{ name: "--surface-app", label: "App Card" },
	{ name: "--surface-note-list", label: "Note List" },
	{ name: "--surface-editor", label: "Editor" },
	{ name: "--border-subtle", label: "Border Subtle" },
	{ name: "--border-default", label: "Border Default" },
	{ name: "--accent-blue", label: "Accent Blue" },
	{ name: "--accent-green", label: "Accent Green" },
	{ name: "--accent-orange", label: "Accent Orange" },
	{ name: "--accent-purple", label: "Accent Purple" },
	{ name: "--accent-red", label: "Accent Red" },
	{ name: "--destructive", label: "Destructive" },
] as const;

export function ColorTokensStory() {
	return (
		<SandboxStageFrame layout="full">
			<div className="mx-auto max-w-3xl space-y-4 p-8">
				<h1 className="text-lg font-semibold text-[var(--text-heading)]">
					Tolaria Semantic Color Tokens
				</h1>
				<p className="text-xs text-[var(--text-secondary)]">
					Toggle Light / Dark in the toolbar to inspect live token values.
				</p>
				<div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
					{SEMANTIC_TOKENS.map((token) => (
						<div
							key={token.name}
							className="flex items-center gap-3 rounded-lg border border-[var(--border-default)] bg-[var(--surface-app)] p-3"
						>
							<span
								className="size-9 shrink-0 rounded-md border border-[var(--border-strong)]"
								style={{ backgroundColor: `var(${token.name})` }}
							/>
							<div className="min-w-0">
								<p className="truncate text-xs font-medium text-[var(--text-primary)]">
									{token.label}
								</p>
								<p className="truncate font-mono text-[10px] text-[var(--text-muted)]">
									{token.name}
								</p>
							</div>
						</div>
					))}
				</div>
			</div>
		</SandboxStageFrame>
	);
}

export function TypographyStory() {
	return (
		<SandboxStageFrame layout="full">
			<div className="mx-auto max-w-2xl space-y-5 p-8">
				<div className="space-y-1 border-b border-[var(--border-subtle)] pb-4">
					<p className="font-mono text-[11px] text-[var(--text-muted)]">
						H1 · 24px Semibold
					</p>
					<h1 className="text-2xl font-semibold tracking-tight text-[var(--text-heading)]">
						Q1 Architecture Roadmap
					</h1>
				</div>
				<div className="space-y-1 border-b border-[var(--border-subtle)] pb-4">
					<p className="font-mono text-[11px] text-[var(--text-muted)]">
						H2 · 18px Semibold
					</p>
					<h2 className="text-lg font-semibold text-[var(--text-heading)]">
						Interactive component verification
					</h2>
				</div>
				<div className="space-y-1 border-b border-[var(--border-subtle)] pb-4">
					<p className="font-mono text-[11px] text-[var(--text-muted)]">
						Body · 14px Regular
					</p>
					<p className="text-sm leading-relaxed text-[var(--text-primary)]">
						Tolaria keeps plain Markdown files synchronized across desktop, web,
						and mobile while rendering structured properties and live links.
					</p>
				</div>
				<div className="space-y-1">
					<p className="font-mono text-[11px] text-[var(--text-muted)]">
						Monospace · JetBrains Mono
					</p>
					<code className="block rounded-md border border-[var(--border-default)] bg-[var(--surface-sidebar)] px-3 py-2 font-mono text-xs">
						pnpm ui-catalog:validate && pnpm ui-catalog:test
					</code>
				</div>
			</div>
		</SandboxStageFrame>
	);
}

export function ButtonStory({ controls }: { controls: ControlMap }) {
	const label = String(controls.label ?? "Create note");
	const disabled = controls.disabled === true;
	const size = String(controls.size ?? "default") as
		| "xs"
		| "sm"
		| "default"
		| "lg";
	const variants = [
		"default",
		"outline",
		"secondary",
		"ghost",
		"destructive",
		"link",
	] as const;

	return (
		<SandboxStageFrame layout="centered">
			<div className="flex max-w-xl flex-wrap items-center justify-center gap-3 rounded-xl border border-[var(--border-default)] bg-[var(--surface-app)] p-6">
				{variants.map((variant) => (
					<Button
						key={variant}
						type="button"
						variant={variant}
						size={size}
						disabled={disabled}
						onClick={() => emitSandboxEvent("button:click", variant)}
					>
						<Plus size={14} />
						<span>{label}</span>
					</Button>
				))}
			</div>
		</SandboxStageFrame>
	);
}

export function BadgeStory({ controls }: { controls: ControlMap }) {
	const text = String(controls.label ?? "Can edit");
	return (
		<SandboxStageFrame layout="centered">
			<div className="flex flex-wrap gap-2 rounded-xl border border-[var(--border-default)] bg-[var(--surface-app)] p-6">
				<Badge variant="default">{text}</Badge>
				<Badge variant="secondary">{text}</Badge>
				<Badge variant="outline">{text}</Badge>
				<Badge variant="destructive">{text}</Badge>
			</div>
		</SandboxStageFrame>
	);
}

export function InputStory({ controls }: { controls: ControlMap }) {
	return (
		<SandboxStageFrame layout="centered">
			<div className="w-80 rounded-xl border border-[var(--border-default)] bg-[var(--surface-app)] p-5">
				<Input
					placeholder={String(controls.placeholder ?? "")}
					disabled={controls.disabled === true}
					onChange={(e) => emitSandboxEvent("input:change", e.target.value)}
				/>
			</div>
		</SandboxStageFrame>
	);
}

export function TextareaStory({ controls }: { controls: ControlMap }) {
	return (
		<SandboxStageFrame layout="centered">
			<div className="w-96 rounded-xl border border-[var(--border-default)] bg-[var(--surface-app)] p-5">
				<Textarea
					rows={4}
					disabled={controls.disabled === true}
					placeholder="Write a commit message or prompt…"
					onChange={(e) =>
						emitSandboxEvent("textarea:change", `${e.target.value.length} chars`)
					}
				/>
			</div>
		</SandboxStageFrame>
	);
}

export function BooleanControlStory({
	kind,
	label,
	disabled,
}: {
	kind: "checkbox" | "switch";
	label: string;
	disabled: boolean;
}) {
	const [checked, setChecked] = useState(true);
	const controlId = `sandbox-bool-${kind}`;
	const handleToggle = (val: boolean) => {
		setChecked(val);
		emitSandboxEvent(`${kind}:change`, String(val));
	};
	return (
		<SandboxStageFrame layout="centered">
			<div className="flex items-center gap-3 rounded-lg border border-[var(--border-default)] bg-[var(--surface-app)] px-4 py-3 text-sm">
				{kind === "checkbox" ? (
					<Checkbox
						id={controlId}
						checked={checked}
						disabled={disabled}
						onCheckedChange={(next) => handleToggle(next === true)}
					/>
				) : (
					<Switch
						id={controlId}
						checked={checked}
						disabled={disabled}
						onCheckedChange={handleToggle}
					/>
				)}
				<label htmlFor={controlId}>{label}</label>
			</div>
		</SandboxStageFrame>
	);
}

export function SliderStory() {
	const [val, setVal] = useState([15]);
	return (
		<SandboxStageFrame layout="centered">
			<div className="w-72 space-y-3 rounded-lg border border-[var(--border-default)] bg-[var(--surface-app)] p-5">
				<div className="flex justify-between text-xs">
					<span>Editor font size</span>
					<span className="font-mono">{val[0]}px</span>
				</div>
				<Slider
					min={12}
					max={22}
					step={1}
					value={val}
					onValueChange={(next) => {
						setVal(next);
						emitSandboxEvent("slider:change", `${next[0]}px`);
					}}
				/>
			</div>
		</SandboxStageFrame>
	);
}

export function SelectStory() {
	const [role, setRole] = useState("editor");
	return (
		<SandboxStageFrame layout="centered">
			<div className="w-64 rounded-lg border border-[var(--border-default)] bg-[var(--surface-app)] p-5">
				<Select
					value={role}
					onValueChange={(next) => {
						setRole(next);
						emitSandboxEvent("select:change", next);
					}}
				>
					<SelectTrigger>
						<SelectValue placeholder="Choose role" />
					</SelectTrigger>
					<SelectContent>
						<SelectItem value="editor">Can edit</SelectItem>
						<SelectItem value="viewer">Can view</SelectItem>
					</SelectContent>
				</Select>
			</div>
		</SandboxStageFrame>
	);
}

export function TabsStory() {
	return (
		<SandboxStageFrame layout="centered">
			<Tabs
				defaultValue="general"
				onValueChange={(v) => emitSandboxEvent("tabs:change", v)}
				className="w-96 rounded-xl border border-[var(--border-default)] bg-[var(--surface-app)] p-5"
			>
				<TabsList className="w-full">
					<TabsTrigger value="general" className="flex-1">
						General
					</TabsTrigger>
					<TabsTrigger value="sharing" className="flex-1">
						Sharing
					</TabsTrigger>
					<TabsTrigger value="export" className="flex-1">
						Export
					</TabsTrigger>
				</TabsList>
				<TabsContent
					value="general"
					className="pt-3 text-xs text-[var(--text-secondary)]"
				>
					Theme, typography, and editor width preferences.
				</TabsContent>
				<TabsContent
					value="sharing"
					className="pt-3 text-xs text-[var(--text-secondary)]"
				>
					Collaborators, invitations, and public link permissions.
				</TabsContent>
				<TabsContent
					value="export"
					className="pt-3 text-xs text-[var(--text-secondary)]"
				>
					Word (.docx), Textbundle, and Markdown archive export folder.
				</TabsContent>
			</Tabs>
		</SandboxStageFrame>
	);
}

export function DialogStory() {
	return (
		<SandboxStageFrame layout="centered">
			<Dialog defaultOpen>
				<DialogTrigger asChild>
					<Button type="button" variant="outline">
						Open Dialog
					</Button>
				</DialogTrigger>
				<DialogContent className="sm:max-w-sm">
					<DialogHeader>
						<DialogTitle>Archive note</DialogTitle>
						<DialogDescription>
							Archived notes leave All Notes and stay searchable in Archive.
						</DialogDescription>
					</DialogHeader>
					<DialogFooter>
						<Button
							type="button"
							variant="outline"
							onClick={() => emitSandboxEvent("dialog:cancel", "clicked")}
						>
							Cancel
						</Button>
						<Button
							type="button"
							onClick={() => emitSandboxEvent("dialog:confirm", "clicked")}
						>
							Archive
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>
		</SandboxStageFrame>
	);
}

export function DropdownMenuStory() {
	return (
		<SandboxStageFrame layout="centered">
			<DropdownMenu defaultOpen>
				<DropdownMenuTrigger asChild>
					<Button type="button" variant="outline" size="sm">
						<GearSix size={14} />
						<span>Note actions</span>
					</Button>
				</DropdownMenuTrigger>
				<DropdownMenuContent align="start">
					<DropdownMenuLabel>Export</DropdownMenuLabel>
					<DropdownMenuItem
						onSelect={() => emitSandboxEvent("menu:select", "word")}
					>
						Export as Word (.docx)
					</DropdownMenuItem>
					<DropdownMenuItem
						onSelect={() => emitSandboxEvent("menu:select", "textbundle")}
					>
						Export as Textbundle
					</DropdownMenuItem>
					<DropdownMenuSeparator />
					<DropdownMenuItem
						variant="destructive"
						onSelect={() => emitSandboxEvent("menu:select", "delete")}
					>
						<Trash size={14} />
						<span>Delete note</span>
					</DropdownMenuItem>
				</DropdownMenuContent>
			</DropdownMenu>
		</SandboxStageFrame>
	);
}

export function PopoverStory() {
	return (
		<SandboxStageFrame layout="centered">
			<Popover defaultOpen>
				<PopoverTrigger asChild>
					<Button type="button" variant="outline" size="sm">
						<Bell size={14} />
						<span>Status details</span>
					</Button>
				</PopoverTrigger>
				<PopoverContent className="w-64 text-xs">
					All 142 notes in Product Notes are synced and up to date.
				</PopoverContent>
			</Popover>
		</SandboxStageFrame>
	);
}

export function TooltipStory() {
	return (
		<SandboxStageFrame layout="centered">
			<Tooltip defaultOpen>
				<TooltipTrigger asChild>
					<Button type="button" variant="outline" size="sm">
						Hover or focus me
					</Button>
				</TooltipTrigger>
				<TooltipContent>Open Quick Open (⌘O)</TooltipContent>
			</Tooltip>
		</SandboxStageFrame>
	);
}

export function CalendarStory() {
	const [date, setDate] = useState<Date | undefined>(new Date(2026, 11, 28));
	return (
		<SandboxStageFrame layout="centered">
			<div className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-app)] p-2">
				<Calendar
					mode="single"
					selected={date}
					onSelect={(next) => {
						setDate(next);
						emitSandboxEvent("calendar:select", next?.toDateString() ?? "none");
					}}
				/>
			</div>
		</SandboxStageFrame>
	);
}

export function CardStory() {
	return (
		<SandboxStageFrame layout="centered">
			<Card className="w-80">
				<CardHeader>
					<CardTitle>Tolaria Cloud</CardTitle>
					<CardDescription>
						Encrypted sync, real-time sharing, and 30-day deleted note recovery.
					</CardDescription>
				</CardHeader>
				<CardContent className="text-xs text-[var(--text-secondary)]">
					2 active seats · 3 of 10 free guests used.
				</CardContent>
				<CardFooter>
					<Button
						type="button"
						size="sm"
						onClick={() => emitSandboxEvent("card:cta", "manage")}
					>
						Manage plan
					</Button>
				</CardFooter>
			</Card>
		</SandboxStageFrame>
	);
}

export function ScrollAreaStory() {
	return (
		<SandboxStageFrame layout="centered">
			<ScrollArea className="h-48 w-72 rounded-lg border border-[var(--border-default)] bg-[var(--surface-app)] p-3">
				<div className="space-y-2 text-xs">
					{Array.from({ length: 14 }, (_, idx) => (
						<div
							key={`row-${idx + 1}`}
							className="rounded px-2 py-1.5 hover:bg-[var(--state-hover)]"
						>
							Note item #{idx + 1} — Q1 Architecture
						</div>
					))}
				</div>
			</ScrollArea>
		</SandboxStageFrame>
	);
}
