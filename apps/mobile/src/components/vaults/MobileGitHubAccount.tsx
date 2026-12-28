import { ArrowSquareOut, GithubLogo, SignOut } from "phosphor-react-native";
import { Linking, View } from "react-native";
import { useMobileAnalytics } from "../../analytics/useMobileAnalytics";
import { mobileText } from "../../i18n/mobileText";
import { MobileButton } from "../../ui/MobileButton";
import {
	useMobileColors,
	useMobileStyles,
} from "../../ui/theme/useMobileTheme";
import { GITHUB_APP_INSTALL_URL } from "../../workspace/git/githubClientId";
import type { useGitHubAccount } from "../../workspace/git/useGitHubAccount";
import { Text } from "../ui/text";
import { MobileDeviceCode } from "./MobileDeviceCode";
import { MobileGitHubRepositories } from "./MobileGitHubRepositories";
import { createVaultManagerStyles } from "./vaultManagerStyles";

type GitHubAccountProps = {
	account: ReturnType<typeof useGitHubAccount>;
	disabled: boolean;
	clone: (url: string) => Promise<void>;
};

export function MobileGitHubAccount({
	account,
	disabled,
	clone,
}: GitHubAccountProps) {
	const styles = useMobileStyles(createVaultManagerStyles);
	const mobileColors = useMobileColors();
	const analytics = useMobileAnalytics();
	const locked = disabled || account.busy;
	return (
		<View style={styles.section}>
			<Text style={styles.label}>{mobileText("mobile.vaults.github")}</Text>
			{!account.configured && (
				<Text style={styles.detail}>
					{mobileText("mobile.vaults.notConfigured")}
				</Text>
			)}
			{account.error && (
				<Text accessibilityRole="alert" style={styles.error}>
					{mobileText(account.error)}
				</Text>
			)}
			{account.session ? (
				<ConnectedAccount
					account={account}
					clone={clone}
					locked={locked}
					analytics={analytics}
					styles={styles}
					mobileColors={mobileColors}
				/>
			) : (
				<SignInAction
					account={account}
					locked={locked || !account.configured}
					analytics={analytics}
					mobileColors={mobileColors}
				/>
			)}
			{account.code && (
				<DeviceCodePrompt
					account={account}
					styles={styles}
					mobileColors={mobileColors}
				/>
			)}
		</View>
	);
}

type AccountViewProps = {
	account: GitHubAccountProps["account"];
	clone: GitHubAccountProps["clone"];
	locked: boolean;
	analytics: ReturnType<typeof useMobileAnalytics>;
	styles: ReturnType<typeof createVaultManagerStyles>;
	mobileColors: ReturnType<typeof useMobileColors>;
};

function ConnectedAccount({
	account,
	clone,
	locked,
	analytics,
	styles,
	mobileColors,
}: AccountViewProps) {
	return (
		<>
			<Text style={styles.detail}>
				{mobileText("mobile.vaults.connectedAs").replace(
					"{login}",
					account.session?.login ?? "",
				)}
			</Text>
			<AppMigrationPrompt
				{...{ account, locked, analytics, mobileColors, styles }}
			/>
			<View style={styles.row}>
				<MobileGitHubRepositories
					account={account}
					clone={clone}
					disabled={locked}
				/>
				<MobileButton
					disabled={locked}
					label={mobileText("mobile.vaults.signOut")}
					icon={<SignOut size={16} color={mobileColors.textMuted} />}
					onPress={() => void account.signOut()}
					variant="ghost"
				/>
			</View>
			<ConfigureRepositoriesButton {...{ account, locked, analytics }} />
		</>
	);
}

function AppMigrationPrompt({
	account,
	locked,
	analytics,
	mobileColors,
	styles,
}: Pick<
	AccountViewProps,
	"account" | "locked" | "analytics" | "mobileColors" | "styles"
>) {
	if (!account.needsGitHubAppReconnect) return null;
	return (
		<View style={styles.section}>
			<Text style={styles.detail}>
				{mobileText("mobile.vaults.githubAppMigration")}
			</Text>
			<SignInAction
				account={account}
				locked={locked}
				analytics={analytics}
				mobileColors={mobileColors}
				label={mobileText("mobile.vaults.githubAppReconnect")}
			/>
		</View>
	);
}

function ConfigureRepositoriesButton({
	account,
	locked,
	analytics,
}: Pick<AccountViewProps, "account" | "locked" | "analytics">) {
	if (account.session?.provider !== "github-app") return null;
	return (
		<MobileButton
			disabled={locked}
			label={mobileText("mobile.vaults.configureRepositories")}
			variant="ghost"
			onPress={() => {
				analytics.capture({ name: "mobile_github_installations_opened" });
				void Linking.openURL(GITHUB_APP_INSTALL_URL).catch(() => {});
			}}
		/>
	);
}

type SignInActionProps = Pick<
	AccountViewProps,
	"account" | "locked" | "analytics" | "mobileColors"
> & { label?: string };

function SignInAction({
	account,
	locked,
	analytics,
	mobileColors,
	label,
}: SignInActionProps) {
	return (
		<MobileButton
			disabled={locked}
			label={label ?? mobileText("mobile.vaults.signIn")}
			icon={<GithubLogo size={16} color={mobileColors.text} />}
			onPress={() => void signIn(account, analytics)}
		/>
	);
}

type DeviceCodePromptProps = Pick<
	AccountViewProps,
	"account" | "styles" | "mobileColors"
>;

function DeviceCodePrompt({
	account,
	styles,
	mobileColors,
}: DeviceCodePromptProps) {
	if (!account.code) return null;
	return (
		<View style={styles.section}>
			<Text style={styles.detail}>
				{mobileText("mobile.vaults.deviceCode")}
			</Text>
			<MobileDeviceCode
				key={account.code.user_code}
				code={account.code.user_code}
			/>
			<View style={styles.row}>
				<MobileButton
					label={mobileText("mobile.vaults.openGitHub")}
					icon={<ArrowSquareOut size={16} color={mobileColors.text} />}
					onPress={() =>
						void Linking.openURL("https://github.com/login/device").catch(
							account.cancelSignIn,
						)
					}
				/>
				<MobileButton
					label={mobileText("common.cancel")}
					variant="ghost"
					onPress={account.cancelSignIn}
				/>
			</View>
		</View>
	);
}

async function signIn(
	account: GitHubAccountProps["account"],
	analytics: ReturnType<typeof useMobileAnalytics>,
) {
	const previous = account.session;
	await account.signIn();
	const session = await account.currentSession();
	if (session && session !== previous)
		analytics.capture({
			name: "mobile_github_auth_completed",
			provider: session.provider ?? "oauth",
		});
}
