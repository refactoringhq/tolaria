import { Monitor, Moon, Sun } from "@phosphor-icons/react";
import type { ReactNode } from "react";
import {
	APP_LOCALES,
	type AppLocale,
	localeDisplayName,
	SYSTEM_UI_LANGUAGE,
	type TranslationKey,
	type UiLanguagePreference,
} from "../lib/i18n";
import type { ReleaseChannel } from "../lib/releaseChannel";
import type { ThemeMode } from "../lib/themeMode";
import type { FirstDayOfWeek } from "../types";
import {
	DATE_DISPLAY_FORMATS,
	type DateDisplayFormat,
} from "../utils/dateDisplay";
import {
	SectionHeading,
	SelectControl,
	SettingsGroup,
	SettingsRow,
	SettingsSwitchRow,
} from "./SettingsControls";
import {
	PULL_INTERVAL_OPTIONS,
	type SettingsBodyProps,
	type Translate,
} from "./settingsPanelModel";
import { Button } from "./ui/button";

type SyncAndUpdatesSectionProps = Pick<
	SettingsBodyProps,
	| "t"
	| "pullInterval"
	| "setPullInterval"
	| "releaseChannel"
	| "setReleaseChannel"
	| "automaticUpdateChecksEnabled"
	| "setAutomaticUpdateChecksEnabled"
	| "platformCapabilities"
>;

export function SyncAndUpdatesSection({
	t,
	pullInterval,
	setPullInterval,
	releaseChannel,
	setReleaseChannel,
	automaticUpdateChecksEnabled,
	setAutomaticUpdateChecksEnabled,
	platformCapabilities,
}: SyncAndUpdatesSectionProps) {
	return (
		<>
			<SectionHeading title={t("settings.sync.title")} />

			<SettingsGroup>
				<SettingsRow
					label={t("settings.pullInterval")}
					description={t("settings.pullIntervalDescription")}
				>
					<SelectControl
						ariaLabel={t("settings.pullInterval")}
						value={`${pullInterval}`}
						onValueChange={(value) => setPullInterval(Number(value))}
						options={PULL_INTERVAL_OPTIONS.map((value) => ({
							value: `${value}`,
							label: `${value}`,
						}))}
						testId="settings-pull-interval"
						autoFocus={true}
					/>
				</SettingsRow>

				{platformCapabilities?.updater !== false && (
					<>
						<SettingsRow
							label={t("settings.releaseChannel")}
							description={t("settings.releaseChannelDescription")}
						>
							<SelectControl
								ariaLabel={t("settings.releaseChannel")}
								value={releaseChannel}
								onValueChange={(value) =>
									setReleaseChannel(value as ReleaseChannel)
								}
								options={[
									{ value: "stable", label: t("settings.releaseStable") },
									{ value: "alpha", label: t("settings.releaseAlpha") },
								]}
								testId="settings-release-channel"
							/>
						</SettingsRow>

						<SettingsSwitchRow
							label={t("settings.automaticUpdateChecks")}
							description={t("settings.automaticUpdateChecksDescription")}
							checked={automaticUpdateChecksEnabled}
							onChange={setAutomaticUpdateChecksEnabled}
							testId="settings-automatic-update-checks"
						/>
					</>
				)}
			</SettingsGroup>
		</>
	);
}

export function AppearanceSettingsSection({
	t,
	themeMode,
	setThemeMode,
	dateDisplayFormat,
	setDateDisplayFormat,
	firstDayOfWeek,
	setFirstDayOfWeek,
	alwaysShowScrollbars,
	setAlwaysShowScrollbars,
}: Pick<
	SettingsBodyProps,
	| "t"
	| "themeMode"
	| "setThemeMode"
	| "dateDisplayFormat"
	| "setDateDisplayFormat"
	| "firstDayOfWeek"
	| "setFirstDayOfWeek"
	| "alwaysShowScrollbars"
	| "setAlwaysShowScrollbars"
>) {
	return (
		<>
			<SettingsRow
				label={t("settings.theme.label")}
				description={t("settings.appearance.description")}
			>
				<ThemeModeControl value={themeMode} onChange={setThemeMode} t={t} />
			</SettingsRow>
			<FirstDayOfWeekSetting
				t={t}
				value={firstDayOfWeek}
				onChange={setFirstDayOfWeek}
			/>
			<SettingsRow
				label={t("settings.dateDisplay.default")}
				description={t("settings.dateDisplay.defaultDescription")}
			>
				<SelectControl
					ariaLabel={t("settings.dateDisplay.default")}
					value={dateDisplayFormat}
					onValueChange={(value) =>
						setDateDisplayFormat(value as DateDisplayFormat)
					}
					options={DATE_DISPLAY_FORMATS.map((value) => ({
						value,
						label: t(dateDisplayFormatLabelKey(value)),
					}))}
					testId="settings-date-display-format"
				/>
			</SettingsRow>
			<SettingsSwitchRow
				label={t("settings.alwaysShowScrollbars")}
				description={t("settings.alwaysShowScrollbarsDescription")}
				checked={alwaysShowScrollbars}
				onChange={setAlwaysShowScrollbars}
				testId="settings-always-show-scrollbars"
			/>
		</>
	);
}

function FirstDayOfWeekSetting({
	t,
	value,
	onChange,
}: {
	t: Translate;
	value: FirstDayOfWeek;
	onChange: (day: FirstDayOfWeek) => void;
}) {
	return (
		<SettingsRow
			label={t("settings.firstDayOfWeek")}
			description={t("settings.firstDayOfWeekDescription")}
		>
			<SelectControl
				ariaLabel={t("settings.firstDayOfWeek")}
				value={value}
				onValueChange={(day) => onChange(day as FirstDayOfWeek)}
				options={[
					{ value: "sunday", label: t("settings.firstDayOfWeek.sunday") },
					{ value: "monday", label: t("settings.firstDayOfWeek.monday") },
				]}
				testId="settings-first-day-of-week"
			/>
		</SettingsRow>
	);
}

function dateDisplayFormatLabelKey(format: DateDisplayFormat): TranslationKey {
	switch (format) {
		case "us":
			return "settings.dateDisplay.us";
		case "european":
			return "settings.dateDisplay.european";
		case "friendly":
			return "settings.dateDisplay.friendly";
		case "short":
			return "settings.dateDisplay.short";
		case "short-current-year":
			return "settings.dateDisplay.shortCurrentYear";
		case "iso":
			return "settings.dateDisplay.iso";
	}
}

function ThemeModeControl({
	value,
	onChange,
	t,
}: {
	value: ThemeMode;
	onChange: (value: ThemeMode) => void;
	t: Translate;
}) {
	return (
		<div
			className="inline-flex w-full rounded-md border border-border bg-muted p-1"
			role="radiogroup"
			aria-label={t("settings.theme.label")}
			data-testid="settings-theme-mode"
		>
			<ThemeModeButton
				label={t("settings.theme.light")}
				selected={value === "light"}
				value="light"
				onSelect={onChange}
			>
				<Sun size={14} />
			</ThemeModeButton>
			<ThemeModeButton
				label={t("settings.theme.dark")}
				selected={value === "dark"}
				value="dark"
				onSelect={onChange}
			>
				<Moon size={14} />
			</ThemeModeButton>
			<ThemeModeButton
				label={t("settings.theme.system")}
				selected={value === "system"}
				value="system"
				onSelect={onChange}
			>
				<Monitor size={14} />
			</ThemeModeButton>
		</div>
	);
}

function ThemeModeButton({
	children,
	label,
	selected,
	value,
	onSelect,
}: {
	children: ReactNode;
	label: string;
	selected: boolean;
	value: ThemeMode;
	onSelect: (value: ThemeMode) => void;
}) {
	return (
		<Button
			type="button"
			variant="ghost"
			size="sm"
			role="radio"
			aria-checked={selected}
			aria-label={label}
			data-testid={`settings-theme-${value}`}
			className={
				selected
					? "h-7 flex-1 border border-border bg-background text-foreground shadow-xs hover:bg-background"
					: "h-7 flex-1 text-muted-foreground hover:text-foreground"
			}
			onClick={() => onSelect(value)}
		>
			{children}
			{label}
		</Button>
	);
}

function buildLanguageOptions(
	t: Translate,
	locale: AppLocale,
	systemLocale: AppLocale,
) {
	return [
		{
			value: SYSTEM_UI_LANGUAGE,
			label: t("settings.language.system", {
				language: localeDisplayName(systemLocale, locale),
			}),
		},
		...APP_LOCALES.map((appLocale) => ({
			value: appLocale,
			label: localeDisplayName(appLocale, locale),
		})),
	];
}

export function LanguageSettingsSection({
	t,
	locale,
	systemLocale,
	uiLanguage,
	setUiLanguage,
}: Pick<
	SettingsBodyProps,
	"t" | "locale" | "systemLocale" | "uiLanguage" | "setUiLanguage"
>) {
	return (
		<SettingsRow
			label={t("settings.language.title")}
			description={`${t("settings.language.description")} ${t("settings.language.summary")}`}
		>
			<SelectControl
				ariaLabel={t("settings.language.label")}
				value={uiLanguage}
				onValueChange={(value) => setUiLanguage(value as UiLanguagePreference)}
				options={buildLanguageOptions(t, locale, systemLocale)}
				testId="settings-ui-language"
			/>
		</SettingsRow>
	);
}
