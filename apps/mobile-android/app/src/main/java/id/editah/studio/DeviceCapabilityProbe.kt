package id.editah.studio

import android.app.ActivityManager
import android.content.Context
import android.media.MediaCodecList
import android.os.Build
import android.os.StatFs

data class DeviceCapabilities(
    val sdkInt: Int,
    val totalRamGb: Double,
    val freeStorageMb: Long,
    val hasH264HwEncoder: Boolean,
    val hasHevcHwDecoder: Boolean,
    val recommendedResolution: String
) {
    fun toDisplaySummary(): String {
        val h264 = if (hasH264HwEncoder) "H.264 HW" else "SW"
        val hevc = if (hasHevcHwDecoder) "HEVC" else "No-HEVC"
        val ram = String.format("%.1f", totalRamGb)
        return "API $sdkInt | ${ram}GB RAM | ${freeStorageMb}MB free | $h264 / $hevc"
    }
}

object DeviceCapabilityProbe {
    fun probe(context: Context): DeviceCapabilities {
        val am = context.getSystemService(Context.ACTIVITY_SERVICE) as ActivityManager
        val memInfo = ActivityManager.MemoryInfo()
        am.getMemoryInfo(memInfo)
        val totalRamGb = memInfo.totalMem.toDouble() / (1024.0 * 1024.0 * 1024.0)

        val stat = StatFs(context.filesDir.absolutePath)
        val freeMb = (stat.availableBytes / (1024L * 1024L)).coerceAtLeast(0L)

        var h264HwEnc = false
        var hevcHwDec = false
        try {
            val codecList = MediaCodecList(MediaCodecList.REGULAR_CODECS)
            for (info in codecList.codecInfos) {
                val isSoftware = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    info.isSoftwareOnly
                } else {
                    info.name.contains("google", ignoreCase = true) ||
                        info.name.contains("sw", ignoreCase = true)
                }
                if (isSoftware) continue
                for (type in info.supportedTypes) {
                    if (info.isEncoder && type.equals("video/avc", ignoreCase = true)) {
                        h264HwEnc = true
                    }
                    if (!info.isEncoder && type.equals("video/hevc", ignoreCase = true)) {
                        hevcHwDec = true
                    }
                }
            }
        } catch (_: Exception) {
            // Keep conservative defaults
        }

        val recRes = if (totalRamGb >= 5.5 && h264HwEnc) "1080p" else "720p"
        return DeviceCapabilities(
            sdkInt = Build.VERSION.SDK_INT,
            totalRamGb = totalRamGb,
            freeStorageMb = freeMb,
            hasH264HwEncoder = h264HwEnc,
            hasHevcHwDecoder = hevcHwDec,
            recommendedResolution = recRes
        )
    }
}
