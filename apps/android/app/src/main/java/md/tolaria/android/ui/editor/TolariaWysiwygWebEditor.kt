package md.tolaria.android.ui.editor

import android.annotation.SuppressLint
import android.graphics.Color as AndroidColor
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.view.ViewGroup
import android.webkit.JavascriptInterface
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.viewinterop.AndroidView
import kotlinx.serialization.Serializable
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import md.tolaria.android.core.markdown.FormatAction
import md.tolaria.android.core.storage.AttachmentManager
import md.tolaria.android.core.storage.SafeAtomicFileStore
import md.tolaria.android.model.EditorFontChoice
import md.tolaria.android.ui.theme.LocalTolariaColors
import java.io.ByteArrayInputStream
import java.io.File
import java.io.FileInputStream
import java.net.URLDecoder

private const val VIRTUAL_HOST = "tolaria.local"
private const val EDITOR_URL = "https://$VIRTUAL_HOST/assets/wysiwyg-editor.html"
private const val VAULT_BASE_URL = "https://$VIRTUAL_HOST/vault/"

@Serializable
data class WysiwygActiveState(
    val bold: Boolean = false,
    val italic: Boolean = false,
    val strike: Boolean = false,
    val code: Boolean = false,
    val highlight: Boolean = false,
    val h1: Boolean = false,
    val h2: Boolean = false,
    val h3: Boolean = false,
    val h4: Boolean = false,
    val h5: Boolean = false,
    val h6: Boolean = false,
    val bulletList: Boolean = false,
    val orderedList: Boolean = false,
    val taskList: Boolean = false,
    val blockquote: Boolean = false,
    val codeBlock: Boolean = false,
    val table: Boolean = false,
    val link: Boolean = false,
    val canUndo: Boolean = false,
    val canRedo: Boolean = false,
) {
    fun isFormatActive(action: FormatAction): Boolean = when (action) {
        FormatAction.BOLD -> bold
        FormatAction.ITALIC -> italic
        FormatAction.STRIKE -> strike
        FormatAction.CODE -> code
        FormatAction.HIGHLIGHT -> highlight
        FormatAction.HEADING1 -> h1
        FormatAction.HEADING2 -> h2
        FormatAction.HEADING3 -> h3
        FormatAction.HEADING4 -> h4
        FormatAction.HEADING5 -> h5
        FormatAction.HEADING6 -> h6
        FormatAction.BULLET_LIST -> bulletList
        FormatAction.ORDERED_LIST -> orderedList
        FormatAction.TASK_LIST -> taskList
        FormatAction.QUOTE -> blockquote
        FormatAction.CODE_BLOCK -> codeBlock
        FormatAction.TABLE -> table
        FormatAction.LINK -> link
        else -> false
    }
}

@Serializable
data class WysiwygInlineTrigger(
    val kind: String = "",
    val query: String = "",
    val replaceChars: Int = 0,
)

@Serializable
private data class WysiwygThemePayload(
    val bg: String,
    val text: String,
    val heading: String,
    val muted: String,
    val faint: String,
    val primary: String,
    val primarySoft: String,
    val border: String,
    val well: String,
    val codeBg: String,
    val codeFg: String,
    val fontFamily: String,
    val fontSizeSp: Int,
    val wide: Boolean,
    val dark: Boolean,
)

@Stable
class TolariaWysiwygController {
    internal var webView: WebView? = null
    var isReady by mutableStateOf(false)
        internal set
    var activeState by mutableStateOf(WysiwygActiveState())
        internal set
    var inlineTrigger by mutableStateOf<WysiwygInlineTrigger?>(null)
        internal set
    var findMatchCount by mutableStateOf(0)
        internal set
    var findActiveIndex by mutableStateOf(0)
        internal set

    private val pendingScripts = mutableListOf<String>()

    internal fun markReady() {
        isReady = true
        val view = webView ?: return
        val toRun = pendingScripts.toList()
        pendingScripts.clear()
        toRun.forEach { view.evaluateJavascript(it, null) }
    }

    internal fun evalJs(script: String) {
        val view = webView
        if (view != null && isReady) {
            view.evaluateJavascript(script, null)
        } else {
            pendingScripts.add(script)
        }
    }

    fun execCommand(action: FormatAction, payload: Map<String, String> = emptyMap()) {
        val payloadArg = if (payload.isEmpty()) "undefined" else jsQuote(Json.encodeToString(payload))
        evalJs("window.tolariaEditor && window.tolariaEditor.execCommand(${jsQuote(action.name)}, $payloadArg);")
    }

    fun undo() {
        evalJs("window.tolariaEditor && window.tolariaEditor.execCommand('UNDO');")
    }

    fun redo() {
        evalJs("window.tolariaEditor && window.tolariaEditor.execCommand('REDO');")
    }

    fun applyInlineCompletion(replaceChars: Int, kind: String, label: String, insertValue: String) {
        inlineTrigger = null
        evalJs(
            "window.tolariaEditor && window.tolariaEditor.applyInlineCompletion($replaceChars, ${jsQuote(kind)}, ${jsQuote(label)}, ${jsQuote(insertValue)});",
        )
    }

    fun applySlashCommand(replaceChars: Int, action: FormatAction) {
        inlineTrigger = null
        evalJs(
            "window.tolariaEditor && window.tolariaEditor.applySlashCommand($replaceChars, ${jsQuote(action.name)});",
        )
    }

    fun setFind(query: String, caseSensitive: Boolean, regex: Boolean, activeIndex: Int) {
        evalJs(
            "window.tolariaEditor && window.tolariaEditor.setFind(${jsQuote(query)}, $caseSensitive, $regex, $activeIndex);",
        )
    }

    fun replaceActiveFind(replacement: String) {
        evalJs("window.tolariaEditor && window.tolariaEditor.replaceActiveFind(${jsQuote(replacement)});")
    }

    fun replaceAllFind(replacement: String) {
        evalJs("window.tolariaEditor && window.tolariaEditor.replaceAllFind(${jsQuote(replacement)});")
    }

    fun focus() {
        evalJs("window.tolariaEditor && window.tolariaEditor.focus();")
    }

    fun blur() {
        evalJs("window.tolariaEditor && window.tolariaEditor.blur();")
    }

    internal fun setDocument(noteId: String, markdownBody: String, editable: Boolean) {
        evalJs(
            "window.tolariaEditor && window.tolariaEditor.setDocument(${jsQuote(noteId)}, ${jsQuote(markdownBody)}, $editable, ${jsQuote(VAULT_BASE_URL)});",
        )
    }

    internal fun setEditable(editable: Boolean) {
        evalJs("window.tolariaEditor && window.tolariaEditor.setEditable($editable);")
    }

    internal fun setTheme(themeJson: String) {
        evalJs("window.tolariaEditor && window.tolariaEditor.setTheme(${jsQuote(themeJson)});")
    }

    internal fun detach() {
        webView = null
        isReady = false
        pendingScripts.clear()
    }
}

fun isWysiwygWebViewSupported(): Boolean =
    !Build.FINGERPRINT.equals("robolectric", ignoreCase = true)

/**
 * Real offline TipTap 3 / ProseMirror WYSIWYG Markdown editor matching Tolaria Desktop,
 * embedded inside Android WebView with secure virtual asset & vault image loading and
 * bidirectional Kotlin bridge.
 */
@SuppressLint("SetJavaScriptEnabled")
@Composable
fun TolariaWysiwygWebEditor(
    noteId: String,
    markdownBody: String,
    noteFolderPath: String,
    vaultRoot: File?,
    editable: Boolean,
    fontChoice: EditorFontChoice,
    fontSizeSp: Int,
    wideWidth: Boolean,
    controller: TolariaWysiwygController,
    onBodyMarkdownChanged: (String) -> Unit,
    onFocusChanged: (Boolean) -> Unit,
    onWikilinkClicked: (String) -> Unit,
    onExternalLinkClicked: (String) -> Unit,
    onScrollChanged: (Int) -> Unit,
    modifier: Modifier = Modifier,
) {
    val ext = LocalTolariaColors.current
    val colorScheme = MaterialTheme.colorScheme
    val mainHandler = remember { Handler(Looper.getMainLooper()) }
    val json = remember { Json { ignoreUnknownKeys = true } }

    val latestNoteId by rememberUpdatedState(noteId)
    val latestFolder by rememberUpdatedState(noteFolderPath)
    val latestVaultRoot by rememberUpdatedState(vaultRoot)
    val latestOnChanged by rememberUpdatedState(onBodyMarkdownChanged)
    val latestOnFocus by rememberUpdatedState(onFocusChanged)
    val latestOnWiki by rememberUpdatedState(onWikilinkClicked)
    val latestOnUrl by rememberUpdatedState(onExternalLinkClicked)
    val latestOnScroll by rememberUpdatedState(onScrollChanged)

    // Tracks last body emitted from JS so we never bounce-reload the user's own typing
    val lastJsEmittedBody = remember { mutableStateOf<Pair<String, String>?>(null) }

    val themeJson = remember(ext, colorScheme, fontChoice, fontSizeSp, wideWidth) {
        val fontCss = when (fontChoice) {
            EditorFontChoice.SERIF -> "Georgia, \"Noto Serif\", \"Times New Roman\", serif"
            EditorFontChoice.SYSTEM -> "Inter, Roboto, \"Noto Sans\", -apple-system, sans-serif"
        }
        json.encodeToString(
            WysiwygThemePayload(
                bg = ext.tile.toHexRgb(),
                text = colorScheme.onSurface.toHexRgb(),
                heading = ext.textHeading.toHexRgb(),
                muted = ext.textSecondary.toHexRgb(),
                faint = ext.textFaint.toHexRgb(),
                primary = colorScheme.primary.toHexRgb(),
                primarySoft = colorScheme.primaryContainer.toHexRgb(),
                border = ext.line.toHexRgb(),
                well = ext.well.toHexRgb(),
                codeBg = ext.syntaxCodeBg.toHexRgb(),
                codeFg = ext.syntaxCode.toHexRgb(),
                fontFamily = fontCss,
                fontSizeSp = fontSizeSp,
                wide = wideWidth,
                dark = ext.dark,
            ),
        )
    }

    val bridge = remember(controller) {
        object {
            @JavascriptInterface
            fun onReady() {
                mainHandler.post {
                    controller.markReady()
                }
            }

            @JavascriptInterface
            fun onMarkdownChanged(emittedNoteId: String, markdown: String, activeStateJson: String) {
                mainHandler.post {
                    if (emittedNoteId != latestNoteId) return@post
                    lastJsEmittedBody.value = emittedNoteId to markdown
                    runCatching { json.decodeFromString<WysiwygActiveState>(activeStateJson) }
                        .getOrNull()?.let { controller.activeState = it }
                    latestOnChanged(markdown)
                }
            }

            @JavascriptInterface
            fun onSelectionChanged(activeStateJson: String, inlineTriggerJson: String) {
                mainHandler.post {
                    runCatching { json.decodeFromString<WysiwygActiveState>(activeStateJson) }
                        .getOrNull()?.let { controller.activeState = it }
                    controller.inlineTrigger = if (inlineTriggerJson.isBlank()) {
                        null
                    } else {
                        runCatching { json.decodeFromString<WysiwygInlineTrigger>(inlineTriggerJson) }.getOrNull()
                    }
                }
            }

            @JavascriptInterface
            fun onFocusChanged(focused: Boolean) {
                mainHandler.post { latestOnFocus(focused) }
            }

            @JavascriptInterface
            fun onWikilinkClicked(target: String) {
                mainHandler.post { latestOnWiki(target) }
            }

            @JavascriptInterface
            fun onExternalLinkClicked(url: String) {
                mainHandler.post { latestOnUrl(url) }
            }

            @JavascriptInterface
            fun onScrollChanged(scrollY: Int) {
                mainHandler.post { latestOnScroll(scrollY) }
            }

            @JavascriptInterface
            fun onFindResult(count: Int, activeIndex: Int) {
                mainHandler.post {
                    controller.findMatchCount = count
                    controller.findActiveIndex = activeIndex
                }
            }
        }
    }

    LaunchedEffect(controller.isReady, themeJson) {
        if (controller.isReady) controller.setTheme(themeJson)
    }

    LaunchedEffect(controller.isReady, noteId, markdownBody, editable) {
        if (!controller.isReady) return@LaunchedEffect
        val emitted = lastJsEmittedBody.value
        val normalizedBody = markdownBody.replace("\r\n", "\n").trimEnd()
        if (emitted != null && emitted.first == noteId && emitted.second == normalizedBody) {
            controller.setEditable(editable)
            return@LaunchedEffect
        }
        controller.setDocument(noteId, markdownBody, editable)
    }

    DisposableEffect(controller) {
        onDispose {
            controller.webView?.destroy()
            controller.detach()
        }
    }

    val tileArgb = ext.tile.toArgb()

    AndroidView(
        modifier = modifier.fillMaxSize(),
        factory = { ctx ->
            WebView(ctx).apply {
                layoutParams = ViewGroup.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT,
                    ViewGroup.LayoutParams.MATCH_PARENT,
                )
                setBackgroundColor(tileArgb)
                isVerticalScrollBarEnabled = true
                isHorizontalScrollBarEnabled = false
                overScrollMode = WebView.OVER_SCROLL_IF_CONTENT_SCROLLS

                settings.javaScriptEnabled = true
                settings.domStorageEnabled = true
                settings.allowFileAccess = false
                settings.allowContentAccess = false
                settings.builtInZoomControls = false
                settings.displayZoomControls = false
                settings.textZoom = 100

                addJavascriptInterface(bridge, "TolariaBridge")

                webViewClient = object : WebViewClient() {
                    override fun shouldInterceptRequest(
                        view: WebView?,
                        request: WebResourceRequest?,
                    ): WebResourceResponse? {
                        val uri: Uri = request?.url ?: return null
                        if (!uri.host.equals(VIRTUAL_HOST, ignoreCase = true)) return null
                        val path = uri.encodedPath.orEmpty()
                        return when {
                            path == "/assets/wysiwyg-editor.html" -> {
                                runCatching {
                                    WebResourceResponse(
                                        "text/html",
                                        "UTF-8",
                                        ctx.assets.open("wysiwyg-editor.html"),
                                    )
                                }.getOrNull()
                            }
                            path.startsWith("/fonts/") -> {
                                val fontRes = when (path.removePrefix("/fonts/")) {
                                    "inter-regular.ttf" -> md.tolaria.android.R.font.inter_regular
                                    "inter-medium.ttf" -> md.tolaria.android.R.font.inter_medium
                                    "inter-semibold.ttf" -> md.tolaria.android.R.font.inter_semibold
                                    "inter-bold.ttf" -> md.tolaria.android.R.font.inter_bold
                                    "inter-tight-semibold.ttf" -> md.tolaria.android.R.font.inter_tight_semibold
                                    "inter-tight-bold.ttf" -> md.tolaria.android.R.font.inter_tight_bold
                                    else -> 0
                                }
                                if (fontRes == 0) empty404()
                                else runCatching {
                                    WebResourceResponse("font/ttf", null, ctx.resources.openRawResource(fontRes))
                                }.getOrElse { empty404() }
                            }
                            path.startsWith("/vault/") -> {
                                val root = latestVaultRoot ?: return empty404()
                                val relEncoded = path.removePrefix("/vault/")
                                val relDecoded = runCatching { URLDecoder.decode(relEncoded, "UTF-8") }.getOrDefault(relEncoded)
                                val file = AttachmentManager.resolveLocalAttachment(root, relDecoded, latestFolder)
                                    ?: runCatching { SafeAtomicFileStore.resolveSafeFile(root, relDecoded) }.getOrNull()?.takeIf { it.isFile }
                                if (file == null || !file.isFile) return empty404()
                                runCatching {
                                    WebResourceResponse(mimeTypeForFile(file.name), null, FileInputStream(file))
                                }.getOrElse { empty404() }
                            }
                            else -> empty404()
                        }
                    }

                    override fun shouldOverrideUrlLoading(view: WebView?, request: WebResourceRequest?): Boolean {
                        val url = request?.url?.toString() ?: return false
                        if (url.startsWith("https://$VIRTUAL_HOST/")) return false
                        if (url.startsWith("tolaria://wikilink/")) {
                            val target = runCatching {
                                URLDecoder.decode(url.removePrefix("tolaria://wikilink/"), "UTF-8")
                            }.getOrDefault("")
                            if (target.isNotBlank()) mainHandler.post { latestOnWiki(target) }
                            return true
                        }
                        mainHandler.post { latestOnUrl(url) }
                        return true
                    }
                }

                controller.webView = this
                loadUrl(EDITOR_URL)
            }
        },
        update = { wv ->
            wv.setBackgroundColor(tileArgb)
        },
    )
}

private fun empty404(): WebResourceResponse =
    WebResourceResponse("text/plain", "UTF-8", 404, "Not Found", emptyMap(), ByteArrayInputStream(ByteArray(0)))

private fun mimeTypeForFile(filename: String): String = when (filename.substringAfterLast('.', "").lowercase()) {
    "png" -> "image/png"
    "jpg", "jpeg" -> "image/jpeg"
    "webp" -> "image/webp"
    "gif" -> "image/gif"
    "svg" -> "image/svg+xml"
    "avif" -> "image/avif"
    else -> "application/octet-stream"
}

private fun Color.toHexRgb(): String {
    val argb = toArgb()
    val r = AndroidColor.red(argb)
    val g = AndroidColor.green(argb)
    val b = AndroidColor.blue(argb)
    return String.format("#%02X%02X%02X", r, g, b)
}

private fun jsQuote(value: String): String = Json.encodeToString(value)
