import type { AppLocale } from "../../lib/i18n";
import type { SidebarSelection, VaultEntry } from "../../types";
import { isAllNotesSelection } from "./allNotesSelection";
import { FavoritesSection } from "./FavoritesSection";
import { SidebarFavoritesLoadingSection } from "./SidebarLoadingSections";

interface SidebarFavoritesNavigationProps {
	loading?: boolean;
	entries: VaultEntry[];
	selection: SidebarSelection;
	onSelect: (selection: SidebarSelection) => void;
	onSelectFavorite?: (entry: VaultEntry) => void;
	onReorderFavorites?: (orderedPaths: string[]) => void;
	onPinFavorite?: (path: string) => void;
	collapsed: boolean;
	onToggle: () => void;
	locale?: AppLocale;
}

function hasFavorites(entries: VaultEntry[]): boolean {
	return entries.some((entry) => entry.favorite && !entry.archived);
}

function usePinFavoriteHandler(options: SidebarFavoritesNavigationProps) {
	const { entries, selection, onSelectFavorite, onPinFavorite } = options;
	if (!onPinFavorite) return undefined;
	return (path: string) => {
		onPinFavorite(path);
		if (!isAllNotesSelection(selection)) return;
		const favorite = entries.find((entry) => entry.path === path);
		if (favorite) onSelectFavorite?.(favorite);
	};
}

export function SidebarFavoritesNavigation(
	options: SidebarFavoritesNavigationProps,
) {
	const { loading, entries, collapsed, onToggle, locale } = options;
	const handlePinFavorite = usePinFavoriteHandler(options);
	if (loading) {
		return (
			<SidebarFavoritesLoadingSection
				collapsed={collapsed}
				locale={locale}
				onToggle={onToggle}
			/>
		);
	}
	if (!hasFavorites(entries)) return null;

	return (
		<div className="border-b border-border">
			<FavoritesSection
				entries={entries}
				selection={options.selection}
				onSelect={options.onSelect}
				onSelectNote={options.onSelectFavorite}
				onReorder={options.onReorderFavorites}
				onPin={handlePinFavorite}
				collapsed={collapsed}
				locale={locale}
				onToggle={onToggle}
			/>
		</div>
	);
}
