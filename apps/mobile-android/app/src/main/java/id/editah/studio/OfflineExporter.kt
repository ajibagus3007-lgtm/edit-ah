package id.editah.studio

import android.content.ContentValues
import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.RectF
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.os.Handler
import android.os.Looper
import android.provider.MediaStore
import androidx.annotation.OptIn
import androidx.media3.common.Effect
import androidx.media3.common.MediaItem
import androidx.media3.common.util.UnstableApi
import androidx.media3.effect.BitmapOverlay
import androidx.media3.effect.OverlayEffect
import androidx.media3.effect.Presentation
import androidx.media3.transformer.Composition
import androidx.media3.transformer.EditedMediaItem
import androidx.media3.transformer.EditedMediaItemSequence
import androidx.media3.transformer.Effects
import androidx.media3.transformer.ExportException
import androidx.media3.transformer.ExportResult
import androidx.media3.transformer.ProgressHolder
import androidx.media3.transformer.Transformer
import com.google.common.collect.ImmutableList
import java.io.File

@OptIn(UnstableApi::class)
class OfflineExporter(private val context: Context) {
    private val mainHandler = Handler(Looper.getMainLooper())
    private var transformer: Transformer? = null
    private var progressRunnable: Runnable? = null
    private var activeTmpFile: File? = null

    fun startExport(
        state: MobileProjectState,
        onProgress: (Int) -> Unit,
        onSuccess: (File) -> Unit,
        onError: (String) -> Unit
    ) {
        if (state.clips.isEmpty()) {
            onError("Timeline kosong. Import video terlebih dahulu.")
            return
        }

        val exportDir = File(context.filesDir, "exports").apply { mkdirs() }
        val tmpFile = File(exportDir, "editah_export.tmp.mp4")
        if (tmpFile.exists()) tmpFile.delete()
        val finalFile = File(exportDir, "editah_mobile_${System.currentTimeMillis()}.mp4")
        activeTmpFile = tmpFile

        val editedItems = state.clips.map { clip ->
            val clipping = MediaItem.ClippingConfiguration.Builder()
                .setStartPositionMs(clip.trimStartMs)
                .setEndPositionMs(clip.trimEndMs)
                .build()
            val mediaItem = MediaItem.Builder()
                .setUri(Uri.parse(clip.uri))
                .setClippingConfiguration(clipping)
                .build()
            EditedMediaItem.Builder(mediaItem)
                .setRemoveAudio(clip.muted)
                .build()
        }

        val sequence = EditedMediaItemSequence(editedItems)
        val targetHeight = if (state.resolution == "1080p") 1080 else 720
        val videoEffects = mutableListOf<Effect>(Presentation.createForHeight(targetHeight))

        val overlayText = state.overlay.text.trim()
        if (overlayText.isNotEmpty()) {
            val bitmap = renderOverlayBitmap(overlayText, state.overlay, targetHeight)
            val bitmapOverlay = BitmapOverlay.createStaticBitmapOverlay(bitmap)
            videoEffects.add(OverlayEffect(ImmutableList.of(bitmapOverlay)))
        }

        val composition = Composition.Builder(sequence)
            .setEffects(Effects(emptyList(), videoEffects))
            .build()

        val progressHolder = ProgressHolder()
        val listener = object : Transformer.Listener {
            override fun onCompleted(composition: Composition, exportResult: ExportResult) {
                stopPolling()
                transformer = null
                if (tmpFile.exists() && tmpFile.length() > 0L) {
                    if (tmpFile.renameTo(finalFile)) {
                        activeTmpFile = null
                        onProgress(100)
                        onSuccess(finalFile)
                    } else {
                        activeTmpFile = null
                        onSuccess(tmpFile)
                    }
                } else {
                    tmpFile.delete()
                    activeTmpFile = null
                    onError("Output export kosong.")
                }
            }

            override fun onError(
                composition: Composition,
                exportResult: ExportResult,
                exportException: ExportException
            ) {
                stopPolling()
                transformer = null
                tmpFile.delete()
                activeTmpFile = null
                onError("Export gagal: ${exportException.localizedMessage ?: exportException.errorCodeName}")
            }
        }

        val t = Transformer.Builder(context)
            .addListener(listener)
            .build()
        transformer = t

        try {
            t.start(composition, tmpFile.absolutePath)
            val runnable = object : Runnable {
                override fun run() {
                    val cur = transformer ?: return
                    val stateCode = cur.getProgress(progressHolder)
                    if (stateCode == Transformer.PROGRESS_STATE_AVAILABLE) {
                        onProgress(progressHolder.progress.coerceIn(0, 99))
                    }
                    mainHandler.postDelayed(this, 250L)
                }
            }
            progressRunnable = runnable
            mainHandler.postDelayed(runnable, 250L)
        } catch (ex: Exception) {
            stopPolling()
            transformer = null
            tmpFile.delete()
            activeTmpFile = null
            onError("Tidak dapat memulai MediaCodec: ${ex.localizedMessage ?: "error"}")
        }
    }

    fun cancel() {
        stopPolling()
        try {
            transformer?.cancel()
        } catch (_: Exception) {
            // Ignore cancel race
        }
        transformer = null
        activeTmpFile?.delete()
        activeTmpFile = null
    }

    private fun stopPolling() {
        progressRunnable?.let { mainHandler.removeCallbacks(it) }
        progressRunnable = null
    }

    private fun renderOverlayBitmap(text: String, overlay: MobileOverlay, targetHeight: Int): Bitmap {
        val w = (targetHeight * 9) / 16
        val safeW = w.coerceAtLeast(360)
        val bmp = Bitmap.createBitmap(safeW, targetHeight, Bitmap.Config.ARGB_8888)
        val canvas = Canvas(bmp)
        canvas.drawColor(Color.TRANSPARENT)

        val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            textSize = targetHeight * 0.036f
            isFakeBoldText = true
            textAlign = Paint.Align.CENTER
            color = parseSafeColor(overlay.textColorHex, Color.WHITE)
        }

        val textWidth = paint.measureText(text)
        val padX = targetHeight * 0.025f
        val padY = targetHeight * 0.014f
        val fm = paint.fontMetrics
        val textH = fm.descent - fm.ascent

        val cx = safeW / 2f
        val cy = when (overlay.position) {
            "top" -> targetHeight * 0.16f
            "center" -> targetHeight * 0.50f
            else -> targetHeight * 0.80f
        }

        val rect = RectF(
            (cx - textWidth / 2f - padX).coerceAtLeast(16f),
            cy - textH / 2f - padY,
            (cx + textWidth / 2f + padX).coerceAtMost(safeW - 16f),
            cy + textH / 2f + padY
        )

        val bgPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = parseSafeColor(overlay.bgColorHex, Color.parseColor("#111318"))
            alpha = 225
        }
        canvas.drawRoundRect(rect, 20f, 20f, bgPaint)
        canvas.drawText(text, cx, cy - (fm.ascent + fm.descent) / 2f, paint)
        return bmp
    }

    private fun parseSafeColor(hex: String, fallback: Int): Int {
        return try {
            Color.parseColor(hex)
        } catch (_: Exception) {
            fallback
        }
    }

    companion object {
        fun saveToGallery(context: Context, sourceFile: File): Uri? {
            if (!sourceFile.exists()) return null
            val values = ContentValues().apply {
                put(MediaStore.Video.Media.DISPLAY_NAME, sourceFile.name)
                put(MediaStore.Video.Media.MIME_TYPE, "video/mp4")
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    put(MediaStore.Video.Media.RELATIVE_PATH, "${Environment.DIRECTORY_MOVIES}/EditAh")
                    put(MediaStore.Video.Media.IS_PENDING, 1)
                }
            }
            val resolver = context.contentResolver
            val uri = resolver.insert(MediaStore.Video.Media.EXTERNAL_CONTENT_URI, values) ?: return null
            resolver.openOutputStream(uri)?.use { out ->
                sourceFile.inputStream().use { inp -> inp.copyTo(out) }
            }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                values.clear()
                values.put(MediaStore.Video.Media.IS_PENDING, 0)
                resolver.update(uri, values, null, null)
            }
            return uri
        }
    }
}
