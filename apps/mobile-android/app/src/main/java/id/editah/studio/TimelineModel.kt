package id.editah.studio

import org.json.JSONArray
import org.json.JSONObject
import java.util.UUID

data class MobileClip(
    val id: String,
    val uri: String,
    val label: String,
    val sourceDurationMs: Long,
    val trimStartMs: Long,
    val trimEndMs: Long,
    val muted: Boolean = false
) {
    val trimmedDurationMs: Long
        get() = (trimEndMs - trimStartMs).coerceAtLeast(100L)
}

data class MobileOverlay(
    val text: String = "",
    val bgColorHex: String = "#111318",
    val textColorHex: String = "#FFFDF9",
    val position: String = "bottom" // "top" | "center" | "bottom"
)

data class MobileProjectState(
    val schemaVersion: String = "2.0",
    val title: String = "Proyek HP",
    val resolution: String = "720p", // "720p" | "1080p"
    val clips: List<MobileClip> = emptyList(),
    val selectedClipId: String? = null,
    val overlay: MobileOverlay = MobileOverlay()
) {
    val totalDurationMs: Long
        get() = clips.sumOf { it.trimmedDurationMs }

    fun toJsonString(): String {
        val root = JSONObject()
        root.put("schemaVersion", schemaVersion)
        root.put("title", title)
        root.put("resolution", resolution)
        if (selectedClipId != null) root.put("selectedClipId", selectedClipId)

        val ov = JSONObject()
        ov.put("text", overlay.text)
        ov.put("bgColorHex", overlay.bgColorHex)
        ov.put("textColorHex", overlay.textColorHex)
        ov.put("position", overlay.position)
        root.put("overlay", ov)

        val arr = JSONArray()
        for (c in clips) {
            val obj = JSONObject()
            obj.put("id", c.id)
            obj.put("uri", c.uri)
            obj.put("label", c.label)
            obj.put("sourceDurationMs", c.sourceDurationMs)
            obj.put("trimStartMs", c.trimStartMs)
            obj.put("trimEndMs", c.trimEndMs)
            obj.put("muted", c.muted)
            arr.put(obj)
        }
        root.put("clips", arr)
        return root.toString()
    }

    companion object {
        fun fromJsonString(raw: String): MobileProjectState {
            val root = JSONObject(raw)
            val ovObj = root.optJSONObject("overlay")
            val overlay = if (ovObj != null) {
                MobileOverlay(
                    text = ovObj.optString("text", ""),
                    bgColorHex = ovObj.optString("bgColorHex", "#111318"),
                    textColorHex = ovObj.optString("textColorHex", "#FFFDF9"),
                    position = ovObj.optString("position", "bottom")
                )
            } else {
                MobileOverlay()
            }

            val arr = root.optJSONArray("clips") ?: JSONArray()
            val clips = mutableListOf<MobileClip>()
            for (i in 0 until arr.length()) {
                val obj = arr.getJSONObject(i)
                val dur = obj.optLong("sourceDurationMs", 5000L).coerceAtLeast(200L)
                val tStart = obj.optLong("trimStartMs", 0L).coerceIn(0L, dur - 100L)
                val tEnd = obj.optLong("trimEndMs", dur).coerceIn(tStart + 100L, dur)
                clips.add(
                    MobileClip(
                        id = obj.optString("id", UUID.randomUUID().toString()),
                        uri = obj.optString("uri", ""),
                        label = obj.optString("label", "Clip ${i + 1}"),
                        sourceDurationMs = dur,
                        trimStartMs = tStart,
                        trimEndMs = tEnd,
                        muted = obj.optBoolean("muted", false)
                    )
                )
            }

            val selId = if (root.has("selectedClipId")) root.optString("selectedClipId") else null
            return MobileProjectState(
                schemaVersion = root.optString("schemaVersion", "2.0"),
                title = root.optString("title", "Proyek HP"),
                resolution = if (root.optString("resolution") == "1080p") "1080p" else "720p",
                clips = clips,
                selectedClipId = selId?.takeIf { id -> clips.any { it.id == id } } ?: clips.firstOrNull()?.id,
                overlay = overlay
            )
        }
    }
}

class TimelineHistory(
    initial: MobileProjectState = MobileProjectState(),
    private val maxSteps: Int = 30
) {
    private val past = ArrayDeque<MobileProjectState>()
    private val future = ArrayDeque<MobileProjectState>()
    var present: MobileProjectState = initial
        private set

    val canUndo: Boolean get() = past.isNotEmpty()
    val canRedo: Boolean get() = future.isNotEmpty()

    private fun commit(next: MobileProjectState) {
        if (next == present) return
        past.addLast(present)
        while (past.size > maxSteps) past.removeFirst()
        future.clear()
        present = next
    }

    fun restore(state: MobileProjectState) {
        past.clear()
        future.clear()
        present = state
    }

    fun undo(): Boolean {
        if (past.isEmpty()) return false
        future.addLast(present)
        present = past.removeLast()
        return true
    }

    fun redo(): Boolean {
        if (future.isEmpty()) return false
        past.addLast(present)
        present = future.removeLast()
        return true
    }

    fun addClip(uri: String, label: String, durationMs: Long): MobileClip {
        val safeDur = durationMs.coerceAtLeast(300L)
        val clip = MobileClip(
            id = "clip-${UUID.randomUUID().toString().take(8)}",
            uri = uri,
            label = label,
            sourceDurationMs = safeDur,
            trimStartMs = 0L,
            trimEndMs = safeDur
        )
        commit(
            present.copy(
                clips = present.clips + clip,
                selectedClipId = clip.id
            )
        )
        return clip
    }

    fun selectClip(clipId: String) {
        if (present.clips.any { it.id == clipId }) {
            present = present.copy(selectedClipId = clipId)
        }
    }

    /**
     * Splits the clip under [timelinePosMs] (relative to start of sequence).
     * Returns true if split happened.
     */
    fun splitClipAt(timelinePosMs: Long): Boolean {
        var cursor = 0L
        for ((idx, clip) in present.clips.withIndex()) {
            val end = cursor + clip.trimmedDurationMs
            if (timelinePosMs > cursor + 250L && timelinePosMs < end - 250L) {
                val localOffset = timelinePosMs - cursor
                val splitSourceMs = clip.trimStartMs + localOffset
                val left = clip.copy(trimEndMs = splitSourceMs)
                val right = clip.copy(
                    id = "clip-${UUID.randomUUID().toString().take(8)}",
                    label = "${clip.label} (2)",
                    trimStartMs = splitSourceMs
                )
                val updated = present.clips.toMutableList()
                updated.removeAt(idx)
                updated.add(idx, left)
                updated.add(idx + 1, right)
                commit(present.copy(clips = updated, selectedClipId = right.id))
                return true
            }
            cursor = end
        }
        return false
    }

    fun trimSelected(deltaStartMs: Long, deltaEndMs: Long): Boolean {
        val targetId = present.selectedClipId ?: present.clips.firstOrNull()?.id ?: return false
        val idx = present.clips.indexOfFirst { it.id == targetId }
        if (idx < 0) return false
        val clip = present.clips[idx]
        val minDur = 300L
        val nextStart = (clip.trimStartMs + deltaStartMs).coerceIn(0L, clip.trimEndMs - minDur)
        val nextEnd = (clip.trimEndMs + deltaEndMs).coerceIn(nextStart + minDur, clip.sourceDurationMs)
        if (nextStart == clip.trimStartMs && nextEnd == clip.trimEndMs) return false
        val updated = present.clips.toMutableList()
        updated[idx] = clip.copy(trimStartMs = nextStart, trimEndMs = nextEnd)
        commit(present.copy(clips = updated))
        return true
    }

    fun toggleMuteSelected(): Boolean {
        val targetId = present.selectedClipId ?: present.clips.firstOrNull()?.id ?: return false
        val idx = present.clips.indexOfFirst { it.id == targetId }
        if (idx < 0) return false
        val clip = present.clips[idx]
        val updated = present.clips.toMutableList()
        updated[idx] = clip.copy(muted = !clip.muted)
        commit(present.copy(clips = updated))
        return true
    }

    /**
     * Ripple-deletes the selected clip cleanly (subsequent clips shift left automatically).
     */
    fun deleteSelected(): Boolean {
        val targetId = present.selectedClipId ?: return false
        val filtered = present.clips.filterNot { it.id == targetId }
        if (filtered.size == present.clips.size) return false
        commit(present.copy(clips = filtered, selectedClipId = filtered.firstOrNull()?.id))
        return true
    }

    fun updateOverlay(overlay: MobileOverlay) {
        commit(present.copy(overlay = overlay))
    }

    fun setResolution(resolution: String) {
        val normalized = if (resolution == "1080p") "1080p" else "720p"
        commit(present.copy(resolution = normalized))
    }
}
