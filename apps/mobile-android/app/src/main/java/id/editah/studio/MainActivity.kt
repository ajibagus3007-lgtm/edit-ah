package id.editah.studio

import android.annotation.SuppressLint
import android.app.Activity
import android.content.Intent
import android.content.SharedPreferences
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.media.MediaMetadataRetriever
import android.net.Uri
import android.os.Bundle
import android.provider.OpenableColumns
import android.text.InputType
import android.view.Gravity
import android.view.View
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Button
import android.widget.EditText
import android.widget.FrameLayout
import android.widget.HorizontalScrollView
import android.widget.LinearLayout
import android.widget.ProgressBar
import android.widget.ScrollView
import android.widget.TextView
import android.widget.Toast
import androidx.activity.result.contract.ActivityResultContracts
import androidx.annotation.OptIn
import androidx.appcompat.app.AlertDialog
import androidx.appcompat.app.AppCompatActivity
import androidx.media3.common.MediaItem
import androidx.media3.common.Player
import androidx.media3.common.util.UnstableApi
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.ui.PlayerView
import java.io.File

@OptIn(UnstableApi::class)
class MainActivity : AppCompatActivity() {
    companion object {
        private const val PREFS_NAME = "editah_prefs"
        private const val KEY_SERVER_URL = "server_url"
        private const val PROJECT_FILE_NAME = "editah_mobile_project.json"
        private const val FILE_CHOOSER_REQUEST = 1001
    }

    private val colObsidian = Color.parseColor("#111318")
    private val colSurface = Color.parseColor("#181C23")
    private val colBorder = Color.parseColor("#272C36")
    private val colTangerine = Color.parseColor("#FF6B1A")
    private val colCream = Color.parseColor("#FFFDF9")
    private val colMuted = Color.parseColor("#A1A1AA")
    private val colAmber = Color.parseColor("#FFB703")

    private lateinit var prefs: SharedPreferences
    private lateinit var exporter: OfflineExporter
    private val history = TimelineHistory()
    private var exoPlayer: ExoPlayer? = null

    private lateinit var offlineModeBtn: Button
    private lateinit var lanModeBtn: Button
    private lateinit var offlineContainer: View
    private lateinit var lanContainer: View

    private lateinit var playerView: PlayerView
    private lateinit var overlayPreview: TextView
    private lateinit var statusLine: TextView
    private lateinit var clipStrip: LinearLayout
    private lateinit var exportProgress: ProgressBar
    private lateinit var exportBtn: Button
    private lateinit var cancelExportBtn: Button
    private lateinit var saveGalleryBtn: Button
    private lateinit var resToggleBtn: Button
    private var lastExportedFile: File? = null

    // LAN Companion views
    private lateinit var webView: WebView
    private lateinit var lanConnectBox: LinearLayout
    private lateinit var lanUrlInput: EditText
    private lateinit var lanStatusText: TextView
    private var filePathCallback: ValueCallback<Array<Uri>>? = null

    private val videoPicker = registerForActivityResult(
        ActivityResultContracts.OpenDocument()
    ) { uri: Uri? ->
        if (uri != null) {
            handlePickedVideo(uri)
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        prefs = getSharedPreferences(PREFS_NAME, MODE_PRIVATE)
        exporter = OfflineExporter(this)

        restoreProjectState()

        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(colObsidian)
        }

        root.addView(buildTopBar())

        offlineContainer = buildOfflineEditorView()
        lanContainer = buildLanCompanionView()
        lanContainer.visibility = View.GONE

        root.addView(
            offlineContainer,
            LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, 0, 1f)
        )
        root.addView(
            lanContainer,
            LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, 0, 1f)
        )

        setContentView(root)

        val caps = DeviceCapabilityProbe.probe(this)
        statusLine.text = caps.toDisplaySummary()
        initPlayer()
        rebuildTimelineUi()
        syncPlayerToTimeline()
    }

    private fun buildTopBar(): LinearLayout {
        val bar = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setBackgroundColor(colSurface)
            setPadding(dp(12), dp(10), dp(12), dp(10))
        }

        val brand = TextView(this).apply {
            text = "EditAh!"
            setTextColor(colTangerine)
            textSize = 18f
            setTypeface(null, Typeface.BOLD)
        }
        bar.addView(
            brand,
            LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f)
        )

        offlineModeBtn = makePillButton(getString(R.string.mode_offline), true)
        offlineModeBtn.setOnClickListener { switchMode(offline = true) }
        bar.addView(offlineModeBtn)

        val spacer = View(this)
        bar.addView(spacer, LinearLayout.LayoutParams(dp(6), 1))

        lanModeBtn = makePillButton(getString(R.string.mode_lan), false)
        lanModeBtn.setOnClickListener { switchMode(offline = false) }
        bar.addView(lanModeBtn)

        return bar
    }

    private fun buildOfflineEditorView(): View {
        val scroll = ScrollView(this).apply {
            isFillViewport = true
            setBackgroundColor(colObsidian)
        }
        val body = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(12), dp(10), dp(12), dp(20))
        }

        // Hardware capability readout
        statusLine = TextView(this).apply {
            setTextColor(colMuted)
            textSize = 11f
            gravity = Gravity.CENTER
            setPadding(dp(8), dp(4), dp(8), dp(8))
        }
        body.addView(statusLine)

        // Preview frame with live title/caption overlay
        val previewFrame = FrameLayout(this).apply {
            background = roundedBox(Color.BLACK, 14, colBorder)
        }
        playerView = PlayerView(this).apply {
            useController = false
            setBackgroundColor(Color.BLACK)
        }
        previewFrame.addView(
            playerView,
            FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT
            )
        )

        overlayPreview = TextView(this).apply {
            setTextColor(colCream)
            textSize = 14f
            setTypeface(null, Typeface.BOLD)
            gravity = Gravity.CENTER
            background = roundedBox(Color.argb(215, 17, 19, 24), 10, colTangerine)
            setPadding(dp(12), dp(6), dp(12), dp(6))
            visibility = View.GONE
        }
        val ovLp = FrameLayout.LayoutParams(
            FrameLayout.LayoutParams.WRAP_CONTENT,
            FrameLayout.LayoutParams.WRAP_CONTENT
        ).apply {
            gravity = Gravity.BOTTOM or Gravity.CENTER_HORIZONTAL
            bottomMargin = dp(20)
        }
        previewFrame.addView(overlayPreview, ovLp)

        body.addView(
            previewFrame,
            LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, dp(250))
        )

        // Horizontal clip strip
        val stripLabel = TextView(this).apply {
            text = "Timeline Klip (ketuk untuk memilih)"
            setTextColor(colMuted)
            textSize = 11f
            setPadding(0, dp(10), 0, dp(4))
        }
        body.addView(stripLabel)

        val clipScroll = HorizontalScrollView(this).apply {
            isHorizontalScrollBarEnabled = false
        }
        clipStrip = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            minimumHeight = dp(52)
        }
        clipScroll.addView(clipStrip)
        body.addView(
            clipScroll,
            LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                LinearLayout.LayoutParams.WRAP_CONTENT
            )
        )

        // Row 1: Import, Play/Pause, Undo, Redo
        val row1 = makeButtonRow()
        row1.addView(makeActionButton("+ Video", primary = true) {
            videoPicker.launch(arrayOf("video/*"))
        }, rowWeightLp(1.2f))
        row1.addView(makeActionButton("Play/Pause") {
            val p = exoPlayer ?: return@makeActionButton
            if (p.isPlaying) p.pause() else {
                if (p.playbackState == Player.STATE_ENDED) p.seekTo(0, 0)
                p.play()
            }
        }, rowWeightLp(1.1f))
        row1.addView(makeActionButton("Undo") {
            if (history.undo()) onTimelineChanged("Undo")
        }, rowWeightLp(0.8f))
        row1.addView(makeActionButton("Redo") {
            if (history.redo()) onTimelineChanged("Redo")
        }, rowWeightLp(0.8f))
        body.addView(row1)

        // Row 2: Split, Trim-, Trim+, Mute, Hapus
        val row2 = makeButtonRow()
        row2.addView(makeActionButton("Split") {
            val posMs = currentTimelinePositionMs()
            if (history.splitClipAt(posMs)) {
                onTimelineChanged("Klip dipotong")
            } else {
                toast("Geser playback ke tengah klip untuk Split")
            }
        }, rowWeightLp(1f))
        row2.addView(makeActionButton("Trim -0.5d") {
            if (history.trimSelected(500L, 0L)) onTimelineChanged("Awal klip dipangkas 0.5d")
        }, rowWeightLp(1.1f))
        row2.addView(makeActionButton("Ujung -0.5d") {
            if (history.trimSelected(0L, -500L)) onTimelineChanged("Akhir klip dipangkas 0.5d")
        }, rowWeightLp(1.1f))
        row2.addView(makeActionButton("Mute") {
            if (history.toggleMuteSelected()) onTimelineChanged("Mute diubah")
        }, rowWeightLp(0.8f))
        row2.addView(makeActionButton("Hapus") {
            if (history.deleteSelected()) onTimelineChanged("Klip dihapus (ripple)")
        }, rowWeightLp(0.9f))
        body.addView(row2)

        // Row 3: Judul/Caption overlay + Resolution toggle
        val row3 = makeButtonRow()
        row3.addView(makeActionButton("Judul / Caption") { showOverlayDialog() }, rowWeightLp(1.4f))
        resToggleBtn = makeActionButton("Resolusi: ${history.present.resolution}") {
            val next = if (history.present.resolution == "720p") "1080p" else "720p"
            history.setResolution(next)
            resToggleBtn.text = "Resolusi: $next"
            saveProjectState()
        }
        row3.addView(resToggleBtn, rowWeightLp(1f))
        body.addView(row3)

        // Export card
        val exportCard = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            background = roundedBox(colSurface, 12, colBorder)
            setPadding(dp(12), dp(12), dp(12), dp(12))
        }
        val exportLp = LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT,
            LinearLayout.LayoutParams.WRAP_CONTENT
        ).apply { topMargin = dp(12) }

        val exportTitle = TextView(this).apply {
            text = "Export Offline (MediaCodec / Jetpack Media3)"
            setTextColor(colCream)
            textSize = 13f
            setTypeface(null, Typeface.BOLD)
        }
        exportCard.addView(exportTitle)

        exportProgress = ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal).apply {
            max = 100
            progress = 0
            visibility = View.GONE
        }
        exportCard.addView(
            exportProgress,
            LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, dp(10)).apply {
                topMargin = dp(8)
            }
        )

        val expRow = makeButtonRow()
        exportBtn = makeActionButton("Export MP4 Offline", primary = true) { startOfflineExport() }
        expRow.addView(exportBtn, rowWeightLp(1.5f))

        cancelExportBtn = makeActionButton("Batal") {
            exporter.cancel()
            exportBtn.isEnabled = true
            cancelExportBtn.visibility = View.GONE
            exportProgress.visibility = View.GONE
            toast("Export dibatalkan")
        }
        cancelExportBtn.visibility = View.GONE
        expRow.addView(cancelExportBtn, rowWeightLp(0.7f))
        exportCard.addView(expRow)

        saveGalleryBtn = makeActionButton("Simpan Hasil ke Galeri") {
            val file = lastExportedFile ?: return@makeActionButton
            val uri = OfflineExporter.saveToGallery(this, file)
            if (uri != null) {
                toast("Tersimpan di Movies/EditAh")
            } else {
                toast("Gagal menyimpan ke galeri")
            }
        }
        saveGalleryBtn.visibility = View.GONE
        exportCard.addView(
            saveGalleryBtn,
            LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, dp(46)).apply {
                topMargin = dp(8)
            }
        )

        body.addView(exportCard, exportLp)
        scroll.addView(body)
        return scroll
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun buildLanCompanionView(): View {
        val wrapper = FrameLayout(this).apply { setBackgroundColor(colObsidian) }

        lanConnectBox = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER
            setPadding(dp(24), dp(24), dp(24), dp(24))
            setBackgroundColor(colObsidian)
        }

        val title = TextView(this).apply {
            text = getString(R.string.connect_title)
            setTextColor(colCream)
            textSize = 18f
            setTypeface(null, Typeface.BOLD)
            gravity = Gravity.CENTER
        }
        lanConnectBox.addView(title)

        val desc = TextView(this).apply {
            text = getString(R.string.connect_desc)
            setTextColor(colMuted)
            textSize = 13f
            gravity = Gravity.CENTER
        }
        lanConnectBox.addView(
            desc,
            LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                LinearLayout.LayoutParams.WRAP_CONTENT
            ).apply { topMargin = dp(8) }
        )

        lanUrlInput = EditText(this).apply {
            hint = getString(R.string.connect_hint)
            setHintTextColor(Color.parseColor("#71717A"))
            setTextColor(colCream)
            inputType = InputType.TYPE_TEXT_VARIATION_URI
            isSingleLine = true
            background = roundedBox(colSurface, 12, colBorder)
            setPadding(dp(14), dp(12), dp(14), dp(12))
            setText(prefs.getString(KEY_SERVER_URL, ""))
        }
        lanConnectBox.addView(
            lanUrlInput,
            LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                LinearLayout.LayoutParams.WRAP_CONTENT
            ).apply { topMargin = dp(20) }
        )

        val connectBtn = makeActionButton(getString(R.string.connect_btn), primary = true) {
            var raw = lanUrlInput.text.toString().trim()
            if (raw.isEmpty()) {
                lanStatusText.text = "Masukkan alamat LAN terlebih dahulu."
                return@makeActionButton
            }
            if (!raw.startsWith("http://") && !raw.startsWith("https://")) {
                raw = "http://$raw"
            }
            prefs.edit().putString(KEY_SERVER_URL, raw).apply()
            lanConnectBox.visibility = View.GONE
            webView.visibility = View.VISIBLE
            webView.loadUrl(raw)
        }
        lanConnectBox.addView(
            connectBtn,
            LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, dp(48)).apply {
                topMargin = dp(12)
            }
        )

        lanStatusText = TextView(this).apply {
            setTextColor(colAmber)
            textSize = 12f
            gravity = Gravity.CENTER
        }
        lanConnectBox.addView(
            lanStatusText,
            LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                LinearLayout.LayoutParams.WRAP_CONTENT
            ).apply { topMargin = dp(12) }
        )

        webView = WebView(this).apply {
            setBackgroundColor(colObsidian)
            visibility = View.GONE
            settings.javaScriptEnabled = true
            settings.domStorageEnabled = true
            settings.mediaPlaybackRequiresUserGesture = false
            settings.allowFileAccess = true
            webViewClient = object : WebViewClient() {
                override fun onReceivedError(
                    view: WebView?,
                    request: WebResourceRequest?,
                    error: WebResourceError?
                ) {
                    if (request?.isForMainFrame == true) {
                        webView.visibility = View.GONE
                        lanConnectBox.visibility = View.VISIBLE
                        lanStatusText.text = "Tidak dapat terhubung ke laptop. Pastikan EditAh-Mobile-LAN.cmd aktif."
                    }
                }
            }
            webChromeClient = object : WebChromeClient() {
                override fun onShowFileChooser(
                    w: WebView?,
                    callback: ValueCallback<Array<Uri>>?,
                    params: FileChooserParams?
                ): Boolean {
                    filePathCallback?.onReceiveValue(null)
                    filePathCallback = callback
                    return try {
                        val intent = params?.createIntent() ?: return false
                        startActivityForResult(intent, FILE_CHOOSER_REQUEST)
                        true
                    } catch (_: Exception) {
                        filePathCallback = null
                        false
                    }
                }
            }
        }

        wrapper.addView(lanConnectBox)
        wrapper.addView(webView)
        return wrapper
    }

    private fun switchMode(offline: Boolean) {
        offlineContainer.visibility = if (offline) View.VISIBLE else View.GONE
        lanContainer.visibility = if (offline) View.GONE else View.VISIBLE
        offlineModeBtn.background = roundedBox(if (offline) colTangerine else colObsidian, 999, colBorder)
        offlineModeBtn.setTextColor(if (offline) colObsidian else colCream)
        lanModeBtn.background = roundedBox(if (!offline) colTangerine else colObsidian, 999, colBorder)
        lanModeBtn.setTextColor(if (!offline) colObsidian else colCream)
        if (!offline) {
            exoPlayer?.pause()
        }
    }

    private fun initPlayer() {
        exoPlayer = ExoPlayer.Builder(this).build().also {
            playerView.player = it
        }
    }

    private fun handlePickedVideo(uri: Uri) {
        try {
            contentResolver.takePersistableUriPermission(
                uri,
                Intent.FLAG_GRANT_READ_URI_PERMISSION
            )
        } catch (_: Exception) {
            // Some providers do not allow persistable grants
        }
        val durationMs = queryVideoDurationMs(uri)
        val name = queryDisplayName(uri)
        history.addClip(uri.toString(), name, durationMs)
        onTimelineChanged("Video ditambahkan (${String.format("%.1f", durationMs / 1000.0)}d)")
    }

    private fun queryVideoDurationMs(uri: Uri): Long {
        val mmr = MediaMetadataRetriever()
        return try {
            mmr.setDataSource(this, uri)
            val durStr = mmr.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)
            durStr?.toLongOrNull()?.coerceAtLeast(300L) ?: 5000L
        } catch (_: Exception) {
            5000L
        } finally {
            try {
                mmr.release()
            } catch (_: Exception) {
                // ignore
            }
        }
    }

    private fun queryDisplayName(uri: Uri): String {
        contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { c ->
            if (c.moveToFirst()) {
                val idx = c.getColumnIndex(OpenableColumns.DISPLAY_NAME)
                if (idx >= 0) return c.getString(idx) ?: "Video"
            }
        }
        return "Video"
    }

    private fun onTimelineChanged(msg: String) {
        rebuildTimelineUi()
        syncPlayerToTimeline()
        saveProjectState()
        toast(msg)
    }

    private fun rebuildTimelineUi() {
        clipStrip.removeAllViews()
        val state = history.present
        if (state.clips.isEmpty()) {
            val empty = TextView(this).apply {
                text = "Belum ada klip. Ketuk + Video untuk mulai."
                setTextColor(colMuted)
                textSize = 12f
                setPadding(dp(8), dp(12), dp(8), dp(12))
            }
            clipStrip.addView(empty)
        } else {
            for (clip in state.clips) {
                val selected = clip.id == state.selectedClipId
                val chip = TextView(this).apply {
                    val durSec = String.format("%.1f", clip.trimmedDurationMs / 1000.0)
                    val muteTag = if (clip.muted) " [M]" else ""
                    text = "${clip.label.take(14)} (${durSec}d)$muteTag"
                    setTextColor(if (selected) colObsidian else colCream)
                    textSize = 11f
                    setTypeface(null, Typeface.BOLD)
                    background = roundedBox(if (selected) colTangerine else colSurface, 8, colBorder)
                    setPadding(dp(12), dp(12), dp(12), dp(12))
                    setOnClickListener {
                        history.selectClip(clip.id)
                        rebuildTimelineUi()
                    }
                }
                val lp = LinearLayout.LayoutParams(
                    LinearLayout.LayoutParams.WRAP_CONTENT,
                    dp(46)
                ).apply { rightMargin = dp(8) }
                clipStrip.addView(chip, lp)
            }
        }

        val ovText = state.overlay.text.trim()
        if (ovText.isEmpty()) {
            overlayPreview.visibility = View.GONE
        } else {
            overlayPreview.text = ovText
            overlayPreview.visibility = View.VISIBLE
            val lp = overlayPreview.layoutParams as FrameLayout.LayoutParams
            lp.gravity = when (state.overlay.position) {
                "top" -> Gravity.TOP or Gravity.CENTER_HORIZONTAL
                "center" -> Gravity.CENTER
                else -> Gravity.BOTTOM or Gravity.CENTER_HORIZONTAL
            }
            overlayPreview.layoutParams = lp
        }
        resToggleBtn.text = "Resolusi: ${state.resolution}"
    }

    private fun syncPlayerToTimeline() {
        val p = exoPlayer ?: return
        val items = history.present.clips.map { clip ->
            val clipping = MediaItem.ClippingConfiguration.Builder()
                .setStartPositionMs(clip.trimStartMs)
                .setEndPositionMs(clip.trimEndMs)
                .build()
            MediaItem.Builder()
                .setUri(Uri.parse(clip.uri))
                .setClippingConfiguration(clipping)
                .build()
        }
        p.setMediaItems(items, true)
        p.prepare()
    }

    private fun currentTimelinePositionMs(): Long {
        val p = exoPlayer ?: return 0L
        val idx = p.currentMediaItemIndex.coerceAtLeast(0)
        var acc = 0L
        for (i in 0 until idx.coerceAtMost(history.present.clips.size)) {
            acc += history.present.clips[i].trimmedDurationMs
        }
        return acc + p.currentPosition.coerceAtLeast(0L)
    }

    private fun showOverlayDialog() {
        val input = EditText(this).apply {
            setText(history.present.overlay.text)
            hint = "Contoh: Tips Editing Cepat"
        }
        val positions = arrayOf("Bawah", "Tengah", "Atas")
        val posKeys = arrayOf("bottom", "center", "top")
        var chosenIdx = posKeys.indexOf(history.present.overlay.position).coerceAtLeast(0)

        AlertDialog.Builder(this)
            .setTitle("Judul / Caption Overlay")
            .setView(input)
            .setSingleChoiceItems(positions, chosenIdx) { _, which -> chosenIdx = which }
            .setPositiveButton("Simpan") { _, _ ->
                history.updateOverlay(
                    history.present.overlay.copy(
                        text = input.text.toString().trim(),
                        position = posKeys[chosenIdx]
                    )
                )
                rebuildTimelineUi()
                saveProjectState()
            }
            .setNegativeButton("Hapus") { _, _ ->
                history.updateOverlay(history.present.overlay.copy(text = ""))
                rebuildTimelineUi()
                saveProjectState()
            }
            .show()
    }

    private fun startOfflineExport() {
        exportBtn.isEnabled = false
        cancelExportBtn.visibility = View.VISIBLE
        saveGalleryBtn.visibility = View.GONE
        exportProgress.progress = 0
        exportProgress.visibility = View.VISIBLE

        exporter.startExport(
            state = history.present,
            onProgress = { pct ->
                exportProgress.progress = pct
            },
            onSuccess = { file ->
                lastExportedFile = file
                exportBtn.isEnabled = true
                cancelExportBtn.visibility = View.GONE
                saveGalleryBtn.visibility = View.VISIBLE
                exportProgress.progress = 100
                toast("Export selesai (${file.length() / 1024} KB)")
            },
            onError = { msg ->
                exportBtn.isEnabled = true
                cancelExportBtn.visibility = View.GONE
                exportProgress.visibility = View.GONE
                toast(msg)
            }
        )
    }

    private fun saveProjectState() {
        try {
            File(filesDir, PROJECT_FILE_NAME).writeText(history.present.toJsonString())
        } catch (_: Exception) {
            // Best-effort local persistence
        }
    }

    private fun restoreProjectState() {
        try {
            val file = File(filesDir, PROJECT_FILE_NAME)
            if (file.exists()) {
                val restored = MobileProjectState.fromJsonString(file.readText())
                history.restore(restored)
            }
        } catch (_: Exception) {
            // Start with clean project if file corrupt
        }
    }

    @Deprecated("Legacy WebView file chooser callback")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        if (requestCode == FILE_CHOOSER_REQUEST && filePathCallback != null) {
            val results = if (resultCode == Activity.RESULT_OK && data?.dataString != null) {
                arrayOf(Uri.parse(data.dataString))
            } else null
            filePathCallback?.onReceiveValue(results)
            filePathCallback = null
        }
    }

    override fun onPause() {
        super.onPause()
        saveProjectState()
        exoPlayer?.pause()
    }

    override fun onDestroy() {
        super.onDestroy()
        exporter.cancel()
        exoPlayer?.release()
        exoPlayer = null
    }

    private fun makePillButton(label: String, active: Boolean): Button {
        return Button(this).apply {
            text = label
            isAllCaps = false
            textSize = 11f
            setTypeface(null, Typeface.BOLD)
            setTextColor(if (active) colObsidian else colCream)
            background = roundedBox(if (active) colTangerine else colObsidian, 999, colBorder)
            setPadding(dp(12), dp(6), dp(12), dp(6))
            minimumHeight = dp(38)
        }
    }

    private fun makeActionButton(
        label: String,
        primary: Boolean = false,
        onClick: () -> Unit
    ): Button {
        return Button(this).apply {
            text = label
            isAllCaps = false
            textSize = 11f
            setTypeface(null, Typeface.BOLD)
            setTextColor(if (primary) colObsidian else colCream)
            background = roundedBox(if (primary) colTangerine else colSurface, 10, colBorder)
            minimumHeight = dp(46)
            setPadding(dp(6), dp(8), dp(6), dp(8))
            setOnClickListener { onClick() }
        }
    }

    private fun makeButtonRow(): LinearLayout {
        return LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            layoutParams = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                LinearLayout.LayoutParams.WRAP_CONTENT
            ).apply { topMargin = dp(8) }
        }
    }

    private fun rowWeightLp(weight: Float): LinearLayout.LayoutParams {
        return LinearLayout.LayoutParams(0, dp(46), weight).apply {
            rightMargin = dp(4)
            leftMargin = dp(2)
        }
    }

    private fun roundedBox(fillColor: Int, radiusDp: Int, strokeColor: Int): GradientDrawable {
        return GradientDrawable().apply {
            setColor(fillColor)
            cornerRadius = dp(radiusDp).toFloat()
            setStroke(dp(1), strokeColor)
        }
    }

    private fun toast(msg: String) {
        Toast.makeText(this, msg, Toast.LENGTH_SHORT).show()
    }

    private fun dp(value: Int): Int = Math.round(value * resources.displayMetrics.density)
}
