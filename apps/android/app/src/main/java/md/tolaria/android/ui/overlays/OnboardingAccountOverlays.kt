package md.tolaria.android.ui.overlays

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import md.tolaria.android.model.Tone
import md.tolaria.android.state.ActiveOverlay
import md.tolaria.android.state.TolariaViewModel
import md.tolaria.android.state.WorkspaceUiState
import md.tolaria.android.ui.components.EmptyCollectionView
import md.tolaria.android.ui.components.GroupedCardContainer
import md.tolaria.android.ui.components.GroupedCardDivider
import md.tolaria.android.ui.components.PrototypeChoiceRow
import md.tolaria.android.ui.components.PrototypeChromeBar
import md.tolaria.android.ui.components.PrototypeModalHost
import md.tolaria.android.ui.components.SectionHeadingLabel
import md.tolaria.android.ui.theme.InterTightFontFamily
import md.tolaria.android.ui.theme.LocalTolariaColors
import md.tolaria.android.ui.theme.PhosphorIcons
import md.tolaria.android.ui.theme.TolariaEmptyArtBlob
import md.tolaria.android.ui.theme.TolariaPalette
import md.tolaria.android.ui.theme.WelcomeStationeryArt

/**
 * Pixel-perfect Welcome screen matching `welcome-home.png`!
 */
@Composable
fun WelcomeScreen(viewModel: TolariaViewModel) {
    val ext = LocalTolariaColors.current
    PrototypeModalHost(
        onDismiss = { viewModel.popOverlay() },
        fullHeight = true,
        containerColor = ext.paper,
    ) {
        Box(modifier = Modifier.fillMaxWidth().padding(horizontal = 8.dp, vertical = 4.dp)) {
            IconButton(onClick = { viewModel.popOverlay() }, modifier = Modifier.size(48.dp)) {
                Icon(PhosphorIcons.ArrowLeft, contentDescription = "Back", tint = ext.textSecondary, modifier = Modifier.size(22.dp))
            }
        }

        Column(
            modifier = Modifier
                .weight(1f)
                .fillMaxWidth()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 26.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.Center,
        ) {
            WelcomeStationeryArt()
            Spacer(Modifier.height(22.dp))
            Text(
                text = "Welcome to\nTolaria",
                style = MaterialTheme.typography.displayLarge,
                color = ext.textHeading,
                textAlign = TextAlign.Center,
            )
            Spacer(Modifier.height(12.dp))
            Text(
                text = "Connect your thoughts in plain\nMarkdown. Your files stay yours.",
                style = MaterialTheme.typography.bodyLarge.copy(fontSize = 16.sp, lineHeight = 23.sp),
                color = ext.textSecondary,
                textAlign = TextAlign.Center,
                modifier = Modifier.widthIn(max = 300.dp),
            )
            Spacer(Modifier.height(42.dp))

            Button(
                onClick = { viewModel.pushOverlay(ActiveOverlay.SetupVault) },
                shape = RoundedCornerShape(28.dp),
                colors = ButtonDefaults.buttonColors(
                    containerColor = MaterialTheme.colorScheme.primary,
                    contentColor = MaterialTheme.colorScheme.onPrimary,
                ),
                modifier = Modifier.fillMaxWidth().widthIn(max = 360.dp).height(52.dp),
            ) {
                Text("Get started", style = MaterialTheme.typography.labelLarge.copy(fontSize = 15.5.sp, fontWeight = FontWeight.SemiBold))
            }

            Spacer(Modifier.height(10.dp))

            Button(
                onClick = { viewModel.pushOverlay(ActiveOverlay.Tour(0)) },
                shape = RoundedCornerShape(28.dp),
                colors = ButtonDefaults.buttonColors(
                    containerColor = MaterialTheme.colorScheme.primaryContainer,
                    contentColor = MaterialTheme.colorScheme.onPrimaryContainer,
                ),
                modifier = Modifier.fillMaxWidth().widthIn(max = 360.dp).height(52.dp),
            ) {
                Text("Take a quick tour", style = MaterialTheme.typography.labelLarge.copy(fontSize = 15.5.sp, fontWeight = FontWeight.SemiBold))
            }

            Spacer(Modifier.height(14.dp))

            TextButton(
                onClick = { viewModel.pushOverlay(ActiveOverlay.AccountAuth(isSignUp = false)) },
                modifier = Modifier.height(48.dp),
            ) {
                Text(
                    text = "Sign in",
                    style = MaterialTheme.typography.labelLarge.copy(fontSize = 15.5.sp, fontWeight = FontWeight.SemiBold),
                    color = MaterialTheme.colorScheme.primary,
                )
            }
            Spacer(Modifier.height(16.dp))
        }
    }
}

@Composable
fun TourScreen(step: Int, viewModel: TolariaViewModel) {
    val ext = LocalTolariaColors.current
    val slides = listOf(
        Triple(PhosphorIcons.NotePencil, "Plain Markdown, always local", "Every note lives as a readable .md file on your device. No lock-in, works completely offline."),
        Triple(PhosphorIcons.ShareNetwork, "Link thoughts effortlessly", "Use [[wikilinks]], custom properties, folders, and types to turn loose notes into a connected workspace."),
        Triple(PhosphorIcons.CloudCheck, "Sync with GitHub on your terms", "Back up and sync across phone, tablet, and desktop using your own private GitHub repository."),
    )
    val clamped = step.coerceIn(0, slides.lastIndex)
    val (icon, title, body) = slides[clamped]

    PrototypeModalHost(onDismiss = { viewModel.popOverlay() }, fullHeight = true) {
        PrototypeChromeBar(
            title = "",
            onBack = {
                if (clamped > 0) viewModel.pushOverlay(ActiveOverlay.Tour(clamped - 1))
                else viewModel.popOverlay()
            },
            trailing = {
                TextButton(onClick = { viewModel.closeAllOverlays() }) { Text("Skip") }
            },
        )
        Column(
            modifier = Modifier.weight(1f).fillMaxWidth().padding(horizontal = 28.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.Center,
        ) {
            TolariaEmptyArtBlob(icon = icon)
            Spacer(Modifier.height(24.dp))
            Text(title, style = MaterialTheme.typography.headlineMedium, color = ext.textHeading, textAlign = TextAlign.Center)
            Spacer(Modifier.height(12.dp))
            Text(body, style = MaterialTheme.typography.bodyLarge, color = ext.textSecondary, textAlign = TextAlign.Center)
            Spacer(Modifier.height(28.dp))
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                slides.indices.forEach { i ->
                    Box(
                        modifier = Modifier
                            .height(7.dp)
                            .width(if (i == clamped) 24.dp else 7.dp)
                            .clip(CircleShape)
                            .background(if (i == clamped) MaterialTheme.colorScheme.primary else ext.outline.copy(alpha = 0.4f)),
                    )
                }
            }
            Spacer(Modifier.height(36.dp))
            Button(
                onClick = {
                    if (clamped < slides.lastIndex) viewModel.pushOverlay(ActiveOverlay.Tour(clamped + 1))
                    else viewModel.pushOverlay(ActiveOverlay.SetupVault)
                },
                shape = RoundedCornerShape(28.dp),
                modifier = Modifier.fillMaxWidth().widthIn(max = 360.dp).height(52.dp),
            ) {
                Text(if (clamped < slides.lastIndex) "Next" else "Set up your vault")
            }
        }
    }
}

@Composable
fun SetupVaultScreen(
    viewModel: TolariaViewModel,
    onPickSafFolder: () -> Unit,
) {
    val ext = LocalTolariaColors.current
    var vaultName by remember { mutableStateOf("Personal") }

    PrototypeModalHost(onDismiss = { viewModel.popOverlay() }, fullHeight = true) {
        PrototypeChromeBar(title = "Choose a vault", onBack = { viewModel.popOverlay() })
        Column(
            modifier = Modifier
                .weight(1f)
                .fillMaxWidth()
                .verticalScroll(rememberScrollState())
                .padding(start = 16.dp, end = 16.dp, bottom = 24.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            Text(
                text = "Start writing right away on this device, connect an existing folder, or clone a GitHub repository.",
                style = MaterialTheme.typography.bodyMedium,
                color = ext.textSecondary,
                modifier = Modifier.padding(horizontal = 4.dp),
            )
            GroupedCardContainer {
                Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    OutlinedTextField(
                        value = vaultName,
                        onValueChange = { vaultName = it },
                        label = { Text("New vault name") },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth(),
                    )
                    Button(
                        onClick = { viewModel.createNewLocalVault(vaultName) },
                        shape = RoundedCornerShape(24.dp),
                        modifier = Modifier.fillMaxWidth().height(48.dp),
                    ) { Text("Create local vault") }
                }
            }
            GroupedCardContainer {
                PrototypeChoiceRow(
                    title = "Connect with GitHub",
                    subtitle = "Clone or sync a private Markdown repository",
                    icon = PhosphorIcons.GithubLogo,
                    iconTint = MaterialTheme.colorScheme.primary,
                    showChevron = true,
                    onClick = { viewModel.pushOverlay(ActiveOverlay.GitHubSignIn) },
                )
                GroupedCardDivider(startIndent = 50.dp)
                PrototypeChoiceRow(
                    title = "Open a folder on device",
                    subtitle = "Import an existing folder of Markdown files",
                    icon = PhosphorIcons.FolderOpen,
                    showChevron = true,
                    onClick = onPickSafFolder,
                )
                GroupedCardDivider(startIndent = 50.dp)
                PrototypeChoiceRow(
                    title = "Clone by Git URL",
                    subtitle = "Connect any HTTPS repository URL",
                    icon = PhosphorIcons.GitBranch,
                    showChevron = true,
                    onClick = { viewModel.pushOverlay(ActiveOverlay.CloneByUrl()) },
                )
            }
        }
    }
}

/**
 * Tolaria Account Hub + Complete Auth / Verify / Recovery / Profile / Devices / Sign-out / Delete flow (`account.js`).
 */
@Composable
fun AccountScreen(state: WorkspaceUiState, viewModel: TolariaViewModel) {
    val ext = LocalTolariaColors.current
    val account = state.account

    PrototypeModalHost(onDismiss = { viewModel.popOverlay() }, fullHeight = true) {
        PrototypeChromeBar(title = "Account", onBack = { viewModel.popOverlay() })
        Column(
            modifier = Modifier
                .weight(1f)
                .fillMaxWidth()
                .verticalScroll(rememberScrollState())
                .padding(start = 16.dp, end = 16.dp, bottom = 28.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            if (!account.authenticated) {
                EmptyCollectionView(
                    icon = PhosphorIcons.UserCircle,
                    title = "Sign in to Tolaria",
                    subtitle = "Optional account for sharing read-only web links, guest invitations, and device profile sync. Your local vaults always work without an account.",
                )
                Button(
                    onClick = { viewModel.pushOverlay(ActiveOverlay.AccountAuth(isSignUp = false)) },
                    shape = RoundedCornerShape(24.dp),
                    modifier = Modifier.fillMaxWidth().height(50.dp),
                ) { Text("Sign in with email") }
                OutlinedButton(
                    onClick = { viewModel.pushOverlay(ActiveOverlay.AccountAuth(isSignUp = true)) },
                    shape = RoundedCornerShape(24.dp),
                    modifier = Modifier.fillMaxWidth().height(50.dp),
                ) { Text("Create account") }
            } else {
                // Signed-in profile card
                GroupedCardContainer {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clickable { viewModel.pushOverlay(ActiveOverlay.AccountProfile) }
                            .padding(16.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(14.dp),
                    ) {
                        AccountInitialsAvatar(name = account.name, colorKey = account.avatarColor, sizeDp = 50)
                        Column(modifier = Modifier.weight(1f)) {
                            Text(account.name, style = MaterialTheme.typography.titleMedium, color = ext.textHeading)
                            Text(account.email, style = MaterialTheme.typography.bodyMedium, color = ext.textSecondary)
                        }
                        Icon(PhosphorIcons.CaretRight, contentDescription = null, tint = ext.textFaint, modifier = Modifier.size(16.dp))
                    }
                }

                GroupedCardContainer {
                    PrototypeChoiceRow(
                        title = "Profile",
                        subtitle = "Display name and avatar color",
                        icon = PhosphorIcons.User,
                        showChevron = true,
                        onClick = { viewModel.pushOverlay(ActiveOverlay.AccountProfile) },
                    )
                    GroupedCardDivider(startIndent = 50.dp)
                    PrototypeChoiceRow(
                        title = "Devices",
                        value = "${account.devices.size}",
                        icon = PhosphorIcons.Devices,
                        showChevron = true,
                        onClick = { viewModel.pushOverlay(ActiveOverlay.AccountDevices) },
                    )
                    GroupedCardDivider(startIndent = 50.dp)
                    PrototypeChoiceRow(
                        title = "Recovery key",
                        subtitle = "Back up your account recovery phrase",
                        icon = PhosphorIcons.Key,
                        showChevron = true,
                        onClick = { viewModel.pushOverlay(ActiveOverlay.AccountRecoveryKey) },
                    )
                }

                GroupedCardContainer {
                    PrototypeChoiceRow(
                        title = "Sign out",
                        icon = PhosphorIcons.SignOut,
                        onClick = { viewModel.pushOverlay(ActiveOverlay.AccountSignOut) },
                    )
                    GroupedCardDivider(startIndent = 50.dp)
                    PrototypeChoiceRow(
                        title = "Delete account",
                        icon = PhosphorIcons.Trash,
                        destructive = true,
                        onClick = { viewModel.pushOverlay(ActiveOverlay.AccountDelete) },
                    )
                }
            }
        }
    }
}

@Composable
fun AccountAuthScreen(isSignUp: Boolean, viewModel: TolariaViewModel) {
    var name by remember { mutableStateOf("") }
    var email by remember { mutableStateOf("") }

    PrototypeModalHost(onDismiss = { viewModel.popOverlay() }, fullHeight = true) {
        PrototypeChromeBar(
            title = if (isSignUp) "Create account" else "Sign in",
            onBack = { viewModel.popOverlay() },
        )
        Column(
            modifier = Modifier
                .weight(1f)
                .fillMaxWidth()
                .verticalScroll(rememberScrollState())
                .padding(start = 16.dp, end = 16.dp, bottom = 24.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            if (isSignUp) {
                OutlinedTextField(
                    value = name,
                    onValueChange = { name = it },
                    label = { Text("Your name") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth(),
                )
            }
            OutlinedTextField(
                value = email,
                onValueChange = { email = it },
                label = { Text("Email address") },
                placeholder = { Text("you@example.com") },
                singleLine = true,
                modifier = Modifier.fillMaxWidth(),
            )
            Button(
                onClick = {
                    val cleanEmail = email.trim().ifBlank { "alex@tolaria.md" }
                    val cleanName = name.trim().ifBlank { cleanEmail.substringBefore('@').replaceFirstChar { it.uppercase() } }
                    viewModel.pushOverlay(ActiveOverlay.AccountVerify(cleanEmail, cleanName, isSignUp))
                },
                shape = RoundedCornerShape(24.dp),
                modifier = Modifier.fillMaxWidth().height(50.dp),
            ) {
                Text("Continue with verification code")
            }
            if (!isSignUp) {
                TextButton(
                    onClick = { viewModel.pushOverlay(ActiveOverlay.AccountRecovery) },
                    modifier = Modifier.fillMaxWidth(),
                ) { Text("Use a recovery key instead") }
            }
        }
    }
}

@Composable
fun AccountVerifyScreen(
    overlay: ActiveOverlay.AccountVerify,
    viewModel: TolariaViewModel,
) {
    val ext = LocalTolariaColors.current
    var code by remember { mutableStateOf("") }

    PrototypeModalHost(onDismiss = { viewModel.popOverlay() }, fullHeight = true) {
        PrototypeChromeBar(title = "Verify email", onBack = { viewModel.popOverlay() })
        Column(
            modifier = Modifier.weight(1f).fillMaxWidth().padding(start = 16.dp, end = 16.dp, bottom = 24.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            Text(
                text = "Enter the 6-digit code sent to ${overlay.email}.",
                style = MaterialTheme.typography.bodyMedium,
                color = ext.textSecondary,
            )
            OutlinedTextField(
                value = code,
                onValueChange = { if (it.length <= 6) code = it.filter(Char::isDigit) },
                label = { Text("6-digit code") },
                placeholder = { Text("482910") },
                singleLine = true,
                modifier = Modifier.fillMaxWidth(),
            )
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                OutlinedButton(onClick = { code = "482910" }) { Text("Fill sample code") }
                TextButton(onClick = { viewModel.showSnackbar("Sent a new code") }) { Text("Resend") }
            }
            Button(
                onClick = {
                    if (code == "000000") {
                        viewModel.pushOverlay(ActiveOverlay.AccountExpired(overlay.email, overlay.name, overlay.isSignUp))
                    } else {
                        viewModel.completeAccountSignIn(overlay.name, overlay.email, method = "code")
                    }
                },
                enabled = code.length == 6,
                shape = RoundedCornerShape(24.dp),
                modifier = Modifier.fillMaxWidth().height(50.dp),
            ) { Text("Verify") }
        }
    }
}

@Composable
fun AccountExpiredScreen(overlay: ActiveOverlay.AccountExpired, viewModel: TolariaViewModel) {
    PrototypeModalHost(onDismiss = { viewModel.popOverlay() }, fullHeight = false) {
        PrototypeChromeBar(title = "Code expired", onClose = { viewModel.popOverlay() })
        Column(
            modifier = Modifier.fillMaxWidth().padding(start = 16.dp, end = 16.dp, bottom = 24.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Text("That verification code has expired. Request a fresh 6-digit code for ${overlay.email}.", style = MaterialTheme.typography.bodyMedium, color = LocalTolariaColors.current.textSecondary)
            Button(
                onClick = {
                    viewModel.popOverlay()
                    viewModel.showSnackbar("Sent a new verification code")
                },
                shape = RoundedCornerShape(24.dp),
                modifier = Modifier.fillMaxWidth().height(48.dp),
            ) { Text("Send new code") }
        }
    }
}

@Composable
fun AccountRecoveryScreen(viewModel: TolariaViewModel) {
    var recoveryKey by remember { mutableStateOf("") }
    PrototypeModalHost(onDismiss = { viewModel.popOverlay() }, fullHeight = false) {
        PrototypeChromeBar(title = "Sign in with recovery key", onBack = { viewModel.popOverlay() })
        Column(
            modifier = Modifier.fillMaxWidth().padding(start = 16.dp, end = 16.dp, bottom = 24.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            OutlinedTextField(
                value = recoveryKey,
                onValueChange = { recoveryKey = it },
                label = { Text("Recovery key") },
                placeholder = { Text("TOL-XXXX-XXXX-XXXX") },
                singleLine = true,
                modifier = Modifier.fillMaxWidth(),
            )
            Button(
                onClick = { viewModel.completeAccountSignIn("Tolaria Member", "member@tolaria.md", method = "recovery") },
                enabled = recoveryKey.trim().length >= 8,
                shape = RoundedCornerShape(24.dp),
                modifier = Modifier.fillMaxWidth().height(48.dp),
            ) { Text("Recover account") }
        }
    }
}

@Composable
fun AccountRecoveryKeyScreen(state: WorkspaceUiState, viewModel: TolariaViewModel) {
    val ext = LocalTolariaColors.current
    val clipboard = LocalClipboardManager.current
    val key = state.account.recoveryKey

    PrototypeModalHost(onDismiss = { viewModel.popOverlay() }, fullHeight = false) {
        PrototypeChromeBar(title = "Recovery key", onBack = { viewModel.popOverlay() })
        Column(
            modifier = Modifier.fillMaxWidth().padding(start = 16.dp, end = 16.dp, bottom = 24.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Text(
                text = "Store this key somewhere safe. You can use it if you ever lose access to your email.",
                style = MaterialTheme.typography.bodyMedium,
                color = ext.textSecondary,
            )
            GroupedCardContainer {
                Text(
                    text = key,
                    style = MaterialTheme.typography.titleMedium.copy(fontFamily = FontFamily.Monospace),
                    color = ext.textHeading,
                    modifier = Modifier.fillMaxWidth().padding(18.dp),
                    textAlign = TextAlign.Center,
                )
            }
            Button(
                onClick = {
                    clipboard.setText(AnnotatedString(key))
                    viewModel.showSnackbar("Copied recovery key")
                },
                shape = RoundedCornerShape(24.dp),
                modifier = Modifier.fillMaxWidth().height(48.dp),
            ) { Text("Copy recovery key") }
        }
    }
}

@Composable
fun AccountReadyScreen(state: WorkspaceUiState, viewModel: TolariaViewModel) {
    PrototypeModalHost(onDismiss = { viewModel.closeAllOverlays() }, fullHeight = false) {
        PrototypeChromeBar(title = "You're signed in", onClose = { viewModel.closeAllOverlays() })
        Column(
            modifier = Modifier.fillMaxWidth().padding(start = 16.dp, end = 16.dp, bottom = 24.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            TolariaEmptyArtBlob(icon = PhosphorIcons.ShieldCheck)
            Text("Welcome, ${state.account.name}", style = MaterialTheme.typography.headlineMedium, color = LocalTolariaColors.current.textHeading)
            Text("Your local vaults remain private on device.", style = MaterialTheme.typography.bodyMedium, color = LocalTolariaColors.current.textSecondary)
            Button(
                onClick = { viewModel.closeAllOverlays() },
                shape = RoundedCornerShape(24.dp),
                modifier = Modifier.fillMaxWidth().height(48.dp),
            ) { Text("Done") }
        }
    }
}

@Composable
fun AccountProfileScreen(state: WorkspaceUiState, viewModel: TolariaViewModel) {
    val ext = LocalTolariaColors.current
    var name by remember(state.account.name) { mutableStateOf(state.account.name) }
    var colorKey by remember(state.account.avatarColor) { mutableStateOf(state.account.avatarColor) }
    val swatches = listOf("blue" to TolariaPalette.Blue500, "jade" to Color(0xFF00755A), "iris" to TolariaPalette.Purple600, "clay" to TolariaPalette.Orange600)

    PrototypeModalHost(onDismiss = { viewModel.popOverlay() }, fullHeight = false) {
        PrototypeChromeBar(title = "Profile", onBack = { viewModel.popOverlay() })
        Column(
            modifier = Modifier.fillMaxWidth().padding(start = 16.dp, end = 16.dp, bottom = 24.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            AccountInitialsAvatar(name = name, colorKey = colorKey, sizeDp = 68)
            OutlinedTextField(
                value = name,
                onValueChange = { name = it },
                label = { Text("Display name") },
                singleLine = true,
                modifier = Modifier.fillMaxWidth(),
            )
            Row(horizontalArrangement = Arrangement.spacedBy(14.dp)) {
                swatches.forEach { (id, color) ->
                    Box(
                        modifier = Modifier
                            .size(38.dp)
                            .clip(CircleShape)
                            .border(if (colorKey == id) 2.5.dp else 0.dp, if (colorKey == id) color else Color.Transparent, CircleShape)
                            .padding(4.dp)
                            .clip(CircleShape)
                            .background(color)
                            .clickable { colorKey = id },
                    )
                }
            }
            Button(
                onClick = {
                    viewModel.updateAccountProfile(name, colorKey)
                    viewModel.popOverlay()
                },
                shape = RoundedCornerShape(24.dp),
                modifier = Modifier.fillMaxWidth().height(48.dp),
            ) { Text("Save profile") }
        }
    }
}

@Composable
fun AccountDevicesScreen(state: WorkspaceUiState, viewModel: TolariaViewModel) {
    PrototypeModalHost(onDismiss = { viewModel.popOverlay() }, fullHeight = true) {
        PrototypeChromeBar(title = "Devices", onBack = { viewModel.popOverlay() })
        Column(
            modifier = Modifier.weight(1f).fillMaxWidth().padding(start = 16.dp, end = 16.dp, bottom = 24.dp),
        ) {
            GroupedCardContainer {
                state.account.devices.forEachIndexed { idx, device ->
                    if (idx > 0) GroupedCardDivider(startIndent = 50.dp)
                    PrototypeChoiceRow(
                        title = device.name,
                        subtitle = device.lastActive,
                        icon = if (device.icon.contains("Tablet", true)) PhosphorIcons.DeviceTablet
                        else if (device.icon.contains("Mobile", true)) PhosphorIcons.DeviceMobile
                        else PhosphorIcons.Desktop,
                        showChevron = true,
                        onClick = { viewModel.pushOverlay(ActiveOverlay.AccountSignOutDevice(device.id)) },
                    )
                }
            }
        }
    }
}

@Composable
fun AccountSignOutDeviceSheet(deviceId: String, state: WorkspaceUiState, viewModel: TolariaViewModel) {
    val ext = LocalTolariaColors.current
    val device = state.account.devices.firstOrNull { it.id == deviceId } ?: return
    PrototypeModalHost(onDismiss = { viewModel.popOverlay() }, fullHeight = false) {
        PrototypeChromeBar(title = "Sign out device?", onClose = { viewModel.popOverlay() })
        Column(
            modifier = Modifier.fillMaxWidth().padding(start = 16.dp, end = 16.dp, bottom = 24.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Text("Sign out ${device.name}? Local notes on that device will not be removed.", style = MaterialTheme.typography.bodyMedium, color = ext.textSecondary)
            Button(
                onClick = { viewModel.signOutAccountDevice(deviceId) },
                colors = ButtonDefaults.buttonColors(containerColor = ext.errorText, contentColor = Color.White),
                shape = RoundedCornerShape(24.dp),
                modifier = Modifier.fillMaxWidth().height(48.dp),
            ) { Text("Sign out device") }
        }
    }
}

@Composable
fun AccountSignOutSheet(viewModel: TolariaViewModel) {
    val ext = LocalTolariaColors.current
    PrototypeModalHost(onDismiss = { viewModel.popOverlay() }, fullHeight = false) {
        PrototypeChromeBar(title = "Sign out?", onClose = { viewModel.popOverlay() })
        Column(
            modifier = Modifier.fillMaxWidth().padding(start = 16.dp, end = 16.dp, bottom = 24.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Text("Your local vaults and Markdown files stay safely on this device.", style = MaterialTheme.typography.bodyMedium, color = ext.textSecondary)
            Button(
                onClick = { viewModel.signOutLocalAccount() },
                colors = ButtonDefaults.buttonColors(containerColor = ext.errorText, contentColor = Color.White),
                shape = RoundedCornerShape(24.dp),
                modifier = Modifier.fillMaxWidth().height(48.dp),
            ) { Text("Sign out") }
        }
    }
}

@Composable
fun AccountDeleteSheet(viewModel: TolariaViewModel) {
    val ext = LocalTolariaColors.current
    var confirmText by remember { mutableStateOf("") }
    PrototypeModalHost(onDismiss = { viewModel.popOverlay() }, fullHeight = false) {
        PrototypeChromeBar(title = "Delete account?", onClose = { viewModel.popOverlay() })
        Column(
            modifier = Modifier.fillMaxWidth().padding(start = 16.dp, end = 16.dp, bottom = 24.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Text("Type DELETE to permanently close your Tolaria account. Your local Markdown vaults stay on this device.", style = MaterialTheme.typography.bodyMedium, color = ext.textSecondary)
            OutlinedTextField(
                value = confirmText,
                onValueChange = { confirmText = it },
                label = { Text("Type DELETE to confirm") },
                singleLine = true,
                modifier = Modifier.fillMaxWidth(),
            )
            Button(
                onClick = { viewModel.deleteLocalAccount() },
                enabled = confirmText.trim().equals("DELETE", ignoreCase = true),
                colors = ButtonDefaults.buttonColors(containerColor = ext.errorText, contentColor = Color.White),
                shape = RoundedCornerShape(24.dp),
                modifier = Modifier.fillMaxWidth().height(48.dp),
            ) { Text("Delete account") }
        }
    }
}

@Composable
fun AccountInitialsAvatar(name: String, colorKey: String, sizeDp: Int) {
    val bg = when (colorKey.lowercase()) {
        "jade" -> Color(0xFF00755A)
        "iris" -> TolariaPalette.Purple600
        "clay" -> TolariaPalette.Orange600
        else -> TolariaPalette.Blue500
    }
    val initials = name.trim().split(Regex("\\s+")).take(2).mapNotNull { it.firstOrNull()?.uppercaseChar() }.joinToString("").ifBlank { "T" }
    Box(
        modifier = Modifier.size(sizeDp.dp).clip(CircleShape).background(bg),
        contentAlignment = Alignment.Center,
    ) {
        Text(
            text = initials,
            fontFamily = InterTightFontFamily,
            fontWeight = FontWeight.Bold,
            fontSize = (sizeDp * 0.38f).sp,
            color = Color.White,
        )
    }
}
