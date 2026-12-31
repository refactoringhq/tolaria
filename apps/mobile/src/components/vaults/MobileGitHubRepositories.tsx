import {
	GitBranch,
	GithubLogo,
	Globe,
	LockKey,
	X,
} from "phosphor-react-native";
import { type ReactNode, useMemo, useState } from "react";
import {
	ActivityIndicator,
	FlatList,
	KeyboardAvoidingView,
	Linking,
	Modal,
	Platform,
	StyleSheet,
	View,
} from "react-native";
import { useMobileAnalytics } from "../../analytics/useMobileAnalytics";
import { mobileText } from "../../i18n/mobileText";
import { MobileButton } from "../../ui/MobileButton";
import { MobileIconButton } from "../../ui/MobileIconButton";
import {
	MobilePanel,
	MobileToolbar,
	MobileToolbarSpacer,
	MobileToolbarTitle,
} from "../../ui/MobilePanel";
import { MobileTextInput } from "../../ui/MobileTextInput";
import type { MobileMetrics } from "../../ui/mobileMetrics";
import type { MobileColors } from "../../ui/theme/mobilePalette";
import { useMobileStyles } from "../../ui/theme/useMobileTheme";
import type { GitHubRepository } from "../../workspace/git/githubAuth";
import { GITHUB_APP_INSTALL_URL } from "../../workspace/git/githubClientId";
import {
	filterGitHubRepositories,
	githubRepositoryEmptyState,
} from "../../workspace/git/githubRepositorySearch";
import type { useGitHubAccount } from "../../workspace/git/useGitHubAccount";
import { useMobileModalDismiss } from "../../workspace/useMobileModalDismiss";
import { Button } from "../ui/button";
import { Text } from "../ui/text";

type Props = {
	account: ReturnType<typeof useGitHubAccount>;
	disabled: boolean;
	clone: (url: string) => Promise<void>;
};

export function MobileGitHubRepositories({ account, clone, disabled }: Props) {
	const analytics = useMobileAnalytics();
	const { mobileColors, styles } = useMobileStyles(createThemeStyles);
	const [open, setOpen] = useState(false);
	useMobileModalDismiss(() => setOpen(false), open);
	const configureInstallations = () => {
		analytics.capture({ name: "mobile_github_installations_opened" });
		void Linking.openURL(GITHUB_APP_INSTALL_URL).catch(() => {});
	};
	const cloneRepository = async (url: string) => {
		setOpen(false);
		await clone(url);
	};
	return (
		<>
			<MobileButton
				disabled={disabled}
				label={mobileText("mobile.vaults.loadRepositories")}
				icon={<GithubLogo size={16} color={mobileColors.text} />}
				onPress={() => {
					setOpen(true);
					void account.loadRepositories();
				}}
			/>
			<RepositoryPickerModal
				account={account}
				clone={cloneRepository}
				disabled={disabled}
				open={open}
				styles={styles}
				mobileColors={mobileColors}
				onClose={() => setOpen(false)}
				onConfigure={configureInstallations}
			/>
		</>
	);
}

type PickerAccount = Props["account"];

function RepositoryPickerModal({
	account,
	clone,
	disabled,
	open,
	styles,
	mobileColors,
	onClose,
	onConfigure,
}: {
	account: PickerAccount;
	clone: Props["clone"];
	disabled: boolean;
	open: boolean;
	styles: ReturnType<typeof createThemeStyles>["styles"];
	mobileColors: MobileColors;
	onClose: () => void;
	onConfigure: () => void;
}) {
	const [query, setQuery] = useState("");
	const { repositories, emptyState } = useRepositoryPickerResults(
		account,
		query,
	);
	return (
		<RepositoryPickerFrame open={open} styles={styles} onClose={onClose}>
			<RepositoryPickerToolbar
				query={query}
				onQueryChange={setQuery}
				onClose={onClose}
				styles={styles}
				mobileColors={mobileColors}
			/>
			<RepositoryList
				account={account}
				repositories={repositories}
				emptyState={emptyState}
				disabled={disabled}
				clone={clone}
				styles={styles}
				mobileColors={mobileColors}
				onConfigure={onConfigure}
			/>
		</RepositoryPickerFrame>
	);
}

function useRepositoryPickerResults(account: PickerAccount, query: string) {
	const repositories = useMemo(
		() => filterGitHubRepositories(account.repositories, query),
		[account.repositories, query],
	);
	const emptyState = githubRepositoryEmptyState({
		repositoryCount: repositories.length,
		query,
		hasSession: Boolean(account.session),
		busy: account.busy,
		hasError: Boolean(account.error),
	});
	return { repositories, emptyState };
}

function RepositoryPickerFrame({
	open,
	styles,
	onClose,
	children,
}: {
	open: boolean;
	styles: ReturnType<typeof createThemeStyles>["styles"];
	onClose: () => void;
	children: ReactNode;
}) {
	return (
		<Modal
			visible={open}
			transparent
			animationType="fade"
			onRequestClose={onClose}
		>
			<KeyboardAvoidingView
				behavior={Platform.OS === "ios" ? "padding" : undefined}
				style={styles.backdrop}
			>
				<MobilePanel
					style={styles.panel}
					accessibilityViewIsModal
					testID="github-repository-picker"
				>
					{children}
				</MobilePanel>
			</KeyboardAvoidingView>
		</Modal>
	);
}

function RepositoryPickerToolbar({
	query,
	onQueryChange,
	onClose,
	styles,
	mobileColors,
}: {
	query: string;
	onQueryChange: (query: string) => void;
	onClose: () => void;
	styles: ReturnType<typeof createThemeStyles>["styles"];
	mobileColors: MobileColors;
}) {
	return (
		<>
			<MobileToolbar>
				<MobileToolbarTitle title={mobileText("mobile.vaults.repositories")} />
				<MobileToolbarSpacer />
				<MobileIconButton
					accessibilityLabel={mobileText("window.close")}
					onPress={onClose}
				>
					<X size={18} color={mobileColors.textMuted} />
				</MobileIconButton>
			</MobileToolbar>
			<View style={styles.search}>
				<MobileTextInput
					label={mobileText("mobile.vaults.searchRepositories")}
					value={query}
					onChangeText={onQueryChange}
					autoCorrect={false}
					autoCapitalize="none"
					testID="github-repository-search"
				/>
			</View>
		</>
	);
}

function RepositoryList({
	account,
	repositories,
	emptyState,
	disabled,
	clone,
	styles,
	mobileColors,
	onConfigure,
}: {
	account: PickerAccount;
	repositories: GitHubRepository[];
	emptyState: ReturnType<typeof githubRepositoryEmptyState>;
	disabled: boolean;
	clone: Props["clone"];
	styles: ReturnType<typeof createThemeStyles>["styles"];
	mobileColors: MobileColors;
	onConfigure: () => void;
}) {
	return (
		<>
			{account.error && (
				<Text accessibilityRole="alert" style={styles.error}>
					{mobileText(account.error)}
				</Text>
			)}
			<FlatList
				data={repositories}
				keyExtractor={(repository) => `${repository.id}`}
				keyboardShouldPersistTaps="handled"
				style={styles.list}
				initialNumToRender={12}
				maxToRenderPerBatch={12}
				windowSize={5}
				renderItem={({ item }) => (
					<RepositoryRow
						repository={item}
						disabled={disabled}
						onPress={() => void clone(item.clone_url)}
					/>
				)}
				ListEmptyComponent={
					<RepositoryEmptyState
						state={emptyState}
						busy={account.busy}
						primary={mobileColors.primary}
						styles={styles}
						onConfigure={onConfigure}
					/>
				}
				ListFooterComponent={
					<RepositoryMoreButton
						hasMore={account.hasMore}
						busy={account.busy}
						onPress={() => void account.loadRepositories(true)}
					/>
				}
			/>
		</>
	);
}

function RepositoryMoreButton({
	hasMore,
	busy,
	onPress,
}: {
	hasMore: boolean;
	busy: boolean;
	onPress: () => void;
}) {
	if (!hasMore) return null;
	return (
		<MobileButton
			disabled={busy}
			label={mobileText("mobile.vaults.more")}
			onPress={onPress}
		/>
	);
}

function RepositoryEmptyState({
	state,
	busy,
	primary,
	styles,
	onConfigure,
}: {
	state: "no-accessible-repositories" | "no-search-results" | null;
	busy: boolean;
	primary: string;
	styles: ReturnType<typeof createThemeStyles>["styles"];
	onConfigure: () => void;
}) {
	if (busy) return <ActivityIndicator color={primary} />;
	if (state === "no-search-results")
		return (
			<Text style={styles.empty}>
				{mobileText("mobile.vaults.noRepositoryMatches")}
			</Text>
		);
	if (state !== "no-accessible-repositories") return null;
	return (
		<View style={styles.emptyState}>
			<Text style={styles.empty}>
				{mobileText("mobile.vaults.githubNoAccessibleRepositories")}
			</Text>
			<MobileButton
				label={mobileText("mobile.vaults.configureRepositories")}
				variant="ghost"
				onPress={onConfigure}
			/>
		</View>
	);
}

function RepositoryRow({
	repository,
	disabled,
	onPress,
}: {
	repository: GitHubRepository;
	disabled: boolean;
	onPress: () => void;
}) {
	const { styles, mobileColors } = useMobileStyles(createThemeStyles);
	const VisibilityIcon = repository.private ? LockKey : Globe;
	const visibilityLabel = mobileText(
		repository.private
			? "mobile.vaults.privateRepository"
			: "mobile.vaults.publicRepository",
	);
	const [owner, name] = repository.full_name.split("/");
	return (
		<Button
			variant="ghost"
			disabled={disabled}
			accessibilityLabel={`${repository.full_name}, ${visibilityLabel}`}
			style={styles.repository}
			onPress={onPress}
			testID={`github-repository-${repository.id}`}
		>
			<GitBranch size={20} color={mobileColors.textMuted} />
			<View style={styles.identity}>
				<Text numberOfLines={1} style={styles.name}>
					{name ?? owner}
				</Text>
				<Text numberOfLines={1} style={styles.owner}>
					{owner}
				</Text>
			</View>
			<VisibilityIcon size={16} color={mobileColors.textMuted} />
		</Button>
	);
}

function createThemeStyles(mobileColors: MobileColors, metrics: MobileMetrics) {
	const repository = createRepositoryRowStyle(mobileColors, metrics);
	const styles = StyleSheet.create({
		backdrop: {
			flex: 1,
			padding: metrics.size(24),
			backgroundColor: mobileColors.overlay,
			alignItems: "center",
			justifyContent: "center",
		},
		panel: {
			width: "100%",
			maxWidth: 560,
			height: "85%",
			maxHeight: 640,
			borderRadius: 8,
			overflow: "hidden",
		},
		search: { padding: metrics.size(16) },
		list: { flex: 1 },
		repository,
		identity: { flex: 1, minWidth: 0, gap: metrics.size(4) },
		name: {
			color: mobileColors.text,
			fontSize: metrics.size(15),
			fontWeight: "500",
		},
		owner: { color: mobileColors.textMuted, fontSize: metrics.size(12) },
		empty: {
			color: mobileColors.textMuted,
			textAlign: "center",
			padding: metrics.size(24),
		},
		emptyState: {
			alignItems: "center",
			padding: metrics.size(16),
			gap: metrics.size(8),
		},
		error: {
			color: mobileColors.danger,
			paddingHorizontal: metrics.size(16),
			paddingBottom: metrics.size(12),
		},
	});
	return { mobileColors, styles };
}

function createRepositoryRowStyle(
	mobileColors: MobileColors,
	metrics: MobileMetrics,
) {
	return {
		flexDirection: "row" as const,
		alignItems: "center" as const,
		justifyContent: "flex-start" as const,
		gap: metrics.size(12),
		minHeight: 64,
		height: "auto" as const,
		paddingHorizontal: metrics.size(16),
		paddingVertical: metrics.size(10),
		borderRadius: 0,
		borderBottomWidth: StyleSheet.hairlineWidth,
		borderBottomColor: mobileColors.border,
	};
}
