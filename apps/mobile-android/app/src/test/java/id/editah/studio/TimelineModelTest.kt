package id.editah.studio

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class TimelineModelTest {
    @Test
    fun addSplitTrimRippleUndoRedoRoundTrip() {
        val history = TimelineHistory()
        val c1 = history.addClip("content://media/1", "Take 1", 6000L)
        assertEquals(6000L, history.present.totalDurationMs)
        assertEquals(c1.id, history.present.selectedClipId)

        // Split at 2500ms -> two clips (2500ms + 3500ms)
        assertTrue(history.splitClipAt(2500L))
        assertEquals(2, history.present.clips.size)
        assertEquals(2500L, history.present.clips[0].trimmedDurationMs)
        assertEquals(3500L, history.present.clips[1].trimmedDurationMs)

        // Trim second clip start +500ms and end -500ms
        assertTrue(history.trimSelected(500L, -500L))
        assertEquals(2500L, history.present.clips[1].trimmedDurationMs)
        assertEquals(5000L, history.present.totalDurationMs)

        // Toggle mute
        assertTrue(history.toggleMuteSelected())
        assertTrue(history.present.clips[1].muted)

        // Undo & Redo
        assertTrue(history.undo())
        assertFalse(history.present.clips[1].muted)
        assertTrue(history.redo())
        assertTrue(history.present.clips[1].muted)

        // Overlay & resolution
        history.updateOverlay(MobileOverlay(text = "Halo EditAh!", position = "top"))
        history.setResolution("1080p")

        // JSON persistence round-trip
        val json = history.present.toJsonString()
        val restored = MobileProjectState.fromJsonString(json)
        assertEquals("1080p", restored.resolution)
        assertEquals("Halo EditAh!", restored.overlay.text)
        assertEquals("top", restored.overlay.position)
        assertEquals(2, restored.clips.size)
        assertEquals(5000L, restored.totalDurationMs)

        // Ripple delete removes selected clip
        assertTrue(history.deleteSelected())
        assertEquals(1, history.present.clips.size)
        assertEquals(2500L, history.present.totalDurationMs)
    }
}
