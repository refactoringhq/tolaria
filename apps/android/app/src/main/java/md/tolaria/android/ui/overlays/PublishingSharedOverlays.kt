package md.tolaria.android.ui.overlays

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Icon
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
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import md.tolaria.android.core.markdown.FrontmatterParser
import md.tolaria.android.model.Tone
import md.tolaria.android.state.ActiveOverlay
import md.tolaria.android.state.PublishedLinkState
import md.tolaria.android.state.TolariaViewModel
import md.tolaria.android.state.WorkspaceUiState
import md.tolaria.android.ui.components.EmptyCollectionView
import md.tolaria.android.ui.components.GroupedCardContainer
import md.tolaria.android.ui.components.GroupedCardDivider
import md.tolaria.android.ui.components.PrototypeChoiceRow
import md.tolaria.android.ui.components.PrototypeChromeBar
import md.tolaria.android.ui.components.PrototypeModalHost
import md.tolaria.android.ui.components.PrototypeSegmentRow
import md.tolaria.android.ui.components.SectionHeadingLabel
import md.tolaria.android.ui.theme.InterTightFontFamily
import md.tolaria.android.ui.theme.LocalTolariaColors
import md.tolaria.android.ui.theme.PhosphorIcons
import md.tolaria.android.ui.theme.TerraceSunsetArt

/**
 * Publish a read-only link (`publishing.js`): expiry options, publish/update/revoke, reader preview.
 */
@Composable
fun PublishLinkSheet(noteId: String, state: WorkspaceUiState, viewModel: TolariaViewModel) {
    val ext = LocalTolariaColors.current
    val note = state.snapshot?.noteById(noteId) ?: state.selectedNote ?: return
    val linkState = state.publishedLinks[noteId] ?: PublishedLinkState()
    val clipboard = LocalClipboardManager.current
    val shareUrl = "https://tolaria.md/s/${note.id.take(10)}"

    PrototypeModalHost(onDismiss = { viewModel.popOverlay() }, fullHeight = false) {
        PrototypeChromeBar(title = "Share a link", onBack = { viewModel.popOverlay() })
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .verticalScroll(rememberScrollState())
                .padding(start = 16.dp, end = 16.dp, bottom = 24.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Text(
                text = "Publish a read-only web snapshot of \"${note.title}\". Anyone with the link can read it until it expires.",
                style = MaterialTheme.typography.bodyMedium,
                color = ext.textSecondary,
            )

            SectionHeadingLabel(text = "Expires after", modifier = Modifier.padding(start = 4.dp, top = 2.dp))
            PrototypeSegmentRow(
                options = listOf(
                    3_600L to "1 hour",
                    86_400L to "24 hours",
                    604_800L to "7 days",
                    2_592_000L to "30 days",
                ),
                selected = linkState.durationSeconds,
                onSelect = { viewModel.setPublishDuration(noteId, it) },
            )

            if (linkState.active) {
                GroupedCardContainer {
                    PrototypeChoiceRow(
                        title = shareUrl,
                        subtitle = "Active read-only snapshot",
                        icon = PhosphorIcons.GlobeSimple,
                        iconTint = MaterialTheme.colorScheme.primary,
                        onClick = {
                            clipboard.setText(AnnotatedString(shareUrl))
                            viewModel.showSnackbar("Copied link")
                        },
                    )
                    GroupedCardDivider(startIndent = 50.dp)
                    PrototypeChoiceRow(
                        title = "Preview as reader",
                        icon = PhosphorIcons.BookOpen,
                        showChevron = true,
                        onClick = { viewModel.pushOverlay(ActiveOverlay.ReaderPreview(noteId)) },
                    )
                }

                Button(
                    onClick = { viewModel.createOrUpdatePublishedLink(noteId) },
                    shape = RoundedCornerShape(24.dp),
                    modifier = Modifier.fillMaxWidth().height(48.dp),
                ) { Text("Update snapshot") }

                TextButton(
                    onClick = { viewModel.pushOverlay(ActiveOverlay.RevokeLinkConfirm(noteId)) },
                    modifier = Modifier.fillMaxWidth(),
                ) { Text("Stop sharing link", color = ext.errorText) }
            } else {
                Button(
                    onClick = { viewModel.createOrUpdatePublishedLink(noteId) },
                    shape = RoundedCornerShape(24.dp),
                    modifier = Modifier.fillMaxWidth().height(50.dp),
                ) { Text("Create link") }
            }
        }
    }
}

@Composable
fun ReaderPreviewSheet(noteId: String, state: WorkspaceUiState, viewModel: TolariaViewModel) {
    val ext = LocalTolariaColors.current
    val note = state.snapshot?.noteById(noteId) ?: state.selectedNote ?: return
    val published = state.publishedLinks[noteId]
    val title = published?.snapshotTitle?.ifBlank { note.title } ?: note.title
    val body = published?.snapshotBodyMarkdown?.ifBlank { FrontmatterParser.parse(note.rawContent.orEmpty()).body }
        ?: FrontmatterParser.parse(note.rawContent.orEmpty()).body

    PrototypeModalHost(onDismiss = { viewModel.popOverlay() }, fullHeight = true, containerColor = ext.tile) {
        PrototypeChromeBar(title = "Reader preview", onBack = { viewModel.popOverlay() })
        Column(
            modifier = Modifier
                .weight(1f)
                .fillMaxWidth()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 22.dp, vertical = 12.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Surface(shape = RoundedCornerShape(10.dp), color = MaterialTheme.colorScheme.primaryContainer) {
                Text(
                    text = "Shared via Tolaria · Read-only",
                    style = MaterialTheme.typography.labelMedium,
                    color = MaterialTheme.colorScheme.onPrimaryContainer,
                    modifier = Modifier.padding(horizontal = 10.dp, vertical = 5.dp),
                )
            }
            Text(title, fontFamily = InterTightFontFamily, fontWeight = FontWeight.Bold, fontSize = 30.sp, color = ext.textHeading)
            Text(body, style = MaterialTheme.typography.bodyLarge, color = ext.textHeading)
        }
    }
}

@Composable
fun RevokeLinkConfirmSheet(noteId: String, viewModel: TolariaViewModel) {
    val ext = LocalTolariaColors.current
    PrototypeModalHost(onDismiss = { viewModel.popOverlay() }, fullHeight = false) {
        PrototypeChromeBar(title = "Stop sharing link?", onClose = { viewModel.popOverlay() })
        Column(
            modifier = Modifier.fillMaxWidth().padding(start = 16.dp, end = 16.dp, bottom = 24.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Text("Anyone opening the existing URL will immediately see that the link is no longer available.", style = MaterialTheme.typography.bodyMedium, color = ext.textSecondary)
            Button(
                onClick = { viewModel.revokePublishedLink(noteId) },
                colors = ButtonDefaults.buttonColors(containerColor = ext.errorText, contentColor = Color.White),
                shape = RoundedCornerShape(24.dp),
                modifier = Modifier.fillMaxWidth().height(48.dp),
            ) { Text("Stop sharing") }
        }
    }
}

/**
 * "Shared with me" guest hub + Invitation + Guest Note with TerraceSunsetArt + Access Removed / Ask Access / Leave Confirm.
 */
@Composable
fun SharedWithMeSheet(state: WorkspaceUiState, viewModel: TolariaViewModel) {
    val ext = LocalTolariaColors.current
    val inviteStatus = state.sharedInviteStatus

    PrototypeModalHost(onDismiss = { viewModel.popOverlay() }, fullHeight = true) {
        PrototypeChromeBar(title = "Shared with me", onBack = { viewModel.popOverlay() })
        Column(
            modifier = Modifier
                .weight(1f)
                .fillMaxWidth()
                .verticalScroll(rememberScrollState())
                .padding(start = 16.dp, end = 16.dp, bottom = 24.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            when (inviteStatus) {
                "left" -> {
                    EmptyCollectionView(
                        icon = PhosphorIcons.Users,
                        title = "Nothing shared with you",
                        subtitle = "Notes and invitations people share with your Tolaria account appear here.",
                    )
                }
                "pending" -> {
                    SectionHeadingLabel(text = "Invitations")
                    GroupedCardContainer {
                        PrototypeChoiceRow(
                            title = "Summer rooftop dinner",
                            subtitle = "Marco Conti invited you to read",
                            icon = PhosphorIcons.Envelope,
                            iconTint = ext.toneInk(Tone.ORANGE),
                            showChevron = true,
                            onClick = { viewModel.pushOverlay(ActiveOverlay.SharedInvitation) },
                        )
                    }
                }
                "accepted" -> {
                    SectionHeadingLabel(text = "Notes")
                    GroupedCardContainer {
                        PrototypeChoiceRow(
                            title = "Summer rooftop dinner",
                            subtitle = "Shared by Marco Conti · Read-only",
                            icon = PhosphorIcons.BookOpen,
                            iconTint = ext.toneInk(Tone.GREEN),
                            showChevron = true,
                            onClick = { viewModel.pushOverlay(ActiveOverlay.SharedGuestNote) },
                        )
                    }
                }
                else -> {
                    GroupedCardContainer {
                        PrototypeChoiceRow(
                            title = "Summer rooftop dinner",
                            subtitle = "Access removed by owner",
                            icon = PhosphorIcons.Lock,
                            iconTint = ext.textFaint,
                            showChevron = true,
                            onClick = { viewModel.pushOverlay(ActiveOverlay.SharedAccessRemoved) },
                        )
                    }
                }
            }
        }
    }
}

@Composable
fun SharedInvitationSheet(viewModel: TolariaViewModel) {
    val ext = LocalTolariaColors.current
    PrototypeModalHost(onDismiss = { viewModel.popOverlay() }, fullHeight = false) {
        PrototypeChromeBar(title = "Invitation", onBack = { viewModel.popOverlay() })
        Column(
            modifier = Modifier.fillMaxWidth().padding(start = 16.dp, end = 16.dp, bottom = 24.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Box(contentAlignment = Alignment.BottomEnd) {
                AccountInitialsAvatar(name = "Marco Conti", colorKey = "clay", sizeDp = 64)
                Surface(shape = CircleShape, color = ext.accentA, modifier = Modifier.size(26.dp)) {
                    Box(contentAlignment = Alignment.Center) {
                        Icon(PhosphorIcons.EnvelopeOpen, contentDescription = null, tint = ext.toneInk(Tone.ORANGE), modifier = Modifier.size(14.dp))
                    }
                }
            }
            Text("Summer rooftop dinner", style = MaterialTheme.typography.titleLarge, color = ext.textHeading)
            Text("Marco Conti shared a read-only note with you.", style = MaterialTheme.typography.bodyMedium, color = ext.textSecondary)
            Button(
                onClick = {
                    viewModel.setSharedInviteStatus("accepted", "Invitation accepted")
                    viewModel.popOverlay()
                    viewModel.pushOverlay(ActiveOverlay.SharedGuestNote)
                },
                shape = RoundedCornerShape(24.dp),
                modifier = Modifier.fillMaxWidth().height(48.dp),
            ) { Text("Accept & open") }
            OutlinedButton(
                onClick = {
                    viewModel.setSharedInviteStatus("left", "Declined invitation")
                    viewModel.popOverlay()
                },
                shape = RoundedCornerShape(24.dp),
                modifier = Modifier.fillMaxWidth().height(48.dp),
            ) { Text("Decline") }
        }
    }
}

@Composable
fun SharedGuestNoteSheet(viewModel: TolariaViewModel) {
    val ext = LocalTolariaColors.current
    PrototypeModalHost(onDismiss = { viewModel.popOverlay() }, fullHeight = true, containerColor = ext.tile) {
        PrototypeChromeBar(
            title = "Shared note",
            onBack = { viewModel.popOverlay() },
            trailing = {
                TextButton(onClick = { viewModel.pushOverlay(ActiveOverlay.SharedLeaveConfirm) }) { Text("Leave") }
            },
        )
        Column(
            modifier = Modifier
                .weight(1f)
                .fillMaxWidth()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 20.dp, vertical = 8.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            TerraceSunsetArt(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(176.dp)
                    .clip(RoundedCornerShape(18.dp)),
            )
            Text(
                text = "Summer rooftop dinner",
                fontFamily = InterTightFontFamily,
                fontWeight = FontWeight.Bold,
                fontSize = 30.sp,
                color = ext.textHeading,
            )
            Text(
                text = "Shared by Marco Conti · Read-only",
                style = MaterialTheme.typography.labelLarge,
                color = ext.textSecondary,
            )
            Text(
                text = "Saturday at 19:30 on the top terrace. Bring a light jacket for after sunset.\n\nMenu:\n• Burrata with roasted figs\n• Lemon tagliolini\n• Peach galette and espresso",
                style = MaterialTheme.typography.bodyLarge.copy(lineHeight = 25.sp),
                color = ext.textHeading,
            )
        }
    }
}

@Composable
fun SharedAccessRemovedSheet(viewModel: TolariaViewModel) {
    val ext = LocalTolariaColors.current
    PrototypeModalHost(onDismiss = { viewModel.popOverlay() }, fullHeight = false) {
        PrototypeChromeBar(title = "Access removed", onClose = { viewModel.popOverlay() })
        Column(
            modifier = Modifier.fillMaxWidth().padding(start = 16.dp, end = 16.dp, bottom = 24.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Text("The owner removed access to this shared note.", style = MaterialTheme.typography.bodyMedium, color = ext.textSecondary)
            Button(
                onClick = { viewModel.pushOverlay(ActiveOverlay.SharedAskAccess) },
                shape = RoundedCornerShape(24.dp),
                modifier = Modifier.fillMaxWidth().height(48.dp),
            ) { Text("Ask for access") }
        }
    }
}

@Composable
fun SharedAskAccessSheet(viewModel: TolariaViewModel) {
    var note by remember { mutableStateOf("") }
    PrototypeModalHost(onDismiss = { viewModel.popOverlay() }, fullHeight = false) {
        PrototypeChromeBar(title = "Ask for access", onBack = { viewModel.popOverlay() })
        Column(
            modifier = Modifier.fillMaxWidth().padding(start = 16.dp, end = 16.dp, bottom = 24.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            OutlinedTextField(value = note, onValueChange = { note = it }, label = { Text("Optional message") }, modifier = Modifier.fillMaxWidth())
            Button(
                onClick = {
                    viewModel.showSnackbar("Access request sent")
                    viewModel.popOverlay()
                    viewModel.popOverlay()
                },
                shape = RoundedCornerShape(24.dp),
                modifier = Modifier.fillMaxWidth().height(48.dp),
            ) { Text("Send request") }
        }
    }
}

@Composable
fun SharedLeaveConfirmSheet(viewModel: TolariaViewModel) {
    val ext = LocalTolariaColors.current
    PrototypeModalHost(onDismiss = { viewModel.popOverlay() }, fullHeight = false) {
        PrototypeChromeBar(title = "Leave shared note?", onClose = { viewModel.popOverlay() })
        Column(
            modifier = Modifier.fillMaxWidth().padding(start = 16.dp, end = 16.dp, bottom = 24.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Text("This removes the note from your Shared with me list.", style = MaterialTheme.typography.bodyMedium, color = ext.textSecondary)
            Button(
                onClick = {
                    viewModel.setSharedInviteStatus("left", "Removed from Shared with me")
                    viewModel.popOverlay()
                    viewModel.popOverlay()
                },
                colors = ButtonDefaults.buttonColors(containerColor = ext.errorText, contentColor = Color.White),
                shape = RoundedCornerShape(24.dp),
                modifier = Modifier.fillMaxWidth().height(48.dp),
            ) { Text("Leave") }
        }
    }
}
